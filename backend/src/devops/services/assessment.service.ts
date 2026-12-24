import { DevOpsAssessment } from '../models/DevOpsAssessment';
import { DevOpsTask } from '../models/DevOpsTask';
import { DevOpsTestCase } from '../models/DevOpsTestCase';
import { DevOpsAttempt } from '../models/DevOpsAttempt';
import { DevOpsEnvironmentTemplate } from '../models/DevOpsEnvironmentTemplate';
import {
  DO_AI_POLICIES,
  DO_AI_POLICY_LABELS,
  DO_CATEGORIES,
  DO_CATEGORY_LABELS,
  DO_DEFAULT_CRITERIA,
  DO_DIFFICULTIES,
  DO_ENVIRONMENT_TYPES,
  DO_LIMITS,
  DO_TASK_TYPES,
  DO_TECHNOLOGIES,
  DO_TEST_CATEGORIES,
  DO_TEST_VISIBILITIES,
  doCategoryLabel,
} from '../constants';
import { audit } from './audit.service';
import { clamp, createHttpError, normalizeFiles, round2, safeJson, safeList, safeRelativePath, toArray } from './utils';

const EVAL_COMMANDS = ['node', 'bash', 'sh', 'python', 'python3', 'git'];

function parseDate(value: any, fallback: Date | null): Date | null {
  if (value === undefined) return fallback;
  if (value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw createHttpError(400, 'Invalid availability date');
  return d;
}

export function normalizeCriteria(input: any, totalMarks: number): Array<{ key: string; label: string; weight: number; maxMarks: number }> {
  const list = toArray(input);
  const base = list.length > 0 ? list : DO_DEFAULT_CRITERIA;
  if (base.length > 20) throw createHttpError(400, 'Too many evaluation criteria');
  const cleaned = base.map((c: any, i: number) => {
    const key = String(c?.key || `criterion-${i + 1}`).trim();
    const weight = Number(c?.weight ?? c?.maxMarks ?? 0);
    if (!key) throw createHttpError(400, 'Criterion key is required');
    if (!Number.isFinite(weight) || weight < 0) throw createHttpError(400, `Invalid weight for criterion ${key}`);
    return { key, label: String(c?.label || key), weight };
  });
  const totalWeight = cleaned.reduce((s, c) => s + c.weight, 0);
  if (totalWeight <= 0) throw createHttpError(400, 'Evaluation criteria weights must be positive');
  let assigned = 0;
  return cleaned.map((c, i) => {
    const max = i === cleaned.length - 1 ? round2(totalMarks - assigned) : round2((c.weight / totalWeight) * totalMarks);
    assigned = round2(assigned + max);
    return { ...c, maxMarks: max };
  });
}

function normalizeAssessmentPayload(payload: any, userId: string, existing?: any): any {
  const ex = existing || {};
  const title = String(payload?.title ?? ex.title ?? '').trim();
  if (!title) throw createHttpError(400, 'title is required');
  const category = String(payload?.category ?? ex.category ?? '');
  if (!(DO_CATEGORIES as readonly string[]).includes(category)) throw createHttpError(400, `Invalid DevOps category: ${category}`);
  const difficulty = String(payload?.difficulty ?? ex.difficulty ?? 'Medium');
  if (!(DO_DIFFICULTIES as readonly string[]).includes(difficulty)) throw createHttpError(400, `Invalid difficulty: ${difficulty}`);
  const totalMarks = Number(payload?.totalMarks ?? payload?.maxMarks ?? ex.totalMarks ?? 100);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > DO_LIMITS.maxMarks) throw createHttpError(400, 'Invalid totalMarks');
  const durationMinutes = clamp(Number(payload?.durationMinutes ?? payload?.duration ?? ex.durationMinutes ?? 45) || 45, 1, DO_LIMITS.maxDurationMinutes);
  const attemptLimit = clamp(Number(payload?.attemptLimit ?? payload?.maxAttempts ?? ex.attemptLimit ?? 5) || 5, 1, DO_LIMITS.maxAttempts);
  const environmentTemplateId = String(payload?.environmentTemplateId ?? ex.environmentTemplateId ?? '').trim();
  const aiMode = String(payload?.aiAssistancePolicy?.mode ?? payload?.aiPolicyMode ?? ex.aiAssistancePolicy?.mode ?? 'concepts');
  if (!(DO_AI_POLICIES as readonly string[]).includes(aiMode)) throw createHttpError(400, `Invalid AI assistance policy: ${aiMode}`);
  const aiInput = payload?.aiAssistancePolicy || {};
  const availabilityInput = payload?.availability ?? {};
  const availableFrom = parseDate(availabilityInput.availableFrom !== undefined ? availabilityInput.availableFrom : payload?.availableFrom, ex.availability?.availableFrom || null);
  const availableUntil = parseDate(availabilityInput.availableUntil !== undefined ? availabilityInput.availableUntil : payload?.availableUntil, ex.availability?.availableUntil || null);
  if (availableFrom && availableUntil && availableFrom > availableUntil) throw createHttpError(400, 'availableFrom must be before availableUntil');
  const evalInput = payload?.evaluationConfiguration ?? {};
  const exEval = ex.evaluationConfiguration || {};
  const technologies = safeList(payload?.technologies ?? ex.technologies, []).filter((t) => (DO_TECHNOLOGIES as readonly string[]).includes(t));
  return {
    title,
    description: String(payload?.description ?? ex.description ?? '').slice(0, 10000),
    scenario: String(payload?.scenario ?? ex.scenario ?? '').slice(0, 10000),
    category,
    difficulty,
    technologies: technologies.length > 0 ? technologies : safeList(payload?.technologies ?? ex.technologies, []).slice(0, 16),
    requiredSkills: safeList(payload?.requiredSkills ?? ex.requiredSkills, []).slice(0, 20),
    durationMinutes,
    totalMarks,
    environmentTemplateId,
    taskConfiguration: safeJson(payload?.taskConfiguration, ex.taskConfiguration || {}),
    aiAssistancePolicy: {
      mode: aiMode,
      maxRequests: clamp(Number(aiInput.maxRequests ?? ex.aiAssistancePolicy?.maxRequests ?? 20) || 0, 0, DO_LIMITS.maxAiRequestsPerAttempt),
      recordUsage: (aiInput.recordUsage ?? ex.aiAssistancePolicy?.recordUsage ?? true) !== false,
    },
    availability: { availableFrom, availableUntil },
    attemptLimit,
    allowReset: (payload?.allowReset ?? ex.allowReset ?? true) !== false,
    evaluationConfiguration: {
      criteria: normalizeCriteria(evalInput.criteria ?? exEval.criteria, totalMarks),
      passingPercentage: clamp(Number(evalInput.passingPercentage ?? exEval.passingPercentage ?? 40) || 40, 0, 100),
      aiFeedbackEnabled: (evalInput.aiFeedbackEnabled ?? exEval.aiFeedbackEnabled ?? true) !== false,
    },
    status: ex.status || 'DRAFT',
    createdBy: ex.createdBy || userId,
    updatedBy: userId,
  };
}

export async function createAssessment(payload: any, userId: string): Promise<any> {
  const data = normalizeAssessmentPayload(payload, userId);
  if (data.environmentTemplateId) {
    const tpl = await DevOpsEnvironmentTemplate.findById(data.environmentTemplateId).lean();
    if (!tpl) throw createHttpError(400, 'Environment template not found');
  }
  const count = await DevOpsAssessment.countDocuments({});
  if (count >= DO_LIMITS.maxAssessments) throw createHttpError(400, 'Assessment limit reached');
  const doc: any = await DevOpsAssessment.create({ ...data, version: 1 });
  await audit('assessment.create', userId, 'assessment', String(doc._id), { title: data.title });
  return getAssessmentAdmin(String(doc._id));
}

export async function listAssessmentsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.difficulty) q.difficulty = params.difficulty;
  if (params?.category) q.category = params.category;
  if (params?.search) q.title = { $regex: String(params.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const assessments = await DevOpsAssessment.find(q).sort({ updatedAt: -1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const tasks = await DevOpsTask.find({ assessmentId: { $in: ids } }).select('assessmentId marks').lean();
  const counts = new Map<string, { count: number; marks: number }>();
  for (const t of tasks as any[]) {
    const entry = counts.get(t.assessmentId) || { count: 0, marks: 0 };
    entry.count += 1;
    entry.marks += Number(t.marks || 0);
    counts.set(t.assessmentId, entry);
  }
  const testCounts = await DevOpsTestCase.aggregate([
    { $match: { assessmentId: { $in: ids } } },
    { $group: { _id: '$assessmentId', total: { $sum: 1 } } },
  ]);
  const testCountMap = new Map<string, number>((testCounts as any[]).map((r) => [String(r._id), r.total]));
  return (assessments as any[]).map((a) => ({
    ...a,
    categoryLabel: doCategoryLabel(a.category),
    taskCount: counts.get(String(a._id))?.count || 0,
    configuredMarks: counts.get(String(a._id))?.marks || 0,
    testCount: testCountMap.get(String(a._id)) || 0,
  }));
}

export async function getAssessmentAdmin(id: string): Promise<any> {
  const assessment = await DevOpsAssessment.findById(id).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const [tasks, tests] = await Promise.all([
    DevOpsTask.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    DevOpsTestCase.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
  ]);
  return { ...assessment, categoryLabel: doCategoryLabel((assessment as any).category), tasks, tests };
}

export async function updateAssessment(id: string, payload: any, userId: string): Promise<any> {
  const existing = await DevOpsAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const data = normalizeAssessmentPayload(payload, userId, existing.toObject());
  if (data.environmentTemplateId) {
    const tpl = await DevOpsEnvironmentTemplate.findById(data.environmentTemplateId).lean();
    if (!tpl) throw createHttpError(400, 'Environment template not found');
  }
  Object.assign(existing, data, { version: (existing.version || 1) + 1 });
  await existing.save();
  await audit('assessment.update', userId, 'assessment', id, { version: existing.version });
  return getAssessmentAdmin(id);
}

export async function deleteAssessment(id: string, userId = ''): Promise<any> {
  const res = await DevOpsAssessment.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Assessment not found');
  await DevOpsTask.deleteMany({ assessmentId: id });
  await DevOpsTestCase.deleteMany({ assessmentId: id });
  await audit('assessment.delete', userId, 'assessment', id);
  return { deleted: true };
}

export async function duplicateAssessment(id: string, userId: string): Promise<any> {
  const existing: any = await getAssessmentAdmin(id);
  const copy: any = { ...existing };
  for (const key of ['_id', '__v', 'createdAt', 'updatedAt', 'tasks', 'tests', 'categoryLabel']) delete copy[key];
  copy.title = `${existing.title} (Copy)`;
  copy.status = 'DRAFT';
  copy.version = 1;
  copy.createdBy = userId;
  copy.updatedBy = userId;
  const doc: any = await DevOpsAssessment.create(copy);
  const newId = String(doc._id);
  const taskMap = new Map<string, string>();
  for (const task of existing.tasks || []) {
    const t: any = { ...task };
    for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete t[key];
    t.assessmentId = newId;
    t.createdBy = userId;
    t.updatedBy = userId;
    const created: any = await DevOpsTask.create(t);
    taskMap.set(String(task._id), String(created._id));
  }
  for (const test of existing.tests || []) {
    const tc: any = { ...test };
    for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete tc[key];
    tc.assessmentId = newId;
    tc.taskId = taskMap.get(String(test.taskId)) || test.taskId;
    tc.createdBy = userId;
    tc.updatedBy = userId;
    await DevOpsTestCase.create(tc);
  }
  await audit('assessment.duplicate', userId, 'assessment', newId, { sourceId: id });
  return getAssessmentAdmin(newId);
}

export async function publishAssessment(id: string, userId: string): Promise<any> {
  const existing: any = await getAssessmentAdmin(id);
  if (!existing.tasks || existing.tasks.length === 0) throw createHttpError(400, 'Assessment needs at least one task before publishing');
  if (!existing.environmentTemplateId) throw createHttpError(400, 'Assessment needs an environment template before publishing');
  const tpl = await DevOpsEnvironmentTemplate.findById(existing.environmentTemplateId).lean();
  if (!tpl) throw createHttpError(400, 'Environment template not found');
  const taskMarks = existing.tasks.reduce((s: number, t: any) => s + Number(t.marks || 0), 0);
  if (Math.abs(taskMarks - Number(existing.totalMarks)) > 0.01) {
    throw createHttpError(400, `Task marks total (${round2(taskMarks)}) must equal assessment total marks (${existing.totalMarks})`);
  }
  const criteriaTotal = (existing.evaluationConfiguration?.criteria || []).reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0);
  if (Math.abs(criteriaTotal - Number(existing.totalMarks)) > 0.01) throw createHttpError(400, 'Evaluation criteria marks must equal total marks');
  for (const task of existing.tasks) {
    const tests = (existing.tests || []).filter((t: any) => String(t.taskId) === String(task._id));
    const configured = tests.some((t: any) => t.visibility === 'visible') && tests.some((t: any) => t.visibility === 'hidden');
    if (!configured && !(task.expectedStateConfiguration && Object.keys(task.expectedStateConfiguration).length > 0)) {
      throw createHttpError(400, `Task "${task.title}" needs visible and hidden tests or an expected state configuration`);
    }
  }
  const doc = await DevOpsAssessment.findById(id);
  if (!doc) throw createHttpError(404, 'Assessment not found');
  doc.status = 'PUBLISHED';
  doc.updatedBy = userId;
  await doc.save();
  await audit('assessment.publish', userId, 'assessment', id, { version: doc.version });
  return getAssessmentAdmin(id);
}

export async function unpublishAssessment(id: string, userId: string): Promise<any> {
  const doc = await DevOpsAssessment.findById(id);
  if (!doc) throw createHttpError(404, 'Assessment not found');
  doc.status = 'DRAFT';
  doc.updatedBy = userId;
  await doc.save();
  await audit('assessment.unpublish', userId, 'assessment', id);
  return getAssessmentAdmin(id);
}

export async function archiveAssessment(id: string, userId: string): Promise<any> {
  const doc = await DevOpsAssessment.findById(id);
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
  await DevOpsAssessment.updateOne({ _id: assessmentId }, { $inc: { version: 1 }, $set: { updatedBy: userId } }).catch(() => undefined);
}

// ----- Tasks -----

export function normalizeTaskPayload(payload: any, assessment: any, existing?: any, orderDefault = 1): any {
  const ex = existing || {};
  const pick = (key: string, fallback: any) => (payload?.[key] !== undefined ? payload[key] : (ex[key] !== undefined ? ex[key] : fallback));
  const title = String(pick('title', '')).trim();
  if (!title) throw createHttpError(400, 'Task title is required');
  const taskType = String(pick('taskType', 'command'));
  if (!(DO_TASK_TYPES as readonly string[]).includes(taskType)) throw createHttpError(400, `Invalid task type: ${taskType}`);
  const category = String(pick('category', assessment.category || 'linux'));
  if (!(DO_CATEGORIES as readonly string[]).includes(category)) throw createHttpError(400, `Invalid task category: ${category}`);
  const difficulty = String(pick('difficulty', assessment.difficulty || 'Medium'));
  if (!(DO_DIFFICULTIES as readonly string[]).includes(difficulty)) throw createHttpError(400, `Invalid difficulty: ${difficulty}`);
  const marks = Number(pick('marks', 0));
  if (!Number.isFinite(marks) || marks <= 0 || marks > DO_LIMITS.maxMarks) throw createHttpError(400, 'Task marks must be a positive number');
  const initialFiles = payload?.initialFiles !== undefined
    ? normalizeFiles(payload.initialFiles, 'Initial file')
    : normalizeFiles(ex.initialFiles || [], 'Initial file');
  const hints = safeList(pick('hints', []), []).slice(0, DO_LIMITS.maxHintsPerTask);
  return {
    title,
    order: clamp(Number(pick('order', orderDefault)) || orderDefault, 1, DO_LIMITS.maxTasksPerAssessment),
    description: String(pick('description', '')).slice(0, 10000),
    taskType,
    category,
    difficulty,
    scenario: String(pick('scenario', '')).slice(0, 10000),
    instructions: String(pick('instructions', '')).slice(0, 10000),
    objectives: safeList(pick('objectives', []), []).slice(0, 20),
    requiredTools: safeList(pick('requiredTools', []), []).slice(0, 30),
    expectedFinalState: String(pick('expectedFinalState', '')).slice(0, 4000),
    hints,
    marks,
    durationMinutes: clamp(Number(pick('durationMinutes', 45)) || 45, 1, DO_LIMITS.maxDurationMinutes),
    dependencies: safeList(pick('dependencies', []), []).slice(0, 10),
    initialStateConfiguration: safeJson(pick('initialStateConfiguration', {}), {}),
    expectedStateConfiguration: safeJson(pick('expectedStateConfiguration', {}), {}),
    evaluationConfiguration: safeJson(pick('evaluationConfiguration', {}), {}),
    initialFiles,
  };
}

export async function listTasksAdmin(assessmentId: string): Promise<any[]> {
  const assessment = await DevOpsAssessment.findById(assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const tasks = await DevOpsTask.find({ assessmentId }).sort({ order: 1 }).lean();
  const tests = await DevOpsTestCase.find({ assessmentId }).sort({ order: 1 }).lean();
  return (tasks as any[]).map((t) => ({ ...t, tests: (tests as any[]).filter((x) => String(x.taskId) === String(t._id)) }));
}

export async function createTaskAdmin(assessmentId: string, payload: any, userId: string): Promise<any> {
  const assessment = await DevOpsAssessment.findById(assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const count = await DevOpsTask.countDocuments({ assessmentId });
  if (count >= DO_LIMITS.maxTasksPerAssessment) throw createHttpError(400, 'Task limit reached');
  const orderDefault = count + 1;
  let marks = payload?.marks;
  if (marks === undefined || marks === null || Number(marks) <= 0) {
    const existing = await DevOpsTask.find({ assessmentId }).select('marks').lean();
    const used = existing.reduce((s: number, t: any) => s + Number(t.marks || 0), 0);
    const remaining = Number(assessment.totalMarks) - used;
    payload = { ...payload, marks: remaining > 0 ? remaining : 10 };
  }
  const data = normalizeTaskPayload(payload, assessment, undefined, orderDefault);
  const doc: any = await DevOpsTask.create({ ...data, assessmentId, version: 1, createdBy: userId, updatedBy: userId });
  await audit('task.create', userId, 'task', String(doc._id), { assessmentId });
  await bumpAssessmentVersion(assessmentId, userId);
  return doc.toObject();
}

export async function updateTaskAdmin(taskId: string, payload: any, userId: string): Promise<any> {
  const task = await DevOpsTask.findById(taskId);
  if (!task) throw createHttpError(404, 'Task not found');
  const assessment = await DevOpsAssessment.findById(task.assessmentId).lean();
  if (!assessment) throw createHttpError(404, 'Assessment not found');
  const merged = normalizeTaskPayload({ ...task.toObject(), ...payload }, assessment, task.toObject(), task.order);
  Object.assign(task, merged, { version: (task.version || 1) + 1, updatedBy: userId });
  await task.save();
  await audit('task.update', userId, 'task', taskId, { assessmentId: task.assessmentId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return task.toObject();
}

export async function deleteTaskAdmin(taskId: string, userId: string): Promise<any> {
  const task = await DevOpsTask.findById(taskId);
  if (!task) throw createHttpError(404, 'Task not found');
  await DevOpsTask.deleteOne({ _id: taskId });
  await DevOpsTestCase.deleteMany({ taskId });
  await audit('task.delete', userId, 'task', taskId, { assessmentId: task.assessmentId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return { deleted: true };
}

export async function duplicateTaskAdmin(taskId: string, userId: string): Promise<any> {
  const task: any = await DevOpsTask.findById(taskId).lean();
  if (!task) throw createHttpError(404, 'Task not found');
  const copy: any = { ...task };
  for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete copy[key];
  copy.title = `${task.title} (Copy)`;
  copy.order = (Number(task.order) || 1) + 1;
  copy.version = 1;
  copy.createdBy = userId;
  copy.updatedBy = userId;
  const doc: any = await DevOpsTask.create(copy);
  const tests = await DevOpsTestCase.find({ taskId }).lean();
  for (const test of tests as any[]) {
    const tc: any = { ...test };
    for (const key of ['_id', '__v', 'createdAt', 'updatedAt']) delete tc[key];
    tc.taskId = String(doc._id);
    tc.assessmentId = task.assessmentId;
    tc.version = 1;
    await DevOpsTestCase.create(tc);
  }
  await audit('task.duplicate', userId, 'task', String(doc._id), { sourceId: taskId });
  return doc.toObject();
}

// ----- Test cases -----

export function normalizeTestCasePayload(payload: any, task: any, existing?: any, orderDefault = 0): any {
  const ex = existing || {};
  const pick = (key: string, fallback: any) => (payload?.[key] !== undefined ? payload[key] : (ex[key] !== undefined ? ex[key] : fallback));
  const testName = String(pick('testName', '')).trim();
  if (!/^[a-zA-Z0-9_-]{2,80}$/.test(testName)) throw createHttpError(400, 'testName must use 2-80 letters, numbers, dashes or underscores');
  const testCategory = String(pick('testCategory', 'state'));
  if (!(DO_TEST_CATEGORIES as readonly string[]).includes(testCategory)) throw createHttpError(400, `Invalid test category: ${testCategory}`);
  const visibility = String(pick('visibility', 'hidden'));
  if (!(DO_TEST_VISIBILITIES as readonly string[]).includes(visibility)) throw createHttpError(400, `Invalid visibility: ${visibility}`);
  const cfg = safeJson(payload?.evaluatorConfiguration !== undefined ? payload.evaluatorConfiguration : ex.evaluatorConfiguration, {});
  const checks = toArray(cfg?.checks).slice(0, 40);
  for (const check of checks) {
    if (!check || typeof check !== 'object' || !String(check.type || '').trim()) {
      throw createHttpError(400, 'Each evaluator check needs a type');
    }
    if (check.path) safeRelativePath(String(check.path));
  }
  let script: any = null;
  if (cfg?.script) {
    const scriptPath = safeRelativePath(String(cfg.script.path || ''));
    const content = String(cfg.script.content ?? '');
    if (Buffer.byteLength(content, 'utf8') > DO_LIMITS.maxFileBytes) throw createHttpError(413, 'Evaluator script is too large');
    script = { path: scriptPath, content };
  }
  const command = String(cfg?.command ?? '').trim();
  if (command) {
    const first = command.split(/\s+/)[0];
    if (!EVAL_COMMANDS.includes(first)) throw createHttpError(400, `Unsupported evaluator command: ${first}`);
  }
  if (checks.length === 0 && !script && cfg?.check !== undefined) {
    // Allow shorthand single check
    checks.push(cfg.check);
  }
  return {
    testName,
    testCategory,
    visibility,
    evaluatorConfiguration: { checks, script, command, allowFailure: cfg?.allowFailure === true },
    expectedResult: String(pick('expectedResult', '')).slice(0, 2000),
    marks: Number(pick('marks', 0)) || 0,
    order: clamp(Number(pick('order', orderDefault)) || 0, 0, 1000),
  };
}

export async function listTestsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params.taskId) q.taskId = String(params.taskId);
  if (params.assessmentId) q.assessmentId = String(params.assessmentId);
  if (params.visibility) q.visibility = params.visibility;
  if (params.testCategory) q.testCategory = params.testCategory;
  return DevOpsTestCase.find(q).sort({ order: 1, createdAt: 1 }).lean();
}

export async function createTestCaseAdmin(taskId: string, payload: any, userId: string): Promise<any> {
  const task = await DevOpsTask.findById(taskId).lean();
  if (!task) throw createHttpError(404, 'Task not found');
  const existingCount = await DevOpsTestCase.countDocuments({ taskId });
  if (existingCount >= DO_LIMITS.maxTestsPerTask) throw createHttpError(400, 'Test case limit reached for this task');
  const data = normalizeTestCasePayload(payload, task, undefined, existingCount + 1);
  const duplicate = await DevOpsTestCase.findOne({ taskId, testName: data.testName, visibility: data.visibility }).lean();
  if (duplicate) throw createHttpError(409, `Test name already exists for this task: ${data.testName}`);
  const doc: any = await DevOpsTestCase.create({ ...data, assessmentId: task.assessmentId, taskId, version: 1, createdBy: userId, updatedBy: userId });
  await audit('test.create', userId, 'test', String(doc._id), { assessmentId: task.assessmentId, taskId, visibility: data.visibility });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return doc.toObject();
}

export async function updateTestCaseAdmin(testId: string, payload: any, userId: string): Promise<any> {
  const test = await DevOpsTestCase.findById(testId);
  if (!test) throw createHttpError(404, 'Test case not found');
  const task = await DevOpsTask.findById(test.taskId).lean();
  if (!task) throw createHttpError(404, 'Task not found');
  const merged = normalizeTestCasePayload({ ...test.toObject(), ...payload }, task, test.toObject(), test.order);
  Object.assign(test, merged, { version: (test.version || 1) + 1, updatedBy: userId });
  await test.save();
  await audit('test.update', userId, 'test', testId, { assessmentId: task.assessmentId, taskId: test.taskId });
  await bumpAssessmentVersion(task.assessmentId, userId);
  return test.toObject();
}

export async function deleteTestCaseAdmin(testId: string, userId: string): Promise<any> {
  const test = await DevOpsTestCase.findById(testId);
  if (!test) throw createHttpError(404, 'Test case not found');
  await DevOpsTestCase.deleteOne({ _id: testId });
  await audit('test.delete', userId, 'test', testId, { assessmentId: test.assessmentId, taskId: test.taskId });
  await bumpAssessmentVersion(test.assessmentId, userId);
  return { deleted: true };
}

// ----- Candidate sanitization -----

export function sanitizeTaskForCandidate(task: any, tests: any[] = []): any {
  const taskTests = tests.filter((t) => String(t.taskId) === String(task._id));
  return {
    taskId: String(task._id),
    order: task.order,
    title: task.title,
    description: task.description || '',
    taskType: task.taskType,
    category: task.category,
    categoryLabel: doCategoryLabel(task.category),
    difficulty: task.difficulty,
    scenario: task.scenario || '',
    instructions: task.instructions || '',
    objectives: task.objectives || [],
    requiredTools: task.requiredTools || [],
    expectedFinalState: task.expectedFinalState || '',
    hints: task.hints || [],
    marks: task.marks,
    durationMinutes: task.durationMinutes,
    dependencies: task.dependencies || [],
    visibleTests: taskTests.filter((t) => t.visibility === 'visible').map((t) => ({
      testName: t.testName,
      testCategory: t.testCategory,
      expectedResult: t.expectedResult || '',
      marks: t.marks || 0,
    })),
    hiddenTestCount: taskTests.filter((t) => t.visibility === 'hidden').length,
    allowedTools: task.requiredTools || [],
  };
}

export function sanitizeAssessmentForCandidate(assessment: any, tasks: any[] = [], tests: any[] = []): any {
  const mode = assessment.aiAssistancePolicy?.mode || 'none';
  return {
    _id: String(assessment._id),
    title: assessment.title,
    description: assessment.description || '',
    scenario: assessment.scenario || '',
    category: assessment.category,
    categoryLabel: doCategoryLabel(assessment.category),
    difficulty: assessment.difficulty,
    technologies: assessment.technologies || [],
    requiredSkills: assessment.requiredSkills || [],
    durationMinutes: assessment.durationMinutes,
    totalMarks: assessment.totalMarks,
    attemptLimit: assessment.attemptLimit,
    allowReset: assessment.allowReset !== false,
    version: assessment.version,
    environmentTemplateId: assessment.environmentTemplateId || '',
    aiAssistancePolicy: {
      mode,
      label: DO_AI_POLICY_LABELS[mode] || 'No AI assistance',
      maxRequests: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    availability: assessment.availability || { availableFrom: null, availableUntil: null },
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
  if (filters?.technology) q.technologies = filters.technology;
  if (filters?.search) q.title = { $regex: String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const assessments = await DevOpsAssessment.find(q).sort({ updatedAt: -1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const [tasks, tests, attempts] = await Promise.all([
    DevOpsTask.find({ assessmentId: { $in: ids } }).select('assessmentId order title').sort({ order: 1 }).lean(),
    DevOpsTestCase.find({ assessmentId: { $in: ids } }).select('assessmentId visibility').lean(),
    DevOpsAttempt.find({ userId, assessmentId: { $in: ids } }).select('assessmentId status score percentage startedAt submittedAt endTime').lean(),
  ]);
  const taskCount = new Map<string, number>();
  for (const t of tasks as any[]) taskCount.set(t.assessmentId, (taskCount.get(t.assessmentId) || 0) + 1);
  const testCount = new Map<string, number>();
  for (const t of tests as any[]) testCount.set(t.assessmentId, (testCount.get(t.assessmentId) || 0) + 1);
  const attemptsBy = new Map<string, any[]>();
  for (const a of attempts as any[]) {
    const list = attemptsBy.get(a.assessmentId) || [];
    list.push(a);
    attemptsBy.set(a.assessmentId, list);
  }
  let cards = (assessments as any[]).map((assessment) => {
    const id = String(assessment._id);
    const userAttempts = attemptsBy.get(id) || [];
    const evaluated = userAttempts.filter((a) => a.status === 'EVALUATED');
    const active = userAttempts.find((a) => a.status === 'IN_PROGRESS');
    const best = evaluated.reduce<number | null>((max, a) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null);
    return {
      _id: id,
      title: assessment.title,
      description: assessment.description,
      category: assessment.category,
      categoryLabel: doCategoryLabel(assessment.category),
      difficulty: assessment.difficulty,
      technologies: assessment.technologies || [],
      requiredSkills: assessment.requiredSkills || [],
      taskCount: taskCount.get(id) || 0,
      testCount: testCount.get(id) || 0,
      durationMinutes: assessment.durationMinutes,
      totalMarks: assessment.totalMarks,
      attemptLimit: assessment.attemptLimit,
      attemptsUsed: userAttempts.length,
      attemptsRemaining: Math.max(0, (assessment.attemptLimit || 5) - userAttempts.length),
      bestScore: best,
      completionStatus: evaluated.length > 0 ? 'COMPLETED' : active ? 'IN_PROGRESS' : 'NOT_STARTED',
      activeAttemptId: active ? String(active._id) : null,
      availability: availabilityState(assessment),
      aiAssistancePolicy: { mode: assessment.aiAssistancePolicy?.mode || 'none', label: DO_AI_POLICY_LABELS[assessment.aiAssistancePolicy?.mode || 'none'] || '' },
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
  const assessment: any = await DevOpsAssessment.findById(id).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const avail = availabilityState(assessment);
  if (!avail.available) throw createHttpError(403, avail.reason || 'Assessment is not available');
  const [tasks, tests, userAttempts] = await Promise.all([
    DevOpsTask.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    DevOpsTestCase.find({ assessmentId: String(id) }).sort({ order: 1 }).lean(),
    DevOpsAttempt.find({ userId, assessmentId: String(id) }).sort({ createdAt: -1 }).lean(),
  ]);
  const sanitized = sanitizeAssessmentForCandidate(assessment, tasks as any[], tests as any[]);
  const evaluated = (userAttempts as any[]).filter((a) => a.status === 'EVALUATED');
  return {
    assessment: {
      ...sanitized,
      submissionRules: [
        'Commands run in your isolated assessment workspace, never on the AETHER server.',
        'Docker, Kubernetes, and CI/CD tasks use deterministic local simulators clearly marked in terminal output.',
        'Hidden tests run only on the backend during evaluation and are never placed in your workspace.',
        'Autosave keeps your workspace files. Reconnect safely before the timer ends.',
        'External network access is disabled. Only local services are permitted.',
      ],
      previousAttempts: evaluated.map((a: any) => ({
        attemptId: String(a._id), attemptNumber: a.attemptNumber, score: a.score, percentage: a.percentage,
        submittedAt: a.submittedAt, status: a.status,
      })),
      bestScore: evaluated.reduce<number | null>((max, a: any) => (typeof a.percentage === 'number' ? Math.max(max ?? 0, a.percentage) : max), null),
      attemptsUsed: userAttempts.length,
    },
    taskCount: (tasks as any[]).length,
  };
}
