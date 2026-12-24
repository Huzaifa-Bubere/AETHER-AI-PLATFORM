import logger from '../../utils/logger';
import { SecurityAssessment } from '../models/SecurityAssessment';
import { SecurityTask } from '../models/SecurityTask';
import { SecurityTestCase } from '../models/SecurityTestCase';
import { SecurityAttempt } from '../models/SecurityAttempt';
import { SecurityAuditLog } from '../models/SecurityAuditLog';
import {
  SEC_AI_POLICIES,
  SEC_AI_POLICY_LABELS,
  SEC_ASSESSMENT_TYPE_KEYS,
  SEC_CATEGORY_LABELS,
  SEC_CATEGORIES,
  SEC_DEFAULT_CRITERIA,
  SEC_DEFAULT_TEST_CONFIG,
  SEC_DIFFICULTIES,
  SEC_LANGUAGES,
  SEC_LIMITS,
  SEC_RISK_LEVELS,
  SEC_TEST_CATEGORIES,
  SEC_TEST_VISIBILITIES,
  assessmentTypeLabel,
} from '../constants';
import { clamp, createHttpError, normalizeFiles, round2, safeJson, safeList, safeRelativePath, toArray } from './utils';

const SAFE_COMMANDS = ['node', 'npm', 'npx', 'git', 'ls', 'cat', 'pwd'];

export async function audit(action: string, actorId: string, entityType: string, entityId: string, metadata: any = {}): Promise<void> {
  try {
    await SecurityAuditLog.create({ action, actorId, entityType, entityId, metadata });
    logger.info(`[security] ${action} ${entityType} ${entityId} by ${actorId}`);
  } catch {
    // auditing must never break the request
  }
}

function parseDate(value: any, fallback: Date | null): Date | null {
  if (value === undefined) return fallback;
  if (value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw createHttpError(400, 'Invalid availability date');
  return d;
}

/** Convert configured weights into marks that sum exactly to totalMarks. */
export function normalizeCriteria(input: any, totalMarks: number): Array<{ key: string; label: string; weight: number; maxMarks: number }> {
  const list = toArray(input);
  const base = list.length > 0 ? list : SEC_DEFAULT_CRITERIA;
  if (base.length > 20) throw createHttpError(400, 'Too many evaluation criteria');
  const cleaned = base.map((c: any, i: number) => {
    const key = String(c?.key || `criterion-${i + 1}`).trim();
    if (!key) throw createHttpError(400, 'Criterion key is required');
    const weight = Number(c?.weight ?? c?.maxMarks ?? 0);
    if (!Number.isFinite(weight) || weight < 0) throw createHttpError(400, `Invalid weight for criterion ${key}`);
    return { key, label: String(c?.label || key), weight };
  });
  const seen = new Set<string>();
  for (const c of cleaned) {
    if (seen.has(c.key)) throw createHttpError(400, `Duplicate criterion key: ${c.key}`);
    seen.add(c.key);
  }
  const totalWeight = cleaned.reduce((s, c) => s + c.weight, 0);
  if (totalWeight <= 0) throw createHttpError(400, 'Evaluation criteria weights must be positive');
  let assigned = 0;
  return cleaned.map((c, i) => {
    const max = i === cleaned.length - 1 ? round2(totalMarks - assigned) : round2((c.weight / totalWeight) * totalMarks);
    assigned = round2(assigned + max);
    return { ...c, maxMarks: max };
  });
}

function normalizeAiPolicy(payload: any, existing: any, findingsRequiredDefault: boolean): any {
  const mode = String(payload?.aiAssistancePolicy?.mode ?? payload?.aiPolicyMode ?? existing?.aiAssistancePolicy?.mode ?? 'concepts');
  if (!(SEC_AI_POLICIES as readonly string[]).includes(mode)) throw createHttpError(400, `Invalid AI assistance policy: ${mode}`);
  return {
    mode,
    maxRequests: clamp(Number(payload?.aiAssistancePolicy?.maxRequests ?? existing?.aiAssistancePolicy?.maxRequests ?? 20) || 0, 0, SEC_LIMITS.maxAiRequestsPerAttempt),
    recordUsage: (payload?.aiAssistancePolicy?.recordUsage ?? existing?.aiAssistancePolicy?.recordUsage ?? true) !== false,
  };
}

function normalizeAssessmentPayload(payload: any, userId: string, existing?: any): any {
  const ex = existing || {};
  const title = String(payload?.title ?? ex.title ?? '').trim();
  if (!title) throw createHttpError(400, 'title is required');
  const category = String(payload?.category ?? ex.category ?? '');
  if (!(SEC_CATEGORIES as readonly string[]).includes(category)) throw createHttpError(400, `Invalid security category: ${category}`);
  const difficulty = String(payload?.difficulty ?? ex.difficulty ?? 'Medium');
  if (!(SEC_DIFFICULTIES as readonly string[]).includes(difficulty)) throw createHttpError(400, `Invalid difficulty: ${difficulty}`);
  const assessmentType = String(payload?.assessmentType ?? ex.assessmentType ?? 'vulnerable_code_repair');
  if (!SEC_ASSESSMENT_TYPE_KEYS.includes(assessmentType)) throw createHttpError(400, `Invalid assessment type: ${assessmentType}`);
  const languagesInput = payload?.supportedLanguages !== undefined ? safeList(payload.supportedLanguages) : safeList(ex.supportedLanguages, ['JavaScript']);
  const supportedLanguages = (languagesInput.length > 0 ? languagesInput : ['JavaScript']).filter((l) => (SEC_LANGUAGES as readonly string[]).includes(l));
  if (supportedLanguages.length === 0) throw createHttpError(400, 'supportedLanguages must contain a supported language');
  const totalMarks = Number(payload?.totalMarks ?? payload?.maxMarks ?? ex.totalMarks ?? 100);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > SEC_LIMITS.maxMarks) throw createHttpError(400, 'Invalid totalMarks');
  const durationMinutes = clamp(Number(payload?.durationMinutes ?? payload?.duration ?? ex.durationMinutes ?? 45) || 45, 1, SEC_LIMITS.maxDurationMinutes);
  const attemptLimit = clamp(Number(payload?.attemptLimit ?? payload?.maxAttempts ?? ex.attemptLimit ?? 5) || 5, 1, SEC_LIMITS.maxAttempts);
  const availabilityInput = payload?.availability ?? {};
  const availableFrom = parseDate(
    availabilityInput.availableFrom !== undefined ? availabilityInput.availableFrom : payload?.availableFrom,
    ex.availability?.availableFrom || null,
  );
  const availableUntil = parseDate(
    availabilityInput.availableUntil !== undefined ? availabilityInput.availableUntil : payload?.availableUntil,
    ex.availability?.availableUntil || null,
  );
  if (availableFrom && availableUntil && availableFrom > availableUntil) throw createHttpError(400, 'availableFrom must be before availableUntil');
  const evalInput = payload?.evaluationConfiguration ?? {};
  const exEval = ex.evaluationConfiguration || {};
  const criteria = normalizeCriteria(evalInput.criteria ?? exEval.criteria, totalMarks);
  const findingsRequired = (payload?.findingsRequired ?? ex.findingsRequired ?? false) === true;
  const aiAssistancePolicy = normalizeAiPolicy(payload, ex, findingsRequired);
  return {
    title,
    description: String(payload?.description ?? ex.description ?? '').slice(0, 10000),
    scenario: String(payload?.scenario ?? ex.scenario ?? payload?.problemStatement ?? '').slice(0, 10000),
    securityObjective: String(payload?.securityObjective ?? ex.securityObjective ?? '').slice(0, 4000),
    category,
    difficulty,
    assessmentType,
    supportedLanguages,
    durationMinutes,
    totalMarks,
    aiAssistancePolicy,
    availability: { availableFrom, availableUntil },
    attemptLimit,
    findingsRequired,
    evaluationConfiguration: {
      criteria,
      passingPercentage: clamp(Number(evalInput.passingPercentage ?? exEval.passingPercentage ?? 40) || 40, 0, 100),
      aiFeedbackEnabled: (evalInput.aiFeedbackEnabled ?? exEval.aiFeedbackEnabled ?? true) !== false,
    },
    testConfiguration: { ...(ex.testConfiguration || {}), ...safeJson(payload?.testConfiguration, {}) },
    status: ex.status || 'DRAFT',
    createdBy: ex.createdBy || userId,
    updatedBy: userId,
  };
}

export async function createAssessment(payload: any, userId: string): Promise<any> {
  const data = normalizeAssessmentPayload(payload, userId);
  const count = await SecurityAssessment.countDocuments({});
  if (count >= SEC_LIMITS.maxAssessments) throw createHttpError(400, 'Assessment limit reached');
  const doc: any = await SecurityAssessment.create({ ...data, version: 1 });
  await audit('assessment.create', userId, 'assessment', String(doc._id), { title: data.title });
  return getAssessmentAdmin(String(doc._id));
}

export async function listAssessmentsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.difficulty) q.difficulty = params.difficulty;
  if (params?.category) q.category = params.category;
  if (params?.assessmentType) q.assessmentType = params.assessmentType;
  if (params?.search) q.title = { $regex: String(params.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const assessments = await SecurityAssessment.find(q).sort({ updatedAt: -1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const tasks = await SecurityTask.find({ assessmentId: { $in: ids } }).select('assessmentId marks').lean();
  const counts = new Map<string, { count: number; marks: number }>();
  for (const t of tasks as any[]) {
    const entry = counts.get(t.assessmentId) || { count: 0, marks: 0 };
    entry.count += 1;
    entry.marks += Number(t.marks || 0);
    counts.set(t.assessmentId, entry);
  }
  const testCounts = await SecurityTestCase.aggregate([
    { $match: { assessmentId: { $in: ids } } },
    { $group: { _id: '$assessmentId', total: { $sum: 1 } } },
  ]);
  const testCountMap = new Map<string, number>((testCounts as any[]).map((r) => [String(r._id), r.total]));
  return (assessments as any[]).map((a) => ({
    ...a,
    taskCount: counts.get(String(a._id))?.count || 0,
    configuredMarks: counts.get(String(a._id))?.marks || 0,
    testCount: testCountMap.get(String(a._id)) || 0,
  }));
}

export async function getAssessmentAdmin(id: string): Promise<any> {
  const assessment = await SecurityAssessment.findById(id).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const tasks = await SecurityTask.find({ assessmentId: String(id) }).sort({ order: 1 }).lean();
  const tests = await SecurityTestCase.find({ assessmentId: String(id) }).sort({ order: 1 }).lean();
  return { ...assessment, tasks, tests };
}

export async function updateAssessment(id: string, payload: any, userId: string): Promise<any> {
  const existing = await SecurityAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const data = normalizeAssessmentPayload(payload, userId, existing.toObject());
  Object.assign(existing, data, { version: (existing.version || 1) + 1 });
  await existing.save();
  await audit('assessment.update', userId, 'assessment', id, { version: existing.version });
  return getAssessmentAdmin(id);
}

export async function deleteAssessment(id: string, userId = ''): Promise<any> {
  const res = await SecurityAssessment.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Assessment not found');
  await SecurityTask.deleteMany({ assessmentId: id });
  await SecurityTestCase.deleteMany({ assessmentId: id });
  await audit('assessment.delete', userId, 'assessment', id);
  return { deleted: true };
}

export async function duplicateAssessment(id: string, userId: string): Promise<any> {
  const existing: any = await getAssessmentAdmin(id);
  const copy: any = { ...existing };
  for (const key of ['_id', '__v', 'createdAt', 'updatedAt', 'tasks', 'tests']) delete copy[key];
  copy.title = `${existing.title} (Copy)`;
  copy.status = 'DRAFT';
  copy.version = 1;
  copy.createdBy = userId;
  copy.updatedBy = userId;
  const doc: any = await SecurityAssessment.create(copy);
  const newId = String(doc._id);
  const taskMap = new Map<string, string>();
  for (const task of existing.tasks || []) {
    const t: any = { ...task };
    for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete t[key];
    t.assessmentId = newId;
    t.createdBy = userId;
    t.updatedBy = userId;
    const created: any = await SecurityTask.create(t);
    taskMap.set(String(task._id), String(created._id));
  }
  for (const test of existing.tests || []) {
    const tc: any = { ...test };
    for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete tc[key];
    tc.assessmentId = newId;
    tc.taskId = taskMap.get(String(test.taskId)) || test.taskId;
    tc.createdBy = userId;
    tc.updatedBy = userId;
    await SecurityTestCase.create(tc);
  }
  await audit('assessment.duplicate', userId, 'assessment', newId, { sourceId: id });
  return getAssessmentAdmin(newId);
}

export async function publishAssessment(id: string, userId: string): Promise<any> {
  const existing: any = await getAssessmentAdmin(id);
  if (!existing.tasks || existing.tasks.length === 0) throw createHttpError(400, 'Assessment needs at least one task before publishing');
  const taskMarks = existing.tasks.reduce((s: number, t: any) => s + Number(t.marks || 0), 0);
  if (Math.abs(taskMarks - Number(existing.totalMarks)) > 0.01) {
    throw createHttpError(400, `Task marks total (${round2(taskMarks)}) must equal assessment total marks (${existing.totalMarks})`);
  }
  const criteriaTotal = (existing.evaluationConfiguration?.criteria || []).reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0);
  if (Math.abs(criteriaTotal - Number(existing.totalMarks)) > 0.01) {
    throw createHttpError(400, 'Evaluation criteria marks must equal total marks');
  }
  for (const task of existing.tasks) {
    if (!task.initialFiles || task.initialFiles.length === 0) throw createHttpError(400, `Task "${task.title}" needs initial project files`);
    const tests = (existing.tests || []).filter((t: any) => String(t.taskId) === String(task._id));
    const hiddenSecurity = tests.filter((t: any) => t.visibility === 'hidden' && t.testCategory === 'security');
    const hasFramework = task.findingsRequired && (
      (task.vulnerability?.keywords?.rootCause || []).length > 0
      || (task.vulnerability?.keywords?.remediation || []).length > 0
      || Boolean(task.vulnerability?.expectedRemediation)
    );
    if (hiddenSecurity.length === 0 && !hasFramework) {
      throw createHttpError(400, `Task "${task.title}" needs hidden security tests or configured vulnerability keywords for findings evaluation`);
    }
    const cfg = task.testConfiguration || {};
    for (const command of [cfg.buildCommand, cfg.testCommand, cfg.securityCheckCommand, cfg.regressionCommand, cfg.hiddenSecurityCommand]) {
      if (command === undefined || command === null) continue;
      const first = String(command).trim().split(/\s+/)[0];
      if (!SAFE_COMMANDS.includes(first)) throw createHttpError(400, `Task "${task.title}" uses an unsupported command: ${first}`);
    }
  }
  const doc = await SecurityAssessment.findById(id);
  if (!doc) throw createHttpError(404, 'Assessment not found');
  doc.status = 'PUBLISHED';
  doc.updatedBy = userId;
  await doc.save();
  await audit('assessment.publish', userId, 'assessment', id, { version: doc.version });
  return getAssessmentAdmin(id);
}

export async function unpublishAssessment(id: string, userId: string): Promise<any> {
  const doc = await SecurityAssessment.findById(id);
  if (!doc) throw createHttpError(404, 'Assessment not found');
  doc.status = 'DRAFT';
  doc.updatedBy = userId;
  await doc.save();
  await audit('assessment.unpublish', userId, 'assessment', id);
  return getAssessmentAdmin(id);
}

export async function archiveAssessment(id: string, userId: string): Promise<any> {
  const doc = await SecurityAssessment.findById(id);
  if (!doc) throw createHttpError(404, 'Assessment not found');
  doc.status = 'ARCHIVED';
  doc.updatedBy = userId;
  await doc.save();
  await audit('assessment.archive', userId, 'assessment', id);
  return getAssessmentAdmin(id);
}

export async function previewAssessmentAdmin(id: string): Promise<any> {
  const assessment = await getAssessmentAdmin(id);
  return { assessment, tasks: assessment.tasks, tests: assessment.tests };
}

async function bumpAssessmentVersion(assessmentId: string, userId: string): Promise<void> {
  await SecurityAssessment.updateOne({ _id: assessmentId }, { $inc: { version: 1 }, $set: { updatedBy: userId } }).catch(() => undefined);
}

// ----- Tasks -----

export function normalizeTaskTestConfiguration(input: any, base: any = {}): any {
  const src = input && typeof input === 'object' ? input : {};
  const ex = base || {};
  const pick = (key: string, fallback: string) => {
    const raw = src[key] !== undefined ? src[key] : (ex[key] !== undefined ? ex[key] : fallback);
    return String(raw ?? '').trim();
  };
  const allowedInput = src.allowedCommands !== undefined ? safeList(src.allowedCommands) : safeList(ex.allowedCommands, SEC_DEFAULT_TEST_CONFIG.allowedCommands);
  const allowedCommands = allowedInput.map((c) => c.toLowerCase()).filter((c) => SAFE_COMMANDS.includes(c));
  const out: any = {
    buildCommand: pick('buildCommand', SEC_DEFAULT_TEST_CONFIG.buildCommand),
    testCommand: pick('testCommand', SEC_DEFAULT_TEST_CONFIG.testCommand),
    securityCheckCommand: pick('securityCheckCommand', SEC_DEFAULT_TEST_CONFIG.securityCheckCommand),
    regressionCommand: pick('regressionCommand', SEC_DEFAULT_TEST_CONFIG.regressionCommand),
    hiddenSecurityCommand: pick('hiddenSecurityCommand', SEC_DEFAULT_TEST_CONFIG.hiddenSecurityCommand),
    allowedCommands: allowedCommands.length > 0 ? allowedCommands : ['node'],
  };
  for (const key of ['buildCommand', 'testCommand', 'securityCheckCommand', 'regressionCommand', 'hiddenSecurityCommand']) {
    if (out[key]) {
      const first = out[key].split(/\s+/)[0];
      if (!SAFE_COMMANDS.includes(first)) throw createHttpError(400, `Unsupported command for ${key}: ${first}`);
    }
  }
  return out;
}

export function normalizeTaskPayload(payload: any, assessment: any, existing?: any, orderDefault = 1): any {
  const ex = existing || {};
  const pick = (key: string, fallback: any) => (payload?.[key] !== undefined ? payload[key] : (ex[key] !== undefined ? ex[key] : fallback));
  const title = String(pick('title', '')).trim();
  if (!title) throw createHttpError(400, 'Task title is required');
  const vulnerabilityCategory = String(pick('vulnerabilityCategory', assessment.category || 'sql-injection'));
  if (!(SEC_CATEGORIES as readonly string[]).includes(vulnerabilityCategory)) throw createHttpError(400, `Invalid vulnerability category: ${vulnerabilityCategory}`);
  const difficulty = String(pick('difficulty', assessment.difficulty || 'Medium'));
  if (!(SEC_DIFFICULTIES as readonly string[]).includes(difficulty)) throw createHttpError(400, `Invalid difficulty: ${difficulty}`);
  const programmingLanguage = String(pick('programmingLanguage', (assessment.supportedLanguages || ['JavaScript'])[0]));
  const marks = Number(pick('marks', 0));
  if (!Number.isFinite(marks) || marks <= 0 || marks > SEC_LIMITS.maxMarks) throw createHttpError(400, 'Task marks must be a positive number');
  const vulnInput = payload?.vulnerability !== undefined ? payload.vulnerability : (ex.vulnerability || {});
  const vulnKeywords = vulnInput?.keywords || ex.vulnerability?.keywords || {};
  const riskLevel = String(vulnInput?.riskLevel ?? ex.vulnerability?.riskLevel ?? 'High');
  if (!(SEC_RISK_LEVELS as readonly string[]).includes(riskLevel)) throw createHttpError(400, `Invalid risk level: ${riskLevel}`);
  const initialFiles = payload?.initialFiles !== undefined
    ? normalizeFiles(payload.initialFiles, 'Initial file')
    : normalizeFiles(ex.initialFiles || [], 'Initial file');
  const testConfiguration = normalizeTaskTestConfiguration(payload?.testConfiguration, {
    ...(assessment.testConfiguration || {}),
    ...(ex.testConfiguration || {}),
  });
  return {
    title,
    order: clamp(Number(pick('order', orderDefault)) || orderDefault, 1, SEC_LIMITS.maxTasksPerAssessment),
    description: String(pick('description', '')).slice(0, 10000),
    vulnerabilityCategory,
    vulnerabilityType: String(pick('vulnerabilityType', vulnInput?.type || '')),
    difficulty,
    programmingLanguage,
    instructions: String(pick('instructions', '')).slice(0, 10000),
    expectedBehavior: String(pick('expectedBehavior', '')).slice(0, 4000),
    hints: safeList(pick('hints', [])),
    marks,
    timeAllocationMinutes: clamp(Number(pick('timeAllocationMinutes', 45)) || 45, 1, SEC_LIMITS.maxDurationMinutes),
    findingsRequired: (pick('findingsRequired', assessment.findingsRequired === true)) === true,
    projectTemplateReference: String(pick('projectTemplateReference', '')),
    initialFiles,
    testConfiguration,
    vulnerability: {
      type: String(vulnInput?.type ?? ex.vulnerability?.type ?? ''),
      rootCause: String(vulnInput?.rootCause ?? ex.vulnerability?.rootCause ?? ''),
      affectedFiles: safeList(vulnInput?.affectedFiles ?? ex.vulnerability?.affectedFiles ?? []),
      expectedRemediation: String(vulnInput?.expectedRemediation ?? ex.vulnerability?.expectedRemediation ?? ''),
      riskLevel,
      educationalExplanation: String(vulnInput?.educationalExplanation ?? ex.vulnerability?.educationalExplanation ?? ''),
      keywords: {
        rootCause: safeList(vulnKeywords?.rootCause ?? ex.vulnerability?.keywords?.rootCause ?? []),
        impact: safeList(vulnKeywords?.impact ?? ex.vulnerability?.keywords?.impact ?? []),
        remediation: safeList(vulnKeywords?.remediation ?? ex.vulnerability?.keywords?.remediation ?? []),
      },
    },
  };
}

export async function listTasksAdmin(assessmentId: string): Promise<any[]> {
  const assessment = await SecurityAssessment.findById(assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const tasks = await SecurityTask.find({ assessmentId }).sort({ order: 1 }).lean();
  const tests = await SecurityTestCase.find({ assessmentId }).sort({ order: 1 }).lean();
  return (tasks as any[]).map((t) => ({ ...t, tests: (tests as any[]).filter((x) => String(x.taskId) === String(t._id)) }));
}

export async function createTaskAdmin(assessmentId: string, payload: any, userId: string): Promise<any> {
  const assessment = await SecurityAssessment.findById(assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const count = await SecurityTask.countDocuments({ assessmentId });
  if (count >= SEC_LIMITS.maxTasksPerAssessment) throw createHttpError(400, 'Task limit reached');
  const orderDefault = count + 1;
  let marks = payload?.marks;
  if (marks === undefined || marks === null || Number(marks) <= 0) {
    const existing = await SecurityTask.find({ assessmentId }).select('marks').lean();
    const used = existing.reduce((s: number, t: any) => s + Number(t.marks || 0), 0);
    const remaining = Number(assessment.totalMarks) - used;
    payload = { ...payload, marks: remaining > 0 ? remaining : 10 };
  }
  const data = normalizeTaskPayload(payload, assessment, undefined, orderDefault);
  const doc: any = await SecurityTask.create({ ...data, assessmentId, version: 1, createdBy: userId, updatedBy: userId });
  await audit('task.create', userId, 'task', String(doc._id), { assessmentId });
  await bumpAssessmentVersion(assessmentId, userId);
  return doc.toObject();
}

export async function updateTaskAdmin(taskId: string, payload: any, userId: string): Promise<any> {
  const task = await SecurityTask.findById(taskId);
  if (!task) throw createHttpError(404, 'Task not found');
  const assessment = await SecurityAssessment.findById(task.assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const merged = normalizeTaskPayload({ ...task.toObject(), ...payload }, assessment, task.toObject(), task.order);
  Object.assign(task, merged, { version: (task.version || 1) + 1, updatedBy: userId });
  await task.save();
  await audit('task.update', userId, 'task', taskId, { assessmentId: task.assessmentId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return task.toObject();
}

export async function deleteTaskAdmin(taskId: string, userId: string): Promise<any> {
  const task = await SecurityTask.findById(taskId);
  if (!task) throw createHttpError(404, 'Task not found');
  await SecurityTask.deleteOne({ _id: taskId });
  await SecurityTestCase.deleteMany({ taskId });
  await audit('task.delete', userId, 'task', taskId, { assessmentId: task.assessmentId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return { deleted: true };
}

// ----- Test cases -----

export function normalizeTestCasePayload(payload: any, task: any, existing?: any, orderDefault = 0): any {
  const ex = existing || {};
  const pick = (key: string, fallback: any) => (payload?.[key] !== undefined ? payload[key] : (ex[key] !== undefined ? ex[key] : fallback));
  const testName = String(pick('testName', '')).trim();
  if (!/^[a-zA-Z0-9_-]{2,80}$/.test(testName)) throw createHttpError(400, 'testName must use 2-80 letters, numbers, dashes or underscores');
  const testCategory = String(pick('testCategory', 'security'));
  if (!(SEC_TEST_CATEGORIES as readonly string[]).includes(testCategory)) throw createHttpError(400, `Invalid test category: ${testCategory}`);
  const visibility = String(pick('visibility', 'hidden'));
  if (!(SEC_TEST_VISIBILITIES as readonly string[]).includes(visibility)) throw createHttpError(400, `Invalid visibility: ${visibility}`);
  const cfg = payload?.testConfiguration !== undefined ? payload.testConfiguration : (ex.testConfiguration || {});
  let filePath: string;
  try {
    filePath = safeRelativePath(cfg?.path || pick('path', ''));
  } catch (err: any) {
    throw createHttpError(400, `Test path: ${err?.message || 'invalid path'}`);
  }
  if (!filePath) throw createHttpError(400, 'testConfiguration.path is required');
  const content = String(cfg?.content ?? pick('content', ''));
  if (Buffer.byteLength(content, 'utf8') > SEC_LIMITS.maxFileBytes) throw createHttpError(413, 'Test content is too large');
  const marks = Number(pick('marks', 0));
  if (!Number.isFinite(marks) || marks < 0) throw createHttpError(400, 'Invalid test marks');
  return {
    testName,
    testCategory,
    visibility,
    testConfiguration: { path: filePath, content },
    expectedResult: String(pick('expectedResult', '')).slice(0, 2000),
    marks,
    order: clamp(Number(pick('order', orderDefault)) || 0, 0, 1000),
  };
}

export async function listTestsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params.taskId) q.taskId = String(params.taskId);
  if (params.assessmentId) q.assessmentId = String(params.assessmentId);
  if (params.visibility) q.visibility = params.visibility;
  if (params.testCategory) q.testCategory = params.testCategory;
  return SecurityTestCase.find(q).sort({ order: 1, createdAt: 1 }).lean();
}

export async function createTestCaseAdmin(taskId: string, payload: any, userId: string): Promise<any> {
  const task = await SecurityTask.findById(taskId).lean();
  if (!task) throw createHttpError(404, 'Task not found');
  const existingCount = await SecurityTestCase.countDocuments({ taskId });
  if (existingCount >= SEC_LIMITS.maxTestsPerTask) throw createHttpError(400, 'Test case limit reached for this task');
  const data = normalizeTestCasePayload(payload, task, undefined, existingCount + 1);
  const duplicate = await SecurityTestCase.findOne({ taskId, testName: data.testName, visibility: data.visibility }).lean();
  if (duplicate) throw createHttpError(409, `Test name already exists for this task: ${data.testName}`);
  const doc: any = await SecurityTestCase.create({ ...data, assessmentId: task.assessmentId, taskId, version: 1, createdBy: userId, updatedBy: userId });
  await audit('test.create', userId, 'test', String(doc._id), { assessmentId: task.assessmentId, taskId, visibility: data.visibility });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return doc.toObject();
}

export async function updateTestCaseAdmin(testId: string, payload: any, userId: string): Promise<any> {
  const test = await SecurityTestCase.findById(testId);
  if (!test) throw createHttpError(404, 'Test case not found');
  const task = await SecurityTask.findById(test.taskId).lean();
  if (!task) throw createHttpError(404, 'Task not found');
  const merged = normalizeTestCasePayload({ ...test.toObject(), ...payload }, task, test.toObject(), test.order);
  Object.assign(test, merged, { version: (test.version || 1) + 1, updatedBy: userId });
  await test.save();
  await audit('test.update', userId, 'test', testId, { assessmentId: task.assessmentId, taskId: test.taskId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return test.toObject();
}

export async function deleteTestCaseAdmin(testId: string, userId: string): Promise<any> {
  const test = await SecurityTestCase.findById(testId);
  if (!test) throw createHttpError(404, 'Test case not found');
  await SecurityTestCase.deleteOne({ _id: testId });
  await audit('test.delete', userId, 'test', testId, { assessmentId: test.assessmentId, taskId: test.taskId });
  await bumpAssessmentVersion(test.assessmentId, userId);
  return { deleted: true };
}

export async function listAuditLog(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params.entityType) q.entityType = params.entityType;
  if (params.entityId) q.entityId = String(params.entityId);
  if (params.action) q.action = params.action;
  return SecurityAuditLog.find(q).sort({ createdAt: -1 }).limit(Math.min(200, Number(params.limit) || 50)).lean();
}

// ----- Candidate sanitization -----

/** Task view for a candidate before submission. Hidden tests, expected remediation and keyword lists stay on the server. */
export function sanitizeTaskForCandidate(task: any, tests: any[] = []): any {
  const taskTests = tests.filter((t) => String(t.taskId) === String(task._id));
  const cfg = task.testConfiguration || {};
  return {
    taskId: String(task._id),
    order: task.order,
    title: task.title,
    description: task.description || '',
    vulnerabilityCategory: task.vulnerabilityCategory,
    vulnerabilityType: task.vulnerabilityType || task.vulnerability?.type || '',
    riskLevel: task.vulnerability?.riskLevel || '',
    difficulty: task.difficulty,
    programmingLanguage: task.programmingLanguage,
    instructions: task.instructions || '',
    expectedBehavior: task.expectedBehavior || '',
    hints: task.hints || [],
    marks: task.marks,
    timeAllocationMinutes: task.timeAllocationMinutes,
    findingsRequired: task.findingsRequired === true,
    vulnerability: {
      category: task.vulnerabilityCategory,
      type: task.vulnerabilityType || task.vulnerability?.type || '',
      riskLevel: task.vulnerability?.riskLevel || '',
    },
    visibleTests: taskTests.filter((t) => t.visibility === 'visible').map((t) => ({
      testName: t.testName,
      testCategory: t.testCategory,
      path: t.testConfiguration?.path || '',
      expectedResult: t.expectedResult || '',
    })),
    hiddenTestCount: taskTests.filter((t) => t.visibility === 'hidden').length,
    commands: {
      buildCommand: cfg.buildCommand || '',
      testCommand: cfg.testCommand || '',
      securityCheckCommand: cfg.securityCheckCommand || '',
      regressionCommand: cfg.regressionCommand || '',
    },
    allowedTools: cfg.allowedCommands || ['node'],
    submissionRequirements: [
      'Your files are autosaved. Final submissions are evaluated on the server in an isolated workspace.',
      task.findingsRequired ? 'Record your security findings (category, affected file/location, root cause, impact, remediation) before submitting.' : 'Recording security findings is optional for this task, but recommended.',
      'Hidden security tests are never shown before submission. Run the visible security checks to verify your fix.',
      'Do not attack or scan external systems. Security checks run only against the local assessment project.',
    ],
  };
}

export function sanitizeAssessmentForCandidate(assessment: any, tasks: any[] = [], tests: any[] = []): any {
  const label = SEC_AI_POLICY_LABELS[assessment.aiAssistancePolicy?.mode || 'none'] || 'No AI assistance';
  return {
    _id: String(assessment._id),
    title: assessment.title,
    description: assessment.description || '',
    scenario: assessment.scenario || '',
    securityObjective: assessment.securityObjective || '',
    category: assessment.category,
    categoryLabel: SEC_CATEGORY_LABELS[assessment.category] || assessment.category || '',
    difficulty: assessment.difficulty,
    assessmentType: assessment.assessmentType,
    assessmentTypeLabel: assessmentTypeLabel(assessment.assessmentType),
    supportedLanguages: assessment.supportedLanguages || [],
    durationMinutes: assessment.durationMinutes,
    totalMarks: assessment.totalMarks,
    findingsRequired: assessment.findingsRequired === true,
    attemptLimit: assessment.attemptLimit,
    version: assessment.version,
    aiAssistancePolicy: {
      mode: assessment.aiAssistancePolicy?.mode || 'none',
      label,
      maxRequests: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    availability: assessment.availability || { availableFrom: null, availableUntil: null },
    evaluationCriteria: (assessment.evaluationConfiguration?.criteria || []).map((c: any) => ({
      key: c.key,
      label: c.label,
      weight: c.weight,
      maxMarks: c.maxMarks,
    })),
    passingPercentage: assessment.evaluationConfiguration?.passingPercentage ?? 40,
    tasks: tasks.map((t) => sanitizeTaskForCandidate(t, tests)),
  };
}

export function durationBucket(totalDuration: number): string[] {
  if (totalDuration <= 30) return ['short'];
  if (totalDuration <= 90) return ['medium'];
  return ['long'];
}

export function availabilityState(assessment: any): { available: boolean; reason: string } {
  const now = new Date();
  if (assessment.status !== 'PUBLISHED') return { available: false, reason: 'Not published' };
  if (assessment.availability?.availableFrom && new Date(assessment.availability.availableFrom) > now) return { available: false, reason: 'Not available yet' };
  if (assessment.availability?.availableUntil && new Date(assessment.availability.availableUntil) < now) return { available: false, reason: 'No longer available' };
  return { available: true, reason: '' };
}

export async function listUserAssessments(userId: string, filters: any = {}): Promise<any[]> {
  const q: any = { status: 'PUBLISHED' };
  if (filters?.difficulty) q.difficulty = filters.difficulty;
  if (filters?.category) q.category = filters.category;
  if (filters?.assessmentType) q.assessmentType = filters.assessmentType;
  if (filters?.language) q.supportedLanguages = filters.language;
  if (filters?.search) q.title = { $regex: String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const assessments = await SecurityAssessment.find(q).sort({ updatedAt: -1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const [tasks, tests, attempts] = await Promise.all([
    SecurityTask.find({ assessmentId: { $in: ids } }).select('assessmentId order title').sort({ order: 1 }).lean(),
    SecurityTestCase.find({ assessmentId: { $in: ids } }).select('assessmentId taskId visibility').lean(),
    SecurityAttempt.find({ userId, assessmentId: { $in: ids } }).select('assessmentId status score percentage startedAt submittedAt endTime').lean(),
  ]);
  const tasksByAssessment = new Map<string, any[]>();
  for (const t of tasks as any[]) {
    const list = tasksByAssessment.get(t.assessmentId) || [];
    list.push(t);
    tasksByAssessment.set(t.assessmentId, list);
  }
  const testsByAssessment = new Map<string, number>();
  for (const t of tests as any[]) testsByAssessment.set(t.assessmentId, (testsByAssessment.get(t.assessmentId) || 0) + 1);
  const attemptsByAssessment = new Map<string, any[]>();
  for (const a of attempts as any[]) {
    const list = attemptsByAssessment.get(a.assessmentId) || [];
    list.push(a);
    attemptsByAssessment.set(a.assessmentId, list);
  }
  let cards = assessments.map((assessment: any) => {
    const id = String(assessment._id);
    const assessmentTasks = tasksByAssessment.get(id) || [];
    const userAttempts = attemptsByAssessment.get(id) || [];
    const evaluated = userAttempts.filter((a: any) => a.status === 'EVALUATED');
    const active = userAttempts.find((a: any) => a.status === 'IN_PROGRESS');
    const best = evaluated.reduce((max: number | null, a: any) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null);
    const completionStatus = evaluated.length > 0 ? 'COMPLETED' : active ? 'IN_PROGRESS' : 'NOT_STARTED';
    return {
      _id: id,
      title: assessment.title,
      description: assessment.description,
      category: assessment.category,
      categoryLabel: SEC_CATEGORY_LABELS[assessment.category] || assessment.category || '',
      difficulty: assessment.difficulty,
      assessmentType: assessment.assessmentType,
      assessmentTypeLabel: assessmentTypeLabel(assessment.assessmentType),
      supportedLanguages: assessment.supportedLanguages || [],
      taskCount: assessmentTasks.length,
      testCount: testsByAssessment.get(id) || 0,
      durationMinutes: assessment.durationMinutes,
      totalMarks: assessment.totalMarks,
      attemptLimit: assessment.attemptLimit,
      attemptsUsed: userAttempts.length,
      attemptsRemaining: Math.max(0, (assessment.attemptLimit || 5) - userAttempts.length),
      bestScore: best,
      completionStatus,
      activeAttemptId: active ? String(active._id) : null,
      availability: availabilityState(assessment),
      findingsRequired: assessment.findingsRequired === true,
      aiAssistancePolicy: {
        mode: assessment.aiAssistancePolicy?.mode || 'none',
        label: SEC_AI_POLICY_LABELS[assessment.aiAssistancePolicy?.mode || 'none'] || '',
      },
      durationBucket: durationBucket(assessment.durationMinutes),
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
    else if (Number.isFinite(numeric) && numeric > 0) cards = cards.filter((c) => c.durationMinutes <= numeric);
  }
  return cards;
}

export async function getUserAssessment(userId: string, id: string): Promise<any> {
  const assessment: any = await SecurityAssessment.findById(id).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const avail = availabilityState(assessment);
  if (!avail.available) throw createHttpError(403, avail.reason || 'Assessment is not available');
  const [tasks, tests, userAttempts] = await Promise.all([
    SecurityTask.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    SecurityTestCase.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    SecurityAttempt.find({ userId, assessmentId: String(id) }).sort({ createdAt: -1 }).lean(),
  ]);
  const sanitized = sanitizeAssessmentForCandidate(assessment, tasks as any[], tests as any[]);
  const evaluated = (userAttempts as any[]).filter((a) => a.status === 'EVALUATED');
  return {
    assessment: {
      ...sanitized,
      submissionRules: [
        'Each task is evaluated on the server in an isolated workspace when you submit it.',
        'Hidden security tests are injected only during server-side evaluation and never stored in your workspace.',
        'Autosave keeps your files and findings. Refresh or reconnect safely before the timer ends.',
        assessment.findingsRequired ? 'Security findings are required for this assessment.' : 'Security findings are optional but recommended.',
        'Only attack the provided local assessment project. External systems must not be targeted.',
      ],
      previousAttempts: evaluated.map((a: any) => ({
        attemptId: String(a._id),
        attemptNumber: a.attemptNumber,
        score: a.score,
        percentage: a.percentage,
        submittedAt: a.submittedAt,
        status: a.status,
      })),
      bestScore: evaluated.reduce((max: number | null, a: any) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null),
      attemptsUsed: userAttempts.length,
    },
    taskCount: (tasks as any[]).length,
  };
}
