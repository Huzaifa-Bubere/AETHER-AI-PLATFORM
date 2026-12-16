import mongoose from 'mongoose';
import { SystemDesignComponent } from '../models/SystemDesignComponent';
import { SystemDesignAssessment } from '../models/SystemDesignAssessment';
import {
  CHECK_TYPES,
  COMPONENT_CATEGORIES,
  CONNECTION_TYPE_KEYS,
  LIMITS,
  PROPERTY_OPERATORS,
  PROPERTY_TYPES,
  SD_CATEGORY_LABELS,
  SD_CATEGORIES,
  SD_DIFFICULTIES,
  SD_STARTER_MODES,
  STANDARD_CRITERIA,
} from '../constants';
import { isPlainObject, SdHttpError, slugify, stringArray } from './utils';
import { toComponentMap, validateDiagram, type ComponentDef } from './diagram.service';

const COMPONENT_KEY_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

// ── Component definitions ────────────────────────────────────────────────────

function normalizePropertySchema(raw: unknown): any[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: any[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!isPlainObject(item)) continue;
    const key = String(item.key ?? '').trim();
    const label = String(item.label ?? '').trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,49}$/.test(key) || seen.has(key)) continue;
    const type = String(item.type ?? 'string');
    if (!(PROPERTY_TYPES as readonly string[]).includes(type)) {
      throw new SdHttpError(400, `Unsupported property type "${type}" for "${key}"`);
    }
    seen.add(key);
    const def: any = { key, label: label || key, type, options: stringArray(item.options, 30, 100), required: Boolean(item.required), help: String(item.help ?? '').slice(0, 300) };
    if (item.default !== undefined && item.default !== null) {
      if (['string', 'select', 'textarea'].includes(type)) def.default = String(item.default).slice(0, 500);
      else if (type === 'number' && Number.isFinite(Number(item.default))) def.default = Number(item.default);
      else if (type === 'boolean') def.default = Boolean(item.default);
      else if (type === 'multiselect' && Array.isArray(item.default)) def.default = item.default.map(String).slice(0, 20);
    }
    if (item.min !== undefined && Number.isFinite(Number(item.min))) def.min = Number(item.min);
    if (item.max !== undefined && Number.isFinite(Number(item.max))) def.max = Number(item.max);
    out.push(def);
  }
  return out;
}

function normalizeHandles(raw: unknown, fallback: Array<{ id: string; label: string }>): Array<{ id: string; label: string }> {
  if (!Array.isArray(raw)) return fallback;
  const handles = raw
    .slice(0, 12)
    .filter(isPlainObject)
    .map(h => ({ id: String(h.id ?? '').trim().slice(0, 32), label: String(h.label ?? '').trim().slice(0, 40) }))
    .filter(h => /^[A-Za-z0-9_-]{1,32}$/.test(h.id));
  const unique = handles.filter((h, i) => handles.findIndex(x => x.id === h.id) === i);
  return unique.length ? unique : fallback;
}

function normalizeSupportedConnections(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(String).filter(t => CONNECTION_TYPE_KEYS.includes(t)).filter((t, i, all) => all.indexOf(t) === i);
}

export function buildComponentPayload(body: any, existing?: any) {
  const src = isPlainObject(body) ? body : {};
  const isCreate = !existing;

  let key: string;
  if (isCreate) {
    key = String(src.key ?? '').trim().toLowerCase();
    if (!COMPONENT_KEY_RE.test(key)) {
      throw new SdHttpError(400, 'Component key must be 2-64 lowercase letters, digits or hyphens');
    }
  } else {
    key = existing.key;
  }

  const name = String(src.name ?? existing?.name ?? '').trim();
  if (name.length < 2 || name.length > 80) throw new SdHttpError(400, 'Component name must be 2-80 characters');

  const categoryRaw = String(src.category ?? existing?.category ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(categoryRaw)) {
    throw new SdHttpError(400, 'Component category is required (lowercase key)');
  }
  const knownCategory = COMPONENT_CATEGORIES.find(c => c.key === categoryRaw);
  const categoryLabel = String(src.categoryLabel ?? existing?.categoryLabel ?? knownCategory?.label ?? categoryRaw).trim().slice(0, 80);

  const propertySchema = src.propertySchema !== undefined
    ? normalizePropertySchema(src.propertySchema)
    : existing?.propertySchema ?? [];

  const defaultConfig: Record<string, unknown> = {};
  if (isPlainObject(src.defaultConfig)) {
    for (const [k, v] of Object.entries(src.defaultConfig).slice(0, LIMITS.maxConfigKeys)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) continue;
      if (['string', 'number', 'boolean'].includes(typeof v)) {
        defaultConfig[k] = typeof v === 'string' ? (v as string).slice(0, LIMITS.maxConfigValueLength) : v;
      } else if (Array.isArray(v)) {
        defaultConfig[k] = v.map(String).slice(0, 20);
      }
    }
  }

  const validationRules = isPlainObject(src.validationRules)
    ? {
        minCount: Number.isFinite(Number((src.validationRules as any).minCount)) ? Number((src.validationRules as any).minCount) : undefined,
        maxCount: Number.isFinite(Number((src.validationRules as any).maxCount)) ? Number((src.validationRules as any).maxCount) : undefined,
      }
    : existing?.validationRules ?? {};

  return {
    key,
    name,
    description: String(src.description ?? existing?.description ?? '').trim().slice(0, 1000),
    category: categoryRaw,
    categoryLabel,
    icon: String(src.icon ?? existing?.icon ?? 'Box').trim().slice(0, 40) || 'Box',
    propertySchema,
    defaultConfig: src.defaultConfig !== undefined ? defaultConfig : existing?.defaultConfig ?? {},
    inputHandles: src.inputHandles !== undefined
      ? normalizeHandles(src.inputHandles, [{ id: 'in', label: 'Input' }])
      : existing?.inputHandles ?? [{ id: 'in', label: 'Input' }],
    outputHandles: src.outputHandles !== undefined
      ? normalizeHandles(src.outputHandles, [{ id: 'out', label: 'Output' }])
      : existing?.outputHandles ?? [{ id: 'out', label: 'Output' }],
    supportedConnections: src.supportedConnections !== undefined
      ? normalizeSupportedConnections(src.supportedConnections)
      : existing?.supportedConnections ?? [],
    validationRules,
    ...(isPlainObject(src.validationRules)
      ? {}
      : {}),
  };
}

// ── Assessment payload ───────────────────────────────────────────────────────

function normalizeCriteria(rawCriteria: unknown, maxMarks: number, componentKeys: Set<string>): any[] {
  if (!Array.isArray(rawCriteria) || rawCriteria.length === 0) {
    if (maxMarks !== 100) {
      throw new SdHttpError(400, 'Define evaluation criteria whose marks add up to maxMarks');
    }
    return STANDARD_CRITERIA.map(c => ({ ...c, checks: [] }));
  }
  if (rawCriteria.length > LIMITS.maxCriteria) {
    throw new SdHttpError(400, `At most ${LIMITS.maxCriteria} evaluation criteria are supported`);
  }
  const seen = new Set<string>();
  const criteria = rawCriteria.map((c: any, index: number) => {
    if (!isPlainObject(c)) throw new SdHttpError(400, 'Each evaluation criterion must be an object');
    const key = String(c.key || `criterion-${index + 1}`).trim();
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(key) || seen.has(key)) {
      throw new SdHttpError(400, `Invalid or duplicate criterion key "${key}"`);
    }
    seen.add(key);
    const label = String(c.label || key).trim().slice(0, 120) || key;
    const marks = Number(c.maxMarks);
    if (!Number.isFinite(marks) || marks < 0 || marks > 1000) {
      throw new SdHttpError(400, `Criterion "${label}" has an invalid mark value`);
    }
    const checksRaw = Array.isArray(c.checks) ? c.checks.slice(0, LIMITS.maxChecksPerCriterion) : [];
    const checks = checksRaw.map((check: any, checkIndex: number) => {
      if (!isPlainObject(check)) throw new SdHttpError(400, 'Each check must be an object');
      const type = String(check.type || '');
      if (!(CHECK_TYPES as readonly string[]).includes(type)) {
        throw new SdHttpError(400, `Unsupported check type "${type}"`);
      }
      const weight = Number.isFinite(Number(check.weight)) && Number(check.weight) > 0 ? Number(check.weight) : 1;
      const out: any = {
        id: String(check.id || `${key}-${checkIndex + 1}`).slice(0, 80),
        type,
        label: String(check.label || '').slice(0, 200),
        weight,
        hidden: Boolean(check.hidden),
      };
      if (check.componentKey !== undefined) {
        const ck = String(check.componentKey);
        if (!componentKeys.has(ck)) throw new SdHttpError(400, `Check references unknown component "${ck}"`);
        out.componentKey = ck;
      }
      if (Array.isArray(check.componentKeys)) {
        const list = check.componentKeys.map(String).slice(0, 20);
        for (const ck of list) {
          if (!componentKeys.has(ck)) throw new SdHttpError(400, `Check references unknown component "${ck}"`);
        }
        out.componentKeys = list;
      }
      if (check.fromKey !== undefined) {
        const fk = String(check.fromKey);
        if (!componentKeys.has(fk)) throw new SdHttpError(400, `Check references unknown component "${fk}"`);
        out.fromKey = fk;
      }
      if (check.toKey !== undefined) {
        const tk = String(check.toKey);
        if (!componentKeys.has(tk)) throw new SdHttpError(400, `Check references unknown component "${tk}"`);
        out.toKey = tk;
      }
      if (check.connectionType) {
        const ct = String(check.connectionType);
        if (!CONNECTION_TYPE_KEYS.includes(ct)) throw new SdHttpError(400, `Unknown connection type "${ct}"`);
        out.connectionType = ct;
      }
      if (check.property !== undefined) out.property = String(check.property).slice(0, 60);
      if (check.operator !== undefined) {
        const op = String(check.operator);
        out.operator = (PROPERTY_OPERATORS as readonly string[]).includes(op) ? op : 'truthy';
      }
      if (check.value !== undefined && ['string', 'number', 'boolean'].includes(typeof check.value)) {
        out.value = typeof check.value === 'string' ? check.value.slice(0, 200) : check.value;
      }
      if (check.connectionType === undefined && check.type === 'hasConnection' && !out.connectionType) {
        // optional connection type
      }
      return out;
    });
    return { key, label, maxMarks: marks, checks };
  });
  return criteria;
}

function normalizeHandleRefs(raw: unknown, componentKeys: Set<string>, label: string): any[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).filter(isPlainObject).map(item => {
    const from = String(item.from ?? '').trim();
    const to = String(item.to ?? '').trim();
    if (!componentKeys.has(from) || !componentKeys.has(to)) {
      throw new SdHttpError(400, `${label} references an unknown component`);
    }
    if (item.type && !CONNECTION_TYPE_KEYS.includes(String(item.type))) {
      throw new SdHttpError(400, `${label} references an unknown connection type`);
    }
    return { from, to, ...(item.type ? { type: String(item.type) } : {}) };
  });
}

function normalizeRequiredProperties(raw: unknown, componentKeys: Set<string>): any[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).filter(isPlainObject).map(item => {
    const componentKey = String(item.componentKey ?? '').trim();
    const property = String(item.property ?? '').trim();
    if (!componentKeys.has(componentKey) || !property) {
      throw new SdHttpError(400, 'Required property rule references an unknown component or property');
    }
    const operator = (PROPERTY_OPERATORS as readonly string[]).includes(String(item.operator))
      ? String(item.operator)
      : 'truthy';
    return {
      componentKey,
      property: property.slice(0, 60),
      operator,
      ...(item.value !== undefined && ['string', 'number', 'boolean'].includes(typeof item.value) ? { value: item.value } : {}),
    };
  });
}

function normalizeEvaluationConfig(raw: unknown, maxMarks: number, componentKeys: Set<string>) {
  const cfg = isPlainObject(raw) ? raw : {};
  const criteria = normalizeCriteria(cfg.criteria, maxMarks, componentKeys);
  const total = Math.round(criteria.reduce((sum, c) => sum + Number(c.maxMarks || 0), 0) * 100) / 100;
  if (Math.abs(total - maxMarks) > 0.01) {
    throw new SdHttpError(
      400,
      `Evaluation criteria total ${total} marks, but the assessment maximum marks is ${maxMarks}. Make them equal.`,
    );
  }
  const refKeys = (value: unknown, label: string): string[] => {
    const list = stringArray(value, 100, 80);
    for (const key of list) {
      if (!componentKeys.has(key)) throw new SdHttpError(400, `${label} references unknown component "${key}"`);
    }
    return list;
  };
  return {
    criteria,
    requiredComponents: refKeys(cfg.requiredComponents, 'Required components'),
    optionalComponents: refKeys(cfg.optionalComponents, 'Optional components'),
    forbiddenComponents: refKeys(cfg.forbiddenComponents, 'Forbidden components'),
    requiredConnections: normalizeHandleRefs(cfg.requiredConnections, componentKeys, 'Required connections'),
    forbiddenConnections: normalizeHandleRefs(cfg.forbiddenConnections, componentKeys, 'Forbidden connections'),
    requiredProperties: normalizeRequiredProperties(cfg.requiredProperties, componentKeys),
    minComponents: Math.max(0, Math.min(200, Number(cfg.minComponents) || 0)),
    maxComponents: Math.max(0, Math.min(200, Number(cfg.maxComponents) || 0)),
  };
}

function normalizeStarter(raw: unknown, components: Map<string, ComponentDef>, allowedKeys: string[]) {
  const starter = isPlainObject(raw) ? raw : {};
  const mode = SD_STARTER_MODES.includes(String(starter.mode) as any) ? String(starter.mode) : 'BLANK';
  const diagramRaw = isPlainObject(starter.diagram) ? starter.diagram : { nodes: [], edges: [] };
  const validation = validateDiagram(diagramRaw, {
    components,
    enforceAllowed: false,
    maxNodes: LIMITS.maxStarterNodes,
    maxEdges: LIMITS.maxStarterEdges,
  });
  if (!validation.valid) {
    throw new SdHttpError(400, `Starter diagram is invalid: ${validation.errors[0]}`);
  }
  if (mode !== 'BLANK' && validation.architecture.nodes.length === 0) {
    throw new SdHttpError(400, 'A non-blank starter mode needs a starter diagram');
  }
  const nodeIds = new Set(validation.architecture.nodes.map(n => n.id));
  const edgeIds = new Set(validation.architecture.edges.map(e => e.id));
  // Locked items can be marked by id list or by `locked: true` on the item.
  // Keep both so per-item locks are never silently dropped when saving.
  const lockedNodeIds = Array.from(new Set([
    ...stringArray(starter.lockedNodeIds, 200, 64).filter(id => nodeIds.has(id)),
    ...validation.architecture.nodes.filter(n => n.locked).map(n => n.id),
  ]));
  const lockedEdgeIds = Array.from(new Set([
    ...stringArray(starter.lockedEdgeIds, 200, 80).filter(id => edgeIds.has(id)),
    ...validation.architecture.edges.filter(e => e.locked).map(e => e.id),
  ]));
  const diagram = {
    nodes: validation.architecture.nodes.map(n => ({ ...n, locked: lockedNodeIds.includes(n.id) })),
    edges: validation.architecture.edges.map(e => ({ ...e, locked: lockedEdgeIds.includes(e.id) })),
  };
  return {
    mode,
    label: String(starter.label ?? '').trim().slice(0, 200),
    diagram,
    lockedNodeIds,
    lockedEdgeIds,
  };
}

function normalizeHints(raw: unknown, durationMinutes: number) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > LIMITS.maxHints) throw new SdHttpError(400, `At most ${LIMITS.maxHints} hints are supported`);
  const seen = new Set<string>();
  return raw.filter(isPlainObject).map((h, index) => {
    const id = String(h.id || `hint-${index + 1}`).trim().slice(0, 60);
    const text = String(h.text ?? '').trim().slice(0, 1000);
    if (!text) throw new SdHttpError(400, 'Each hint needs text');
    if (seen.has(id)) throw new SdHttpError(400, `Duplicate hint id "${id}"`);
    seen.add(id);
    const availableAfterMinutes = Math.max(0, Math.min(durationMinutes, Number(h.availableAfterMinutes) || 0));
    const penaltyMarks = Math.max(0, Math.min(1000, Number(h.penaltyMarks) || 0));
    return { id, text, availableAfterMinutes, penaltyMarks };
  });
}

export function buildAssessmentPayload(
  body: any,
  allComponentDefs: any[],
  existing?: any,
) {
  const src = isPlainObject(body) ? body : {};
  const merged = { ...(existing ? existing.toObject ? existing.toObject() : existing : {}), ...src };
  const components = toComponentMap(allComponentDefs);
  const componentKeys = new Set(components.keys());

  const title = String(merged.title ?? '').trim();
  if (title.length < 3 || title.length > 160) throw new SdHttpError(400, 'Title must be 3-160 characters');

  const slugSource = src.slug !== undefined ? src.slug : existing?.slug ?? title;
  const slug = slugify(slugSource);
  if (slug.length < 2) throw new SdHttpError(400, 'A valid slug could not be derived from the title');

  const category = String(merged.category ?? '');
  if (!(SD_CATEGORIES as readonly string[]).includes(category)) throw new SdHttpError(400, 'Invalid category');
  const difficulty = String(merged.difficulty ?? '');
  if (!(SD_DIFFICULTIES as readonly string[]).includes(difficulty)) throw new SdHttpError(400, 'Invalid difficulty');

  const durationMinutes = Number(merged.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    throw new SdHttpError(400, 'Duration must be between 5 and 480 minutes');
  }
  const maxMarks = Number(merged.maxMarks);
  if (!Number.isFinite(maxMarks) || maxMarks < 1 || maxMarks > 1000) {
    throw new SdHttpError(400, 'Maximum marks must be between 1 and 1000');
  }

  const allowedRaw = stringArray(merged.allowedComponentKeys, 200, 80);
  for (const key of allowedRaw) {
    if (!componentKeys.has(key)) throw new SdHttpError(400, `Allowed components reference unknown component "${key}"`);
    const def = components.get(key)!;
    if (def.isArchived) throw new SdHttpError(400, `Component "${def.name}" is archived and cannot be added to an assessment`);
  }
  const allowedComponentKeys = allowedRaw.filter((k, i, all) => all.indexOf(k) === i);

  const evaluationConfig = normalizeEvaluationConfig(src.evaluationConfig ?? merged.evaluationConfig, maxMarks, componentKeys);
  const starter = normalizeStarter(src.starter ?? merged.starter, components, allowedComponentKeys);
  const hints = normalizeHints(src.hints ?? merged.hints, durationMinutes);

  const statusRaw = String(merged.status ?? 'DRAFT');
  const status = ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(statusRaw) ? statusRaw : 'DRAFT';
  const visibility = String(merged.visibility ?? 'PUBLIC') === 'HIDDEN' ? 'HIDDEN' : 'PUBLIC';

  const parseDate = (value: unknown): Date | null => {
    if (value === null || value === undefined || value === '') return null;
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date;
  };

  return {
    slug,
    title,
    description: String(merged.description ?? '').trim().slice(0, 2000),
    problemStatement: String(merged.problemStatement ?? '').trim().slice(0, 8000),
    functionalRequirements: stringArray(merged.functionalRequirements, LIMITS.maxRequirements, 500),
    nonFunctionalRequirements: stringArray(merged.nonFunctionalRequirements, LIMITS.maxRequirements, 500),
    constraints: stringArray(merged.constraints, LIMITS.maxRequirements, 500),
    instructions: stringArray(merged.instructions, LIMITS.maxRequirements, 500),
    expectedTraffic: String(merged.expectedTraffic ?? '').trim().slice(0, 500),
    expectedUsers: String(merged.expectedUsers ?? '').trim().slice(0, 500),
    dataStorageRequirements: String(merged.dataStorageRequirements ?? '').trim().slice(0, 500),
    performanceConstraints: String(merged.performanceConstraints ?? '').trim().slice(0, 500),
    availabilityRequirements: String(merged.availabilityRequirements ?? '').trim().slice(0, 500),
    designConstraints: String(merged.designConstraints ?? '').trim().slice(0, 500),
    category,
    difficulty,
    tags: stringArray(merged.tags, 20, 40),
    durationMinutes,
    maxMarks,
    starter,
    allowedComponentKeys,
    evaluationConfig,
    hints,
    status,
    visibility,
    availableFrom: parseDate(merged.availableFrom),
    availableUntil: parseDate(merged.availableUntil),
    allowResubmission: Boolean(merged.allowResubmission),
    reviewPreviousAttempts: merged.reviewPreviousAttempts !== false,
    hintsEnabled: merged.hintsEnabled !== false,
    aiFeedbackEnabled: merged.aiFeedbackEnabled !== false,
  };
}

// ── Persistence helpers ──────────────────────────────────────────────────────

export async function listAllComponentsRaw() {
  return SystemDesignComponent.find().sort({ category: 1, name: 1 }).lean();
}

export function assertAssessmentPublishable(assessment: any) {
  if (!assessment.problemStatement || assessment.problemStatement.trim().length < 20) {
    throw new SdHttpError(400, 'Add a problem statement before publishing');
  }
  const criteria = assessment.evaluationConfig?.criteria ?? [];
  if (!criteria.length) throw new SdHttpError(400, 'Configure evaluation criteria before publishing');
  const total = criteria.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0);
  if (Math.abs(total - assessment.maxMarks) > 0.01) {
    throw new SdHttpError(400, 'Evaluation criteria marks must equal the assessment maximum marks');
  }
}

/** Assessments that reference a component key (used before deleting a definition). */
export async function assessmentsReferencingComponent(key: string) {
  const rows = await SystemDesignAssessment.find().select('title status allowedComponentKeys starter evaluationConfig').lean();
  return rows.filter((a: any) => {
    if ((a.allowedComponentKeys ?? []).includes(key)) return true;
    const cfg = a.evaluationConfig ?? {};
    const lists = [
      cfg.requiredComponents, cfg.optionalComponents, cfg.forbiddenComponents,
      (cfg.requiredConnections ?? []).flatMap((c: any) => [c.from, c.to]),
      (cfg.forbiddenConnections ?? []).flatMap((c: any) => [c.from, c.to]),
      (cfg.requiredProperties ?? []).map((p: any) => p.componentKey),
      (cfg.criteria ?? []).flatMap((c: any) => (c.checks ?? []).flatMap((ch: any) => [
        ch.componentKey, ...(ch.componentKeys ?? []), ch.fromKey, ch.toKey,
      ])),
    ];
    if (lists.some(list => Array.isArray(list) && list.includes(key))) return true;
    const nodes = a.starter?.diagram?.nodes ?? [];
    return nodes.some((n: any) => n.componentKey === key);
  });
}

export function isValidObjectId(value: unknown): boolean {
  return typeof value === 'string' && mongoose.isValidObjectId(value);
}

/** Plain, safe component definition for client consumption (no admin internals). */
export function publicComponentDef(def: any) {
  return {
    key: def.key,
    name: def.name,
    description: def.description ?? '',
    category: def.category,
    categoryLabel: def.categoryLabel || def.category,
    icon: def.icon || 'Box',
    defaultConfig: def.defaultConfig ?? {},
    propertySchema: def.propertySchema ?? [],
    inputHandles: def.inputHandles?.length ? def.inputHandles : [{ id: 'in', label: 'Input' }],
    outputHandles: def.outputHandles?.length ? def.outputHandles : [{ id: 'out', label: 'Output' }],
    supportedConnections: def.supportedConnections ?? [],
    version: def.version ?? 1,
  };
}

// ── Admin: component definition management ───────────────────────────────────

export async function listComponentsAdmin() {
  const rows = await SystemDesignComponent.find().sort({ category: 1, name: 1 }).lean();
  return rows.map((row: any) => ({ ...row, id: String(row._id) }));
}

export async function createComponentAdmin(body: any, userId: string) {
  const payload = buildComponentPayload(body);
  const existing = await SystemDesignComponent.findOne({ key: payload.key }).lean();
  if (existing) throw new SdHttpError(409, `A component with key "${payload.key}" already exists`);
  const created = await SystemDesignComponent.create({
    ...payload,
    version: 1,
    isActive: body?.isActive === undefined ? true : Boolean(body.isActive),
    isArchived: false,
    createdBy: userId,
    updatedBy: userId,
  });
  return created.toObject();
}

export async function updateComponentAdmin(componentId: string, body: any, userId: string) {
  if (!isValidObjectId(componentId)) throw new SdHttpError(404, 'Component not found');
  const existing = await SystemDesignComponent.findById(componentId);
  if (!existing) throw new SdHttpError(404, 'Component not found');
  const payload = buildComponentPayload(body, existing.toObject());
  const updated = await SystemDesignComponent.findByIdAndUpdate(
    componentId,
    {
      $set: {
        ...payload,
        isActive: body?.isActive === undefined ? existing.isActive : Boolean(body.isActive),
        version: (existing.version ?? 1) + 1,
        updatedBy: userId,
      },
    },
    { new: true },
  ).lean();
  return updated;
}

export async function deleteComponentAdmin(componentId: string) {
  if (!isValidObjectId(componentId)) throw new SdHttpError(404, 'Component not found');
  const existing = await SystemDesignComponent.findById(componentId);
  if (!existing) throw new SdHttpError(404, 'Component not found');
  const referenced = await assessmentsReferencingComponent(existing.key);
  if (referenced.length > 0) {
    existing.isArchived = true;
    existing.isActive = false;
    await existing.save();
    return {
      archived: true,
      deleted: false,
      referencedBy: referenced.map((a: any) => a.title).slice(0, 20),
      message: `Component is referenced by ${referenced.length} assessment(s), so it was archived instead of deleted.`,
    };
  }
  await SystemDesignComponent.deleteOne({ _id: existing._id });
  return { archived: false, deleted: true, referencedBy: [], message: 'Component deleted.' };
}
