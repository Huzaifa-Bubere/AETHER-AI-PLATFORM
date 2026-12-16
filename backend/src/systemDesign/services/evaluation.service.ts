import { EVALUATION_ENGINE_VERSION, STANDARD_CRITERIA } from '../constants';
import {
  analyzeStructure,
  toComponentMap,
  validateDiagram,
  type ComponentDef,
  type DiagramIssue,
  type SdArchitecture,
  type SdNode,
} from './diagram.service';
import { generateJson } from '../../services/ai/provider';
import logger from '../../utils/logger';

const round2 = (n: number): number => Math.round(n * 100) / 100;

function truthy(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value > 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    return v.length > 0 && v !== 'false' && v !== '0' && v !== 'no';
  }
  return Boolean(value);
}

function propertyMatches(
  config: Record<string, unknown>,
  property: string,
  operator: string | undefined,
  value: unknown,
): boolean {
  const actual = config?.[property];
  switch (operator || 'truthy') {
    case 'truthy':
      return truthy(actual);
    case 'falsy':
      return !truthy(actual);
    case 'equals':
      return String(actual ?? '') === String(value ?? '');
    case 'notEquals':
      return String(actual ?? '') !== String(value ?? '');
    case 'gte':
      return Number.isFinite(Number(actual)) && Number(actual) >= Number(value);
    case 'lte':
      return Number.isFinite(Number(actual)) && Number(actual) <= Number(value);
    case 'includes':
      if (Array.isArray(actual)) return actual.map(String).includes(String(value));
      return String(actual ?? '').includes(String(value ?? ''));
    default:
      return false;
  }
}

interface CheckContext {
  nodes: SdNode[];
  edges: SdArchitecture['edges'];
  components: Map<string, ComponentDef>;
  nodesByKey: Map<string, SdNode[]>;
  nodeById: Map<string, SdNode>;
  structural: ReturnType<typeof analyzeStructure>;
}

function pathExists(ctx: CheckContext, fromKey: string, toKey: string): boolean {
  const starts = (ctx.nodesByKey.get(fromKey) ?? []).map(n => n.id);
  const targets = new Set((ctx.nodesByKey.get(toKey) ?? []).map(n => n.id));
  if (!starts.length || !targets.size) return false;
  const out = new Map<string, string[]>();
  for (const e of ctx.edges) {
    const list = out.get(e.source) ?? [];
    list.push(e.target);
    out.set(e.source, list);
  }
  const visited = new Set(starts);
  const queue = [...starts];
  while (queue.length) {
    const current = queue.shift()!;
    if (targets.has(current)) return true;
    for (const next of out.get(current) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

function evaluateCheck(check: any, ctx: CheckContext): boolean {
  const componentKey = String(check.componentKey ?? '');
  const countOf = (key: string) => (ctx.nodesByKey.get(key) ?? []).length;
  const edgesBetween = (fromKey: string, toKey: string, type?: string) =>
    ctx.edges.filter(e => {
      const s = ctx.nodeById.get(e.source)?.componentKey;
      const t = ctx.nodeById.get(e.target)?.componentKey;
      if (s !== fromKey || t !== toKey) return false;
      return type ? e.connectionType === type : true;
    });

  switch (check.type) {
    case 'hasComponent':
      return countOf(componentKey) > 0;
    case 'hasAnyComponent':
      return (Array.isArray(check.componentKeys) ? check.componentKeys : []).some((k: string) => countOf(String(k)) > 0);
    case 'noComponent':
      return countOf(componentKey) === 0;
    case 'componentCountAtLeast':
      return countOf(componentKey) >= (Number(check.value) || 1);
    case 'componentCountAtMost':
      return countOf(componentKey) <= (Number(check.value) || 0);
    case 'hasMinComponents':
      return ctx.nodes.length >= (Number(check.value) || 1);
    case 'maxTotalComponents':
      return ctx.nodes.length <= (Number(check.value) || 0);
    case 'hasConnection': {
      const fromKey = String(check.fromKey ?? '');
      const toKey = String(check.toKey ?? '');
      const matches = edgesBetween(fromKey, toKey, check.connectionType || undefined);
      return matches.length > 0;
    }
    case 'noConnection':
      return edgesBetween(String(check.fromKey ?? ''), String(check.toKey ?? ''), check.connectionType || undefined).length === 0;
    case 'hasConnectionType':
      return ctx.edges.filter(e => e.connectionType === String(check.connectionType ?? '')).length >= (Number(check.value) || 1);
    case 'hasProperty': {
      const list = ctx.nodesByKey.get(componentKey) ?? [];
      return list.some(n => propertyMatches(n.config ?? {}, String(check.property ?? ''), check.operator, check.value));
    }
    case 'noUnconnectedComponents':
      return ctx.nodes.length > 0 && ctx.structural.unconnected.length === 0;
    case 'hasDataPath': {
      const fromKey = check.fromKey ? String(check.fromKey) : null;
      const toKey = check.toKey ? String(check.toKey) : null;
      if (fromKey && toKey) return pathExists(ctx, fromKey, toKey);
      return ctx.structural.hasDataPath;
    }
    case 'noSinglePointOfFailure':
      return ctx.structural.singlePointsOfFailure.length === 0;
    default:
      return false;
  }
}

function describeCheck(check: any, nameOf: (key: string) => string): string {
  switch (check.type) {
    case 'hasComponent':
    case 'noComponent':
      return `${check.type === 'noComponent' ? 'Avoid' : 'Include'} ${nameOf(String(check.componentKey || ''))}`;
    case 'hasAnyComponent':
      return `Include one of: ${(check.componentKeys || []).map((k: string) => nameOf(String(k))).join(', ')}`;
    case 'componentCountAtLeast':
      return `Run at least ${Number(check.value) || 1} ${nameOf(String(check.componentKey || ''))} instance(s)`;
    case 'componentCountAtMost':
      return `Use at most ${Number(check.value) || 0} ${nameOf(String(check.componentKey || ''))} instance(s)`;
    case 'hasConnection':
      return `Connect ${nameOf(String(check.fromKey || ''))} to ${nameOf(String(check.toKey || ''))}`;
    case 'noConnection':
      return `Do not connect ${nameOf(String(check.fromKey || ''))} directly to ${nameOf(String(check.toKey || ''))}`;
    case 'hasConnectionType':
      return `Use at least ${Number(check.value) || 1} ${String(check.connectionType || '').replace(/_/g, ' ')} connection(s)`;
    case 'hasProperty':
      return `Configure ${nameOf(String(check.componentKey || ''))} property "${String(check.property || '')}"`;
    case 'noUnconnectedComponents':
      return 'Connect every component into the architecture';
    case 'hasDataPath':
      return check.fromKey && check.toKey
        ? `Provide a data path from ${nameOf(String(check.fromKey))} to ${nameOf(String(check.toKey))}`
        : 'Provide a data path from a client to a database';
    case 'noSinglePointOfFailure':
      return 'Remove single points of failure';
    case 'hasMinComponents':
      return `Use at least ${Number(check.value) || 1} components`;
    case 'maxTotalComponents':
      return `Use at most ${Number(check.value) || 0} components`;
    default:
      return String(check.label || 'Architecture requirement');
  }
}

function synthesizeChecks(
  key: string,
  config: any,
  nameOf: (key: string) => string,
): any[] {
  const required: string[] = (config.requiredComponents ?? []).map(String).filter(Boolean);
  const forbidden: string[] = (config.forbiddenComponents ?? []).map(String).filter(Boolean);
  if (key === 'componentSelection') {
    const checks: any[] = [];
    for (const k of required) {
      checks.push({ id: `req-${k}`, type: 'hasComponent', componentKey: k, weight: 1, label: `Include ${nameOf(k)}` });
    }
    for (const k of forbidden) {
      checks.push({ id: `forbid-${k}`, type: 'noComponent', componentKey: k, weight: 1, label: `Do not use ${nameOf(k)}` });
    }
    const maxComponents = Number(config.maxComponents) || 0;
    const minComponents = Number(config.minComponents) || 0;
    if (minComponents > 0) {
      checks.push({ id: 'min-components', type: 'hasMinComponents', value: minComponents, weight: 1, label: `Use at least ${minComponents} components` });
    }
    if (maxComponents > 0) {
      checks.push({ id: 'max-components', type: 'maxTotalComponents', value: maxComponents, weight: 1, label: `Use at most ${maxComponents} components` });
    }
    if (!checks.length) {
      checks.push({ id: 'has-components', type: 'hasMinComponents', value: 1, weight: 1, label: 'Include at least one component' });
    }
    return checks;
  }
  if (key === 'connections') {
    const checks: any[] = [];
    for (const rc of Array.isArray(config.requiredConnections) ? config.requiredConnections : []) {
      if (!rc || !rc.from || !rc.to) continue;
      checks.push({
        id: `conn-${rc.from}-${rc.to}`,
        type: 'hasConnection',
        fromKey: String(rc.from),
        toKey: String(rc.to),
        connectionType: rc.type ? String(rc.type) : undefined,
        weight: 1,
        label: `Connect ${nameOf(String(rc.from))} to ${nameOf(String(rc.to))}`,
      });
    }
    for (const fc of Array.isArray(config.forbiddenConnections) ? config.forbiddenConnections : []) {
      if (!fc || !fc.from || !fc.to) continue;
      checks.push({
        id: `noconn-${fc.from}-${fc.to}`,
        type: 'noConnection',
        fromKey: String(fc.from),
        toKey: String(fc.to),
        connectionType: fc.type ? String(fc.type) : undefined,
        weight: 1,
        label: `Do not connect ${nameOf(String(fc.from))} directly to ${nameOf(String(fc.to))}`,
      });
    }
    if (!checks.length) {
      checks.push({ id: 'connected', type: 'noUnconnectedComponents', weight: 1, label: 'Connect every component into the architecture' });
    }
    return checks;
  }
  return [];
}

export interface CheckResult {
  id: string;
  label: string;
  matched: boolean;
  weight: number;
  hidden?: boolean;
}

export interface CriterionResult {
  key: string;
  label: string;
  maxMarks: number;
  awardedMarks: number;
  checks: CheckResult[];
}

export interface EvaluationComputation {
  engineVersion: string;
  criteria: CriterionResult[];
  rawScore: number;
  totalScore: number;
  maxMarks: number;
  percentage: number;
  hintPenalty: number;
  correctComponents: Array<{ key: string; name: string }>;
  missingComponents: Array<{ key: string; name: string }>;
  forbiddenComponents: Array<{ key: string; name: string }>;
  requiredConnectionsMissing: Array<{ from: string; to: string; type: string; label: string }>;
  forbiddenConnectionsPresent: Array<{ from: string; to: string; label: string }>;
  invalidConnections: Array<{ message: string }>;
  propertyIssues: DiagramIssue[];
  warnings: DiagramIssue[];
  ruleViolations: DiagramIssue[];
  stats: Record<string, number>;
}

export interface EvaluateInput {
  maxMarks: number;
  evaluationConfig: any;
  architecture: any;
  components: ComponentDef[] | Map<string, ComponentDef>;
  revealedHints?: Array<{ penaltyMarks?: number }>;
  includeHidden?: boolean;
}

/**
 * Authoritative rule-based + structural evaluation. Pure and deterministic —
 * the same input always produces the same score, which is what makes the
 * stored evaluation auditable.
 */
export function evaluateDesign(input: EvaluateInput): EvaluationComputation {
  const components = input.components instanceof Map
    ? input.components
    : toComponentMap(input.components as ComponentDef[]);
  const rawConfig = input.evaluationConfig && typeof input.evaluationConfig === 'object' ? input.evaluationConfig : {};
  const validation = validateDiagram(input.architecture, { components, enforceAllowed: false });
  const arch = validation.architecture;
  const structural = analyzeStructure(arch, components);
  const nodes = arch.nodes;
  const edges = arch.edges;
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  const nodesByKey = new Map<string, SdNode[]>();
  for (const n of nodes) {
    const list = nodesByKey.get(n.componentKey) ?? [];
    list.push(n);
    nodesByKey.set(n.componentKey, list);
  }
  const nameOf = (key: string) => components.get(key)?.name || key;

  const ctx: CheckContext = { nodes, edges, components, nodesByKey, nodeById, structural };

  const configuredCriteria = Array.isArray(rawConfig.criteria)
    ? rawConfig.criteria.filter((c: any) => c && typeof c.key === 'string')
    : [];
  const criteriaDefs = configuredCriteria.length
    ? configuredCriteria.map((c: any) => ({
        key: String(c.key),
        label: String(c.label || c.key),
        maxMarks: Number(c.maxMarks) || 0,
        checks: Array.isArray(c.checks) ? c.checks.filter(Boolean) : [],
      }))
    : STANDARD_CRITERIA.map(c => ({ ...c, checks: [] as any[] }));

  const criteriaMaxSum = criteriaDefs.reduce((sum: number, c: any) => sum + c.maxMarks, 0);
  const maxMarks = Number(input.maxMarks) > 0 ? Number(input.maxMarks) : criteriaMaxSum || 100;
  const scale = criteriaMaxSum > 0 && criteriaMaxSum !== maxMarks ? maxMarks / criteriaMaxSum : 1;

  const criteria: CriterionResult[] = [];
  for (const def of criteriaDefs) {
    const checks = def.checks.length ? def.checks : synthesizeChecks(def.key, rawConfig, nameOf);
    let matchedWeight = 0;
    let totalWeight = 0;
    const results: CheckResult[] = [];
    for (let i = 0; i < checks.length; i++) {
      const check = checks[i];
      if (!check || typeof check.type !== 'string') continue;
      const weight = Number.isFinite(Number(check.weight)) && Number(check.weight) > 0 ? Number(check.weight) : 1;
      const matched = evaluateCheck(check, ctx);
      totalWeight += weight;
      if (matched) matchedWeight += weight;
      results.push({
        id: String(check.id || `${def.key}-${i + 1}`),
        label: String(check.label || describeCheck(check, nameOf)),
        matched,
        weight,
        hidden: Boolean(check.hidden),
      });
    }
    const ratio = totalWeight > 0 ? matchedWeight / totalWeight : 0;
    const awardedMarks = round2(ratio * def.maxMarks * scale);
    criteria.push({
      key: def.key,
      label: def.label,
      maxMarks: round2(def.maxMarks * scale),
      awardedMarks,
      checks: results,
    });
  }

  const requiredComponents: string[] = (rawConfig.requiredComponents ?? []).map(String).filter(Boolean);
  const forbiddenComponentsList: string[] = (rawConfig.forbiddenComponents ?? []).map(String).filter(Boolean);
  const correctComponents = requiredComponents
    .filter(k => (nodesByKey.get(k) ?? []).length > 0)
    .map(k => ({ key: k, name: nameOf(k) }));
  const missingComponents = requiredComponents
    .filter(k => (nodesByKey.get(k) ?? []).length === 0)
    .map(k => ({ key: k, name: nameOf(k) }));
  const forbiddenComponents = forbiddenComponentsList
    .filter(k => (nodesByKey.get(k) ?? []).length > 0)
    .map(k => ({ key: k, name: nameOf(k) }));

  const keyOfNode = (id: string) => nodeById.get(id)?.componentKey;
  const requiredConnectionsMissing: EvaluationComputation['requiredConnectionsMissing'] = [];
  for (const rc of Array.isArray(rawConfig.requiredConnections) ? rawConfig.requiredConnections : []) {
    if (!rc || !rc.from || !rc.to) continue;
    const found = edges.some(
      e =>
        keyOfNode(e.source) === String(rc.from) &&
        keyOfNode(e.target) === String(rc.to) &&
        (!rc.type || e.connectionType === String(rc.type)),
    );
    if (!found) {
      requiredConnectionsMissing.push({
        from: String(rc.from),
        to: String(rc.to),
        type: String(rc.type || ''),
        label: `Connect ${nameOf(String(rc.from))} to ${nameOf(String(rc.to))}`,
      });
    }
  }
  const forbiddenConnectionsPresent: EvaluationComputation['forbiddenConnectionsPresent'] = [];
  for (const fc of Array.isArray(rawConfig.forbiddenConnections) ? rawConfig.forbiddenConnections : []) {
    if (!fc || !fc.from || !fc.to) continue;
    const found = edges.some(
      e =>
        keyOfNode(e.source) === String(fc.from) &&
        keyOfNode(e.target) === String(fc.to) &&
        (!fc.type || e.connectionType === String(fc.type)),
    );
    if (found) {
      forbiddenConnectionsPresent.push({
        from: String(fc.from),
        to: String(fc.to),
        label: `${nameOf(String(fc.from))} should not connect directly to ${nameOf(String(fc.to))}`,
      });
    }
  }

  const propertyIssues: DiagramIssue[] = [...validation.propertyIssues];
  for (const rp of Array.isArray(rawConfig.requiredProperties) ? rawConfig.requiredProperties : []) {
    if (!rp || !rp.componentKey || !rp.property) continue;
    const list = nodesByKey.get(String(rp.componentKey)) ?? [];
    const satisfied = list.some(n => propertyMatches(n.config ?? {}, String(rp.property), rp.operator, rp.value));
    if (!satisfied) {
      propertyIssues.push({
        type: 'REQUIRED_PROPERTY',
        severity: 'warning',
        message: `${nameOf(String(rp.componentKey))} should set "${rp.property}" (${rp.operator || 'truthy'})`,
      });
    }
  }

  const invalidConnections = validation.errors
    .filter(message => /connection/i.test(message))
    .map(message => ({ message }));

  const minComponents = Number(rawConfig.minComponents) || 0;
  const maxComponents = Number(rawConfig.maxComponents) || 0;
  const countViolations: DiagramIssue[] = [];
  if (minComponents > 0 && nodes.length < minComponents) {
    countViolations.push({
      type: 'COMPONENT_COUNT',
      severity: 'error',
      message: `Use at least ${minComponents} components (currently ${nodes.length})`,
    });
  }
  if (maxComponents > 0 && nodes.length > maxComponents) {
    countViolations.push({
      type: 'COMPONENT_COUNT',
      severity: 'warning',
      message: `Use at most ${maxComponents} components (currently ${nodes.length})`,
    });
  }

  const warnings = [...structural.warnings, ...countViolations];
  const ruleViolations: DiagramIssue[] = [
    ...missingComponents.map(c => ({
      type: 'MISSING_COMPONENT',
      severity: 'error' as const,
      message: `Missing required component: ${c.name}`,
    })),
    ...forbiddenComponents.map(c => ({
      type: 'FORBIDDEN_COMPONENT',
      severity: 'error' as const,
      message: `Component not allowed in this design: ${c.name}`,
    })),
    ...invalidConnections.map(c => ({
      type: 'INVALID_CONNECTION',
      severity: 'error' as const,
      message: c.message,
    })),
    ...requiredConnectionsMissing.map(c => ({
      type: 'MISSING_CONNECTION',
      severity: 'warning' as const,
      message: `Missing required connection: ${c.label}`,
    })),
    ...forbiddenConnectionsPresent.map(c => ({
      type: 'FORBIDDEN_CONNECTION',
      severity: 'warning' as const,
      message: c.label,
    })),
    ...propertyIssues,
    ...warnings,
  ];

  const hintPenalty = (input.revealedHints ?? []).reduce(
    (sum, h) => sum + Math.max(0, Number(h?.penaltyMarks) || 0),
    0,
  );
  const rawScore = round2(Math.min(maxMarks, criteria.reduce((s, c) => s + c.awardedMarks, 0)));
  const totalScore = round2(Math.max(0, rawScore - hintPenalty));
  const percentage = maxMarks > 0 ? round2((totalScore / maxMarks) * 100) : 0;

  return {
    engineVersion: EVALUATION_ENGINE_VERSION,
    criteria,
    rawScore,
    totalScore,
    maxMarks,
    percentage,
    hintPenalty: round2(Math.min(hintPenalty, rawScore)),
    correctComponents,
    missingComponents,
    forbiddenComponents,
    requiredConnectionsMissing,
    forbiddenConnectionsPresent,
    invalidConnections,
    propertyIssues,
    warnings,
    ruleViolations,
    stats: {
      ...structural.stats,
      invalidConnections: invalidConnections.length,
      missingComponents: missingComponents.length,
    },
  };
}

/** Public view of an evaluation — hidden scoring checks are removed. */
export function publicEvaluation(evaluation: EvaluationComputation): EvaluationComputation {
  return {
    ...evaluation,
    criteria: evaluation.criteria.map(c => ({
      ...c,
      checks: (c.checks ?? [])
        .filter(chk => !chk.hidden)
        .map(({ hidden: _hidden, ...rest }) => rest),
    })),
  };
}

/** Validation feedback (no scores) used by POST /validate. */
export function validateDesignAgainstRules(input: {
  maxMarks: number;
  evaluationConfig: any;
  architecture: any;
  components: ComponentDef[] | Map<string, ComponentDef>;
}): {
  valid: boolean;
  stats: Record<string, number>;
  issues: DiagramIssue[];
} {
  const components = input.components instanceof Map
    ? input.components
    : toComponentMap(input.components as ComponentDef[]);
  const diagram = validateDiagram(input.architecture, { components, enforceAllowed: false });
  const evaluation = evaluateDesign({ ...input, components });
  const issues: DiagramIssue[] = [];
  for (const message of diagram.errors) {
    issues.push({ type: 'INVALID_DIAGRAM', severity: 'error', message });
  }
  for (const c of evaluation.missingComponents) {
    issues.push({ type: 'MISSING_COMPONENT', severity: 'error', message: `Missing required component: ${c.name}` });
  }
  for (const c of evaluation.forbiddenComponents) {
    issues.push({ type: 'FORBIDDEN_COMPONENT', severity: 'warning', message: `Component not allowed in this design: ${c.name}` });
  }
  for (const c of evaluation.requiredConnectionsMissing) {
    issues.push({ type: 'MISSING_CONNECTION', severity: 'warning', message: `Missing required connection: ${c.label}` });
  }
  for (const c of evaluation.forbiddenConnectionsPresent) {
    issues.push({ type: 'FORBIDDEN_CONNECTION', severity: 'warning', message: c.label });
  }
  for (const issue of evaluation.propertyIssues) issues.push(issue);
  for (const issue of evaluation.warnings) issues.push(issue);
  for (const criterion of evaluation.criteria) {
    for (const chk of criterion.checks) {
      if (chk.hidden || chk.matched) continue;
      if (chk.label && /^Include |^Do not |^Connect |^Run at least |^Use at least |^Use at most |^Configure /.test(chk.label)) {
        // Requirements already reported above; other guidance is surfaced once.
        continue;
      }
      issues.push({ type: 'ARCHITECTURE_RULE', severity: 'warning', message: `${criterion.label}: ${chk.label}` });
    }
  }
  const deduped = issues.filter(
    (issue, index, all) => all.findIndex(i => i.type === issue.type && i.message === issue.message) === index,
  );
  return {
    valid: deduped.every(i => i.severity !== 'error'),
    stats: {
      ...evaluation.stats,
      components: diagram.architecture.nodes.length,
      connections: diagram.architecture.edges.length,
    },
    issues: deduped.slice(0, 60),
  };
}

// ── AI feedback (advisory only) ─────────────────────────────────────────────

export interface AiFeedback {
  available: boolean;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  bottlenecks: string[];
  missingConsiderations: string[];
  suggestions: string[];
  alternatives: string[];
}

export function emptyAiFeedback(summary: string): AiFeedback {
  return {
    available: false,
    summary,
    strengths: [],
    weaknesses: [],
    bottlenecks: [],
    missingConsiderations: [],
    suggestions: [],
    alternatives: [],
  };
}

function stringList(value: unknown, max = 6): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(v => typeof v === 'string' && v.trim().length > 0)
    .map(v => (v as string).trim().slice(0, 400))
    .slice(0, max);
}

/** Strict schema validation of untrusted AI output. Returns null when invalid. */
export function validateAiFeedbackPayload(raw: any): AiFeedback | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 1200) : '';
  const feedback: AiFeedback = {
    available: true,
    summary,
    strengths: stringList(raw.strengths),
    weaknesses: stringList(raw.weaknesses),
    bottlenecks: stringList(raw.bottlenecks),
    missingConsiderations: stringList(raw.missingConsiderations),
    suggestions: stringList(raw.suggestions),
    alternatives: stringList(raw.alternatives),
  };
  const hasContent =
    summary ||
    feedback.strengths.length ||
    feedback.weaknesses.length ||
    feedback.bottlenecks.length ||
    feedback.missingConsiderations.length ||
    feedback.suggestions.length ||
    feedback.alternatives.length;
  return hasContent ? feedback : null;
}

export async function generateAiFeedback(input: {
  assessment: {
    problemStatement?: string;
    functionalRequirements?: string[];
    nonFunctionalRequirements?: string[];
    constraints?: string[];
    expectedTraffic?: string;
    expectedUsers?: string;
    performanceConstraints?: string;
    availabilityRequirements?: string;
  };
  architecture: SdArchitecture;
  components: ComponentDef[] | Map<string, ComponentDef>;
  evaluation: EvaluationComputation;
}): Promise<AiFeedback> {
  const components = input.components instanceof Map
    ? input.components
    : toComponentMap(input.components as ComponentDef[]);
  const nameOf = (key: string) => components.get(key)?.name || key;

  const architectureJson = {
    components: input.architecture.nodes.map(n => ({
      id: n.id,
      type: n.componentKey,
      name: nameOf(n.componentKey),
      label: n.label,
      config: n.config,
    })),
    connections: input.architecture.edges.map(e => ({
      from: nameOf(input.architecture.nodes.find(n => n.id === e.source)?.componentKey || ''),
      to: nameOf(input.architecture.nodes.find(n => n.id === e.target)?.componentKey || ''),
      type: e.connectionType,
    })),
  };

  const publicResult = publicEvaluation(input.evaluation);
  const prompt = [
    'You are a senior distributed-systems architect reviewing a candidate system design diagram.',
    'Give advisory feedback only. Do not invent or change numeric scores.',
    `Problem statement: ${input.assessment.problemStatement || ''}`,
    `Functional requirements: ${(input.assessment.functionalRequirements ?? []).join('; ')}`,
    `Non-functional requirements: ${(input.assessment.nonFunctionalRequirements ?? []).join('; ')}`,
    `Constraints: ${(input.assessment.constraints ?? []).join('; ')}`,
    `Expected traffic: ${input.assessment.expectedTraffic || 'not specified'}`,
    `Performance constraints: ${input.assessment.performanceConstraints || 'not specified'}`,
    `Availability requirements: ${input.assessment.availabilityRequirements || 'not specified'}`,
    `Candidate architecture JSON: ${JSON.stringify(architectureJson).slice(0, 12000)}`,
    `Automated evaluation (authoritative): ${JSON.stringify({
      criteria: publicResult.criteria.map(c => ({ criterion: c.label, awarded: c.awardedMarks, max: c.maxMarks })),
      missingComponents: publicResult.missingComponents.map(c => c.name),
      warnings: publicResult.warnings.slice(0, 12).map(w => w.message),
      total: publicResult.totalScore,
      maxMarks: publicResult.maxMarks,
    }).slice(0, 6000)}`,
    'Return ONLY valid JSON with this exact shape:',
    '{"summary":"2-3 sentence overall review","strengths":["..."],"weaknesses":["..."],"bottlenecks":["..."],"missingConsiderations":["..."],"suggestions":["..."],"alternatives":["..."]}',
    'Use at most 5 short items per list. Each item under 300 characters. Do not restate hidden scoring rules as facts.',
  ].join('\n');

  try {
    const raw = await generateJson(prompt, 20000);
    const parsed = validateAiFeedbackPayload(raw);
    if (!parsed) {
      logger.warn('[system-design] AI feedback failed schema validation');
      return emptyAiFeedback('AI feedback returned an invalid response. Rule-based evaluation is unaffected.');
    }
    return parsed;
  } catch (error: any) {
    logger.warn('[system-design] AI feedback unavailable', { message: error?.message });
    return emptyAiFeedback('AI feedback is unavailable right now. Rule-based evaluation is unaffected.');
  }
}
