import { AICodingAssessment } from '../models/AICodingAssessment';
import { AICodingStage } from '../models/AICodingStage';
import { AICodingProjectTemplate } from '../models/AICodingProjectTemplate';
import { AICodingAttempt } from '../models/AICodingAttempt';
import {
  AC_AI_POLICIES,
  AC_AI_POLICY_LABELS,
  AC_CATEGORIES,
  AC_DEFAULT_STAGE_DURATION,
  AC_DEFAULT_WEIGHTS,
  AC_DIFFICULTIES,
  AC_LIMITS,
  AC_STAGE1_CRITERIA,
  AC_STAGE2_CRITERIA,
  AC_TRANSITION_MODES,
} from '../constants';
import { clamp, createHttpError, normalizeWeights, safeJson, safeList, safeRelativePath, round2 } from './utils';
import * as projectTemplateService from './projectTemplate.service';

function toArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

function cleanTestFiles(value: any, label: string): Array<{ path: string; content: string }> {
  const list = toArray(value);
  if (list.length > AC_LIMITS.maxHiddenTestsPerStage) throw createHttpError(400, `Too many ${label} files`);
  return list.map((t: any) => {
    let rel: string;
    try {
      rel = safeRelativePath(t?.path);
    } catch (err: any) {
      throw createHttpError(400, `${label}: ${err?.message || 'invalid path'}`);
    }
    const content = String(t?.content ?? '');
    if (Buffer.byteLength(content, 'utf8') > AC_LIMITS.maxFileBytes) throw createHttpError(413, `${label} ${rel} is too large`);
    return { path: rel, content };
  });
}

/** Scale the default criteria so their marks always equal the stage marks. */
export function defaultCriteriaForStage(stageType: 'repair' | 'feature', marks: number): Array<{ key: string; label: string; maxMarks: number }> {
  const base = stageType === 'repair' ? AC_STAGE1_CRITERIA : AC_STAGE2_CRITERIA;
  const baseTotal = base.reduce((s, c) => s + c.maxMarks, 0) || 1;
  let assigned = 0;
  const out = base.map((c, i) => {
    const scaled = i === base.length - 1 ? marks - assigned : Math.round((c.maxMarks / baseTotal) * marks);
    assigned += scaled;
    return { key: c.key, label: c.label, maxMarks: scaled };
  });
  return out;
}

/** Validate and normalize criteria for a stage. Marks must equal the stage marks. */
export function normalizeStageCriteria(criteriaInput: any, marks: number, stageType: 'repair' | 'feature'): Array<{ key: string; label: string; maxMarks: number; weight: number }> {
  const list = toArray(criteriaInput);
  if (list.length === 0) {
    return defaultCriteriaForStage(stageType, marks).map((c) => ({ ...c, weight: 0 }));
  }
  const out = list.map((c: any, i: number) => ({
    key: String(c?.key || `criterion-${i + 1}`).trim(),
    label: String(c?.label || c?.key || `Criterion ${i + 1}`),
    maxMarks: Number(c?.maxMarks),
    weight: Number(c?.weight) > 0 ? Number(c.weight) : 0,
  }));
  const seen = new Set<string>();
  for (const c of out) {
    if (!c.key) throw createHttpError(400, 'Criterion key is required');
    if (seen.has(c.key)) throw createHttpError(400, `Duplicate criterion key: ${c.key}`);
    seen.add(c.key);
    if (!Number.isFinite(c.maxMarks) || c.maxMarks < 0) throw createHttpError(400, `Invalid marks for criterion ${c.key}`);
  }
  const total = out.reduce((s, c) => s + c.maxMarks, 0);
  if (Math.abs(total - marks) > 0.01) {
    throw createHttpError(400, `Stage evaluation criteria total (${round2(total)}) must equal stage marks (${marks})`);
  }
  return out;
}

function normalizeDefects(input: any): any[] {
  const list = toArray(input);
  if (list.length > AC_LIMITS.maxDefects) throw createHttpError(400, 'Too many defects');
  const seen = new Set<string>();
  return list.map((d: any, i: number) => {
    const defectId = String(d?.defectId || `defect-${i + 1}`).trim();
    if (seen.has(defectId)) throw createHttpError(400, `Duplicate defect id: ${defectId}`);
    seen.add(defectId);
    const hiddenTests = cleanTestFiles(d?.hiddenTests, 'Hidden test');
    const hiddenTestIds = safeList(d?.hiddenTestIds, [defectId]);
    return {
      defectId,
      title: String(d?.title || `Defect ${i + 1}`),
      description: String(d?.description || ''),
      category: String(d?.category || 'logic'),
      difficulty: String(d?.difficulty || 'Medium'),
      affectedFiles: safeList(d?.affectedFiles),
      expectedBehavior: String(d?.expectedBehavior || ''),
      hiddenTests,
      hiddenTestIds: hiddenTestIds.length > 0 ? hiddenTestIds : [defectId],
      marks: Number(d?.marks) > 0 ? Number(d.marks) : 5,
      hints: safeList(d?.hints),
      timeAllocationMinutes: Number(d?.timeAllocationMinutes) > 0 ? Number(d.timeAllocationMinutes) : 10,
      requiredRegressionChecks: safeList(d?.requiredRegressionChecks),
    };
  });
}

function normalizeRequirements(input: any): any[] {
  const list = toArray(input);
  if (list.length > AC_LIMITS.maxRequirements) throw createHttpError(400, 'Too many requirements');
  const seen = new Set<string>();
  return list.map((r: any, i: number) => {
    const requirementId = String(r?.requirementId || `req-${i + 1}`).trim();
    if (seen.has(requirementId)) throw createHttpError(400, `Duplicate requirement id: ${requirementId}`);
    seen.add(requirementId);
    return {
      requirementId,
      title: String(r?.title || `Requirement ${i + 1}`),
      description: String(r?.description || ''),
      category: String(r?.category || 'functional'),
      mandatory: r?.mandatory !== false,
      weight: Number(r?.weight) > 0 ? Number(r.weight) : 1,
      validationCriteria: String(r?.validationCriteria || ''),
      testIds: safeList(r?.testIds, [requirementId]),
    };
  });
}

function normalizeTransition(value: any, existing?: any): any {
  const mode = String(value?.mode || existing?.mode || 'after_evaluation');
  if (!AC_TRANSITION_MODES.includes(mode as any)) throw createHttpError(400, `Invalid transition mode: ${mode}`);
  return {
    mode,
    manualApprovedBy: value?.manualApprovedBy ?? existing?.manualApprovedBy ?? '',
    manualApprovedAt: value?.manualApprovedAt ?? existing?.manualApprovedAt ?? null,
  };
}

function buildStagePayload(stageType: 'repair' | 'feature', input: any, marks: number, order: number, existing?: any): any {
  const src = input && typeof input === 'object' ? input : {};
  const ex = existing || {};
  const pick = (key: string, fallback: any) => (src[key] !== undefined ? src[key] : (ex[key] !== undefined ? ex[key] : fallback));
  const durationMinutes = clamp(Number(pick('durationMinutes', AC_DEFAULT_STAGE_DURATION)) || AC_DEFAULT_STAGE_DURATION, 1, AC_LIMITS.maxDurationMinutes);
  const evalConfigInput = src.evaluationConfiguration !== undefined ? src.evaluationConfiguration : (ex.evaluationConfiguration || {});
  const criteriaInput = Array.isArray(evalConfigInput) ? evalConfigInput : evalConfigInput?.criteria;
  const criteriaExplicit = Array.isArray(evalConfigInput) && evalConfigInput.length > 0;
  let criteria: any[];
  if (criteriaExplicit) {
    criteria = normalizeStageCriteria(criteriaInput, marks, stageType);
  } else {
    // No criteria sent: scale the stage defaults so stage marks always match.
    criteria = defaultCriteriaForStage(stageType, marks).map((c) => ({ ...c, weight: 0 }));
  }
  const weights = normalizeWeights(evalConfigInput?.weights, AC_DEFAULT_WEIGHTS);
  const defects = stageType === 'repair' ? normalizeDefects(pick('defects', [])) : [];
  const requirements = normalizeRequirements(pick('requirements', []));
  return {
    stageType,
    order,
    enabled: pick('enabled', true) !== false,
    title: String(pick('title', stageType === 'repair' ? 'Stage 1: Project Repair and Debugging' : 'Stage 2: New Feature Implementation')),
    instructions: String(pick('instructions', '')),
    durationMinutes,
    marks,
    objectives: safeList(pick('objectives', [])),
    visibleClues: safeList(pick('visibleClues', [])),
    requirements,
    acceptanceCriteria: safeList(pick('acceptanceCriteria', [])),
    defects,
    visibleTests: cleanTestFiles(pick('visibleTests', []), 'Visible test'),
    hiddenTests: cleanTestFiles(pick('hiddenTests', []), 'Hidden test'),
    regressionTests: cleanTestFiles(pick('regressionTests', []), 'Regression test'),
    evaluationConfiguration: {
      criteria,
      weights,
      passingPercentage: clamp(Number(evalConfigInput?.passingPercentage ?? 40) || 40, 0, 100),
      aiFeedbackEnabled: evalConfigInput?.aiFeedbackEnabled !== false,
    },
    transitionConfiguration: stageType === 'repair' ? normalizeTransition(src.transitionConfiguration, ex.transitionConfiguration) : normalizeTransition({ mode: 'after_evaluation' }, ex.transitionConfiguration),
  };
}

async function upsertStage(assessmentId: string, stageType: 'repair' | 'feature', payload: any, order: number, marks: number, userId: string): Promise<any> {
  const existing = await AICodingStage.findOne({ assessmentId, stageType }).lean();
  const data = buildStagePayload(stageType, payload, marks, order, existing || undefined);
  const doc = await AICodingStage.findOneAndUpdate(
    { assessmentId, stageType },
    { $set: { ...data, assessmentId, createdBy: existing?.createdBy || userId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  return doc;
}

function normalizeStagesInput(payload: any): { stage1: any; stage2: any } {
  const stages = payload?.stages;
  let s1 = payload?.stage1;
  let s2 = payload?.stage2;
  if (Array.isArray(stages)) {
    for (const s of stages) {
      if (s?.stageType === 'repair' || Number(s?.order) === 1) s1 = s;
      if (s?.stageType === 'feature' || Number(s?.order) === 2) s2 = s;
    }
  } else if (stages && typeof stages === 'object') {
    s1 = s1 ?? stages.stage1 ?? stages.repair;
    s2 = s2 ?? stages.stage2 ?? stages.feature;
  }
  return { stage1: s1, stage2: s2 };
}

function normalizeAssessmentPayload(payload: any, userId: string, existing?: any, template?: any): any {
  const ex = existing || {};
  const templateId = String(payload?.projectTemplateId ?? payload?.templateId ?? ex.projectTemplateId ?? '').trim();
  if (!templateId) throw createHttpError(400, 'projectTemplateId is required');
  const title = String(payload?.title ?? ex.title ?? '').trim();
  if (!title) throw createHttpError(400, 'title is required');
  const totalMarks = Number(payload?.totalMarks ?? payload?.maxMarks ?? ex.totalMarks ?? 100);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > AC_LIMITS.maxMarks) throw createHttpError(400, 'Invalid totalMarks');
  const stage1Enabled = true;
  const stage2Enabled = (payload?.stage2Enabled ?? ex.stage2Enabled ?? true) !== false;
  let stage1Marks = Number(payload?.stage1Marks ?? ex.stage1Marks ?? Math.round(totalMarks / 2));
  let stage2Marks = stage2Enabled ? Number(payload?.stage2Marks ?? ex.stage2Marks ?? totalMarks - stage1Marks) : 0;
  if (!stage2Enabled) stage1Marks = totalMarks;
  if (!Number.isFinite(stage1Marks) || stage1Marks <= 0 || !Number.isFinite(stage2Marks) || stage2Marks < 0) {
    throw createHttpError(400, 'Invalid stage marks');
  }
  if (Math.abs(stage1Marks + stage2Marks - totalMarks) > 0.01) {
    throw createHttpError(400, 'stage1Marks + stage2Marks must equal totalMarks');
  }
  const attemptLimit = clamp(Number(payload?.attemptLimit ?? payload?.maxAttempts ?? ex.attemptLimit ?? 5) || 5, 1, AC_LIMITS.maxAttempts);
  const difficulty = String(payload?.difficulty ?? ex.difficulty ?? 'Medium');
  if (!AC_DIFFICULTIES.includes(difficulty as any)) throw createHttpError(400, `Invalid difficulty: ${difficulty}`);
  const aiMode = String(payload?.aiAssistancePolicy?.mode ?? payload?.aiPolicyMode ?? ex.aiAssistancePolicy?.mode ?? 'concepts');
  if (!AC_AI_POLICIES.includes(aiMode as any)) throw createHttpError(400, `Invalid AI assistance policy: ${aiMode}`);
  const aiPolicy = {
    mode: aiMode,
    maxRequests: clamp(Number(payload?.aiAssistancePolicy?.maxRequests ?? ex.aiAssistancePolicy?.maxRequests ?? 20) || 20, 0, AC_LIMITS.maxAiRequestsPerAttempt),
    recordUsage: (payload?.aiAssistancePolicy?.recordUsage ?? ex.aiAssistancePolicy?.recordUsage ?? true) !== false,
  };
  const availabilityInput = payload?.availability ?? {};
  const availableFrom = availabilityInput.availableFrom !== undefined ? (availabilityInput.availableFrom ? new Date(availabilityInput.availableFrom) : null) : (payload?.availableFrom !== undefined ? (payload.availableFrom ? new Date(payload.availableFrom) : null) : (ex.availability?.availableFrom || null));
  const availableUntil = availabilityInput.availableUntil !== undefined ? (availabilityInput.availableUntil ? new Date(availabilityInput.availableUntil) : null) : (payload?.availableUntil !== undefined ? (payload.availableUntil ? new Date(payload.availableUntil) : null) : (ex.availability?.availableUntil || null));
  if (availableFrom && availableUntil && availableFrom > availableUntil) throw createHttpError(400, 'availableFrom must be before availableUntil');
  const evalInput = payload?.evaluationConfiguration ?? payload?.evaluationConfig ?? {};
  const exEval = ex.evaluationConfiguration || {};
  const weights = normalizeWeights(evalInput.weights ?? exEval.weights, AC_DEFAULT_WEIGHTS);
  const passingPercentage = clamp(Number(evalInput.passingPercentage ?? exEval.passingPercentage ?? 40) || 40, 0, 100);
  const { stage1, stage2 } = normalizeStagesInput(payload);
  const existingStage1 = ex.__stage1 || {};
  const existingStage2 = ex.__stage2 || {};
  const s1Data = buildStagePayload('repair', stage1 ? { ...existingStage1, ...stage1 } : existingStage1, stage1Marks, 1, existingStage1);
  const s2Data = buildStagePayload('feature', stage2 ? { ...existingStage2, ...stage2 } : existingStage2, stage2Marks, 2, existingStage2);
  s2Data.enabled = stage2Enabled;
  const totalDuration = s1Data.durationMinutes + (stage2Enabled ? s2Data.durationMinutes : 0);
  if (totalDuration > AC_LIMITS.maxDurationMinutes) throw createHttpError(400, 'Total duration exceeds limit');

  return {
    assessment: {
      title,
      description: String(payload?.description ?? ex.description ?? ''),
      problemDescription: String(payload?.problemDescription ?? payload?.problemStatement ?? ex.problemDescription ?? ''),
      existingFunctionality: payload?.existingFunctionality !== undefined ? safeList(payload.existingFunctionality) : (ex.existingFunctionality || []),
      category: String(payload?.category ?? ex.category ?? AC_CATEGORIES[0]),
      difficulty,
      technologyStack: payload?.technologyStack !== undefined ? safeList(payload.technologyStack) : (ex.technologyStack || template?.technologyStack || []),
      projectTemplateId: templateId,
      templateVersion: Number(payload?.templateVersion ?? ex.templateVersion ?? template?.version ?? 1),
      projectTemplateName: template?.name || ex.projectTemplateName || '',
      totalDuration,
      totalMarks,
      stage1Enabled,
      stage2Enabled,
      stage1Marks,
      stage2Marks,
      aiAssistancePolicy: aiPolicy,
      availability: { availableFrom, availableUntil },
      attemptLimit,
      allowReset: (payload?.allowReset ?? payload?.workspaceResetAllowed ?? ex.allowReset ?? false) === true,
      evaluationConfiguration: {
        criteria: Array.isArray(evalInput.criteria) ? evalInput.criteria : (exEval.criteria || []),
        weights,
        maxMarks: totalMarks,
        passingPercentage,
        aiFeedbackEnabled: (evalInput.aiFeedbackEnabled ?? exEval.aiFeedbackEnabled ?? true) !== false,
      },
      testConfiguration: { ...(ex.testConfiguration || {}), ...safeJson(payload?.testConfiguration ?? payload?.testConfig, {}) },
      status: payload?.status ? String(payload.status) : (ex.status || 'DRAFT'),
      createdBy: ex.createdBy || userId,
      updatedBy: userId,
    },
    stage1: { ...s1Data, enabled: stage1Enabled },
    stage2: s2Data,
  };
}

export async function createAssessment(payload: any, userId: string): Promise<any> {
  const template = await AICodingProjectTemplate.findById(String(payload?.projectTemplateId ?? payload?.templateId ?? '')).lean();
  if (!template) throw createHttpError(400, 'projectTemplateId references a missing template');
  const { assessment, stage1, stage2 } = normalizeAssessmentPayload(payload, userId, undefined, template);
  const doc = await AICodingAssessment.create({ ...assessment, version: 1 });
  const assessmentId = String(doc._id);
  await upsertStage(assessmentId, 'repair', stage1, 1, assessment.stage1Marks, userId);
  await upsertStage(assessmentId, 'feature', stage2, 2, assessment.stage2Marks, userId);
  return getAssessmentAdmin(assessmentId);
}

export async function listAssessmentsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.difficulty) q.difficulty = params.difficulty;
  if (params?.search) q.title = { $regex: String(params.search), $options: 'i' };
  return AICodingAssessment.find(q).sort({ updatedAt: -1 }).lean();
}

export async function getAssessmentAdmin(id: string): Promise<any> {
  const assessment = await AICodingAssessment.findById(id).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const stages = await AICodingStage.find({ assessmentId: String(id) }).sort({ order: 1 }).lean();
  return { ...assessment, stages };
}

export async function updateAssessment(id: string, payload: any, userId: string): Promise<any> {
  const existing = await AICodingAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const exObj: any = existing.toObject();
  exObj.__stage1 = await AICodingStage.findOne({ assessmentId: id, stageType: 'repair' }).lean();
  exObj.__stage2 = await AICodingStage.findOne({ assessmentId: id, stageType: 'feature' }).lean();
  const templateId = String(payload?.projectTemplateId ?? payload?.templateId ?? existing.projectTemplateId);
  const template = await AICodingProjectTemplate.findById(templateId).lean();
  if (!template) throw createHttpError(400, 'projectTemplateId references a missing template');
  const { assessment, stage1, stage2 } = normalizeAssessmentPayload(payload, userId, exObj, template);
  Object.assign(existing, assessment, { version: (existing.version || 1) + 1 });
  await existing.save();
  await upsertStage(id, 'repair', stage1, 1, assessment.stage1Marks, userId);
  await upsertStage(id, 'feature', stage2, 2, assessment.stage2Marks, userId);
  return getAssessmentAdmin(id);
}

export async function deleteAssessment(id: string): Promise<any> {
  const res = await AICodingAssessment.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Assessment not found');
  await AICodingStage.deleteMany({ assessmentId: id });
  return { deleted: true };
}

export async function duplicateAssessment(id: string, userId: string): Promise<any> {
  const existing: any = await getAssessmentAdmin(id);
  const stages = existing.stages || [];
  const copy: any = { ...existing };
  delete copy._id;
  delete copy.__v;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.stages;
  copy.title = `${existing.title} (Copy)`;
  copy.status = 'DRAFT';
  copy.version = 1;
  copy.createdBy = userId;
  copy.updatedBy = userId;
  const doc = await AICodingAssessment.create(copy);
  for (const stage of stages) {
    const s: any = { ...stage };
    delete s._id;
    delete s.__v;
    delete s.createdAt;
    delete s.updatedAt;
    s.assessmentId = String(doc._id);
    s.transitionConfiguration = { ...(s.transitionConfiguration || {}), manualApprovedBy: '', manualApprovedAt: null };
    await AICodingStage.create(s);
  }
  return getAssessmentAdmin(String(doc._id));
}

export async function publishAssessment(id: string, userId: string): Promise<any> {
  const existing = await AICodingAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const template = await AICodingProjectTemplate.findById(existing.projectTemplateId).lean();
  if (!template) throw createHttpError(400, 'Project template is missing');
  const stages = await AICodingStage.find({ assessmentId: id }).lean();
  const stage1 = stages.find((s: any) => s.stageType === 'repair');
  const stage2 = stages.find((s: any) => s.stageType === 'feature');
  if (!stage1 || stage1.defects.length === 0) throw createHttpError(400, 'Stage 1 needs at least one configured defect');
  if (existing.stage2Enabled) {
    if (!stage2) throw createHttpError(400, 'Stage 2 configuration is missing');
    if (!stage2.requirements || stage2.requirements.length === 0) throw createHttpError(400, 'Stage 2 needs at least one requirement');
  }
  for (const stage of [stage1, stage2].filter(Boolean) as any[]) {
    const marks = stage.stageType === 'repair' ? existing.stage1Marks : existing.stage2Marks;
    const criteria = stage.evaluationConfiguration?.criteria || [];
    const total = criteria.reduce((s: number, c: any) => s + Number(c?.maxMarks || 0), 0);
    if (stage.enabled && Math.abs(total - marks) > 0.01) throw createHttpError(400, `${stage.stageType} evaluation criteria total must equal stage marks`);
  }
  existing.status = 'PUBLISHED';
  existing.updatedBy = userId;
  await existing.save();
  return getAssessmentAdmin(id);
}

export async function unpublishAssessment(id: string, userId: string): Promise<any> {
  const existing = await AICodingAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'DRAFT';
  existing.updatedBy = userId;
  await existing.save();
  return getAssessmentAdmin(id);
}

export async function archiveAssessment(id: string, userId: string): Promise<any> {
  const existing = await AICodingAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'ARCHIVED';
  existing.updatedBy = userId;
  await existing.save();
  return getAssessmentAdmin(id);
}

export async function previewAssessmentAdmin(id: string): Promise<any> {
  const assessment = await getAssessmentAdmin(id);
  const template = await AICodingProjectTemplate.findById(assessment.projectTemplateId).lean();
  return { assessment, stages: assessment.stages, template };
}

// ----- Stage management -----

export async function listStagesAdmin(assessmentId: string): Promise<any[]> {
  return AICodingStage.find({ assessmentId }).sort({ order: 1 }).lean();
}

export async function upsertStageAdmin(assessmentId: string, stageType: 'repair' | 'feature', payload: any, userId: string): Promise<any> {
  const assessment = await AICodingAssessment.findById(assessmentId);
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  if (!['repair', 'feature'].includes(stageType)) throw createHttpError(400, 'Invalid stage type');
  const existing = await AICodingStage.findOne({ assessmentId, stageType }).lean();
  const marks = stageType === 'repair' ? assessment.stage1Marks : (assessment.stage2Marks || 0);
  const merged = { ...(existing || {}), ...payload };
  const data = buildStagePayload(stageType, merged, marks, stageType === 'repair' ? 1 : 2, existing || undefined);
  if (stageType === 'feature') data.enabled = payload?.enabled !== undefined ? payload.enabled !== false : (existing ? existing.enabled : assessment.stage2Enabled);
  const doc = await AICodingStage.findOneAndUpdate(
    { assessmentId, stageType },
    { $set: { ...data, assessmentId, createdBy: existing?.createdBy || userId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  if (stageType === 'feature') {
    assessment.stage2Enabled = data.enabled;
    assessment.updatedBy = userId;
    await assessment.save();
  }
  return doc;
}

export async function updateStageById(stageId: string, payload: any, userId: string): Promise<any> {
  const stage = await AICodingStage.findById(stageId);
  if (!stage) throw createHttpError(404, 'Stage not found');
  const assessment = await AICodingAssessment.findById(stage.assessmentId);
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const marks = stage.stageType === 'repair' ? assessment.stage1Marks : (assessment.stage2Marks || 0);
  const data = buildStagePayload(stage.stageType, { ...stage.toObject(), ...payload }, marks, stage.order, stage.toObject());
  if (stage.stageType === 'feature' && payload?.enabled !== undefined) {
    data.enabled = payload.enabled !== false;
    assessment.stage2Enabled = data.enabled;
  }
  Object.assign(stage, data);
  await stage.save();
  assessment.updatedBy = userId;
  await assessment.save();
  return stage.toObject();
}

export async function addStageTestsAdmin(stageId: string, payload: any, userId: string): Promise<any> {
  const stage = await AICodingStage.findById(stageId);
  if (!stage) throw createHttpError(404, 'Stage not found');
  const kind = String(payload?.kind || payload?.type || 'hidden');
  const incoming = toArray(payload?.tests ?? (payload?.path ? [payload] : []));
  if (incoming.length === 0) throw createHttpError(400, 'At least one test is required');
  const cleaned = cleanTestFiles(incoming, kind === 'visible' ? 'Visible test' : kind === 'regression' ? 'Regression test' : 'Hidden test');
  const current: any[] = kind === 'visible' ? stage.visibleTests : kind === 'regression' ? stage.regressionTests : stage.hiddenTests;
  const byPath = new Map<string, any>(current.map((t: any) => [t.path, t]));
  for (const t of cleaned) byPath.set(t.path, t);
  const merged = Array.from(byPath.values());
  if (merged.length > AC_LIMITS.maxHiddenTestsPerStage) throw createHttpError(400, 'Too many test files');
  if (kind === 'visible') stage.visibleTests = merged as any;
  else if (kind === 'regression') stage.regressionTests = merged as any;
  else stage.hiddenTests = merged as any;
  await stage.save();
  return stage.toObject();
}

export async function deleteStageById(stageId: string): Promise<any> {
  const res = await AICodingStage.deleteOne({ _id: stageId });
  if (!res.deletedCount) throw createHttpError(404, 'Stage not found');
  return { deleted: true };
}

// ----- Candidate sanitization -----

/** Remove hidden tests, defect internals, and expected solutions from a stage. */
export function sanitizeStageForCandidate(stage: any): any {
  if (!stage) return null;
  const base: any = {
    stageType: stage.stageType,
    title: stage.title,
    instructions: stage.instructions || '',
    durationMinutes: stage.durationMinutes,
    marks: stage.marks,
    objectives: stage.objectives || [],
  };
  if (stage.stageType === 'feature') {
    base.requirements = (stage.requirements || []).map((r: any) => ({
      requirementId: r.requirementId,
      title: r.title,
      description: r.description || '',
      category: r.category || 'functional',
      mandatory: r.mandatory !== false,
      validationCriteria: r.validationCriteria || '',
    }));
    base.acceptanceCriteria = stage.acceptanceCriteria || [];
  } else {
    // Only explicit candidate-facing clues are visible. The defect list,
    // affected files, hidden tests, and expected solutions stay on the server.
    base.visibleClues = stage.visibleClues || [];
    base.acceptanceCriteria = stage.acceptanceCriteria || [];
  }
  base.criteria = (stage.evaluationConfiguration?.criteria || []).map((c: any) => ({ key: c.key, label: c.label, maxMarks: c.maxMarks }));
  return base;
}

export function sanitizeAssessmentForCandidate(assessment: any, stages: any[] = []): any {
  if (!assessment) return assessment;
  const stageList = stages.length > 0 ? stages : (assessment.stages || []);
  const s1 = stageList.find((s: any) => s.stageType === 'repair');
  const s2 = stageList.find((s: any) => s.stageType === 'feature');
  let categoryScores: any = {};
  if (assessment.aiAssistancePolicy) {
    categoryScores = {
      mode: assessment.aiAssistancePolicy.mode,
      label: AC_AI_POLICY_LABELS[assessment.aiAssistancePolicy.mode] || assessment.aiAssistancePolicy.mode,
      maxRequests: assessment.aiAssistancePolicy.maxRequests,
      recordUsage: assessment.aiAssistancePolicy.recordUsage !== false,
    };
  }
  return {
    _id: assessment._id,
    title: assessment.title,
    description: assessment.description || '',
    problemDescription: assessment.problemDescription || '',
    existingFunctionality: assessment.existingFunctionality || [],
    category: assessment.category || '',
    difficulty: assessment.difficulty,
    technologyStack: assessment.technologyStack || [],
    projectTemplateId: assessment.projectTemplateId,
    totalDuration: assessment.totalDuration,
    totalMarks: assessment.totalMarks,
    stage1Enabled: assessment.stage1Enabled,
    stage2Enabled: assessment.stage2Enabled,
    stage1Marks: assessment.stage1Marks,
    stage2Marks: assessment.stage2Marks,
    stageCount: (assessment.stage1Enabled ? 1 : 0) + (assessment.stage2Enabled ? 1 : 0),
    aiAssistancePolicy: categoryScores,
    availability: assessment.availability || { availableFrom: null, availableUntil: null },
    attemptLimit: assessment.attemptLimit,
    allowReset: assessment.allowReset === true,
    version: assessment.version,
    stages: [s1, s2].filter((s: any) => s && s.enabled !== false).map(sanitizeStageForCandidate),
    evaluationCriteria: [
      ...((s1?.evaluationConfiguration?.criteria || []).map((c: any) => ({ stage: 1, label: c.label, maxMarks: c.maxMarks }))),
      ...(assessment.stage2Enabled ? (s2?.evaluationConfiguration?.criteria || []).map((c: any) => ({ stage: 2, label: c.label, maxMarks: c.maxMarks })) : []),
    ],
  };
}

function durationBucket(totalDuration: number): string[] {
  const buckets: string[] = [];
  if (totalDuration <= 90) buckets.push('short');
  else if (totalDuration <= 180) buckets.push('medium');
  else buckets.push('long');
  return buckets;
}

function availabilityState(assessment: any): { available: boolean; reason: string } {
  const now = new Date();
  if (assessment.status !== 'PUBLISHED') return { available: false, reason: 'Not published' };
  if (assessment.availability?.availableFrom && new Date(assessment.availability.availableFrom) > now) return { available: false, reason: 'Not available yet' };
  if (assessment.availability?.availableUntil && new Date(assessment.availability.availableUntil) < now) return { available: false, reason: 'No longer available' };
  return { available: true, reason: '' };
}

export async function listUserAssessments(userId: string, filters: any = {}): Promise<any[]> {
  const q: any = { status: 'PUBLISHED' };
  if (filters?.difficulty) q.difficulty = filters.difficulty;
  if (filters?.technology) q.technologyStack = filters.technology;
  if (filters?.category) q.category = filters.category;
  if (filters?.search) q.title = { $regex: String(filters.search), $options: 'i' };
  const assessments = await AICodingAssessment.find(q).sort({ updatedAt: -1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const [allStages, attempts] = await Promise.all([
    AICodingStage.find({ assessmentId: { $in: ids } }).sort({ order: 1 }).lean(),
    AICodingAttempt.find({ userId, assessmentId: { $in: ids } }).select('assessmentId status currentStage stageStatuses score percentage startedAt submittedAt endTime').lean(),
  ]);
  const stagesByAssessment = new Map<string, any[]>();
  for (const s of allStages as any[]) {
    const list = stagesByAssessment.get(s.assessmentId) || [];
    list.push(s);
    stagesByAssessment.set(s.assessmentId, list);
  }
  const attemptsByAssessment = new Map<string, any[]>();
  for (const a of attempts as any[]) {
    const list = attemptsByAssessment.get(a.assessmentId) || [];
    list.push(a);
    attemptsByAssessment.set(a.assessmentId, list);
  }
  let cards = assessments.map((assessment: any) => {
    const stages = stagesByAssessment.get(String(assessment._id)) || [];
    const userAttempts = attemptsByAssessment.get(String(assessment._id)) || [];
    const evaluated = userAttempts.filter((a: any) => a.status === 'EVALUATED');
    const active = userAttempts.find((a: any) => a.status === 'IN_PROGRESS');
    const best = evaluated.reduce((max: number | null, a: any) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null);
    const completionStatus = evaluated.length > 0 ? 'COMPLETED' : active ? 'IN_PROGRESS' : 'NOT_STARTED';
    const availability = availabilityState(assessment);
    return {
      _id: String(assessment._id),
      title: assessment.title,
      description: assessment.description,
      category: assessment.category,
      difficulty: assessment.difficulty,
      technologyStack: assessment.technologyStack || [],
      stageCount: (assessment.stage1Enabled ? 1 : 0) + (assessment.stage2Enabled ? 1 : 0),
      stageTypes: stages.filter((s: any) => s.enabled).map((s: any) => s.stageType),
      totalDuration: assessment.totalDuration,
      totalMarks: assessment.totalMarks,
      stage1Marks: assessment.stage1Marks,
      stage2Marks: assessment.stage2Marks,
      attemptLimit: assessment.attemptLimit,
      attemptsUsed: userAttempts.length,
      attemptsRemaining: Math.max(0, (assessment.attemptLimit || 5) - userAttempts.length),
      bestScore: best,
      completionStatus,
      activeAttemptId: active ? String(active._id) : null,
      availability,
      aiAssistancePolicy: {
        mode: assessment.aiAssistancePolicy?.mode || 'none',
        label: AC_AI_POLICY_LABELS[assessment.aiAssistancePolicy?.mode || 'none'] || '',
      },
      durationBucket: durationBucket(assessment.totalDuration),
    };
  });
  if (filters?.status) {
    const status = String(filters.status).toUpperCase();
    if (status === 'AVAILABLE') cards = cards.filter((c) => c.availability.available);
    else cards = cards.filter((c) => c.completionStatus === status);
  }
  if (filters?.duration) {
    const bucket = String(filters.duration);
    const numeric = Number(bucket);
    if (['short', 'medium', 'long'].includes(bucket)) cards = cards.filter((c) => c.durationBucket.includes(bucket));
    else if (Number.isFinite(numeric) && numeric > 0) cards = cards.filter((c) => c.totalDuration <= numeric);
  }
  return cards;
}

export async function getUserAssessment(userId: string, id: string): Promise<any> {
  const assessment = await AICodingAssessment.findById(id).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const avail = availabilityState(assessment);
  if (!avail.available) throw createHttpError(403, avail.reason || 'Assessment is not available');
  const [stages, template, userAttempts] = await Promise.all([
    AICodingStage.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    AICodingProjectTemplate.findById(assessment.projectTemplateId).lean(),
    AICodingAttempt.find({ userId, assessmentId: String(id) }).sort({ createdAt: -1 }).lean(),
  ]);
  const sanitized = sanitizeAssessmentForCandidate(assessment, stages as any[]);
  const evaluated = (userAttempts as any[]).filter((a) => a.status === 'EVALUATED');
  return {
    assessment: {
      ...sanitized,
      projectDescription: assessment.problemDescription || assessment.description,
      submissionRules: [
        'Stage 1 must be submitted and evaluated before Stage 2 unlocks according to the assessment rules.',
        'Stage 2 continues in the same repaired project. Stage 1 changes are preserved.',
        'Project files autosave. Final stage submissions are evaluated on the server.',
        assessment.allowReset ? 'You may reset the workspace to the original project only while a stage is in progress.' : 'Project reset is disabled for this assessment.',
      ],
      tools: {
        allowedCommands: template?.allowedCommands || [],
        buildCommand: template?.buildCommand,
        testCommand: template?.testCommand,
        previewCommand: template?.previewCommand,
        startCommand: template?.startCommand,
        aiAssistance: sanitized.aiAssistancePolicy,
      },
      previousAttempts: evaluated.map((a: any) => ({
        attemptId: String(a._id),
        attemptNumber: a.attemptNumber,
        score: a.score,
        percentage: a.percentage,
        submittedAt: a.submittedAt,
        status: a.status,
      })),
      bestScore: evaluated.reduce((max: number | null, a: any) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null),
      attemptLimit: assessment.attemptLimit,
      attemptsUsed: userAttempts.length,
    },
    template: {
      _id: template?._id,
      name: template?.name,
      description: template?.description,
      technologyStack: template?.technologyStack || [],
      fileCount: template?.files?.length || 0,
      buildCommand: template?.buildCommand,
      testCommand: template?.testCommand,
      previewCommand: template?.previewCommand,
      startCommand: template?.startCommand,
      allowedCommands: template?.allowedCommands || [],
    },
  };
}
