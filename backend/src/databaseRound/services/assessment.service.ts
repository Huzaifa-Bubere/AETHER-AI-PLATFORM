import { DatabaseAssessment } from '../models/DatabaseAssessment';
import { DatabaseAttempt } from '../models/DatabaseAttempt';
import { DatabaseSchemaTemplate } from '../models/DatabaseSchemaTemplate';
import { DatabaseDataset } from '../models/DatabaseDataset';
import {
  DB_ALLOWED_OPERATIONS,
  DB_CATEGORIES,
  DB_DEFAULT_EVALUATION_CONFIG,
  DB_DIFFICULTIES,
  DB_ENGINES,
  DB_LIMITS,
  assessmentTypeForCategory,
  defaultCriteriaForType,
} from '../constants';
import { clone, createHttpError, normalizeSchema, sanitizeStringList } from './utils';
import { validateSchemaDefinition } from './sqlEngine.service';

function normalizeCriteria(raw: any, type: any, maxMarks: number): any[] {
  const list = Array.isArray(raw) && raw.length
    ? raw.map((c: any, i: number) => ({
        key: String(c?.key || `criterion_${i + 1}`).trim(),
        label: String(c?.label || c?.key || `Criterion ${i + 1}`).trim(),
        maxMarks: Number(c?.maxMarks ?? c?.marks ?? 0),
      }))
    : defaultCriteriaForType(type);
  for (const c of list) {
    if (!c.key) throw createHttpError(400, 'Each evaluation criterion needs a key');
    if (!Number.isFinite(c.maxMarks) || c.maxMarks <= 0) throw createHttpError(400, `Criterion ${c.key} needs positive maxMarks`);
  }
  const total = list.reduce((sum: number, c: any) => sum + c.maxMarks, 0);
  if (Math.abs(total - maxMarks) > 0.001) {
    throw createHttpError(400, `Evaluation criteria maxMarks (${total}) must equal assessment maxMarks (${maxMarks})`);
  }
  return list;
}

function normalizeTestList(raw: any, hidden: boolean): any[] {
  if (!Array.isArray(raw)) return [];
  const limit = hidden ? DB_LIMITS.maxHiddenTests : DB_LIMITS.maxPublicTests;
  if (raw.length > limit) throw createHttpError(400, `At most ${limit} ${hidden ? 'hidden' : 'public'} test cases are allowed`);
  return raw.map((t: any, i: number) => ({
    id: String(t?.id || t?.testId || `${hidden ? 'hidden' : 'public'}-${i + 1}`),
    name: String(t?.name || t?.title || `${hidden ? 'Hidden' : 'Public'} test ${i + 1}`),
    dataset: t?.dataset && typeof t.dataset === 'object' ? t.dataset : undefined,
    setupSql: String(t?.setupSql || ''),
    expected: t?.expected && typeof t.expected === 'object' ? { columns: Array.isArray(t.expected.columns) ? t.expected.columns.map(String) : [], rows: Array.isArray(t.expected.rows) ? t.expected.rows : [] } : undefined,
    expectedSql: t?.expectedSql ? String(t.expectedSql) : undefined,
    comparison: t?.comparison && typeof t.comparison === 'object' ? {
      ordered: t.comparison.ordered === true,
      columnNames: t.comparison.columnNames !== false,
      numericTolerance: Number(t.comparison.numericTolerance) || 0,
      nullsEqual: t.comparison.nullsEqual !== false,
      caseSensitive: t.comparison.caseSensitive !== false,
    } : undefined,
    marks: Math.max(0, Number(t?.marks ?? t?.maxMarks ?? 1)),
    visibility: hidden ? 'hidden' : (t?.visibility === 'hidden' ? 'hidden' : 'public'),
    edgeCase: Boolean(t?.edgeCase || /edge|null|duplicate|empty/i.test(String(t?.name || ''))),
    timeoutMs: Math.min(DB_LIMITS.maxStatementTimeoutMs, Math.max(250, Number(t?.timeoutMs) || DB_LIMITS.defaultStatementTimeoutMs)),
  }));
}

export function normalizeAssessmentPayload(payload: any, userId: string, existing?: any): any {
  const base = existing || {};
  const category = String(payload?.category ?? base.category ?? 'SQL Query Writing');
  if (!DB_CATEGORIES.includes(category as any)) throw createHttpError(400, `Unknown assessment category: ${category}`);
  const assessmentType = assessmentTypeForCategory(category);
  const title = String(payload?.title ?? base.title ?? '').trim();
  if (!title) throw createHttpError(400, 'title is required');
  const difficulty = String(payload?.difficulty ?? base.difficulty ?? 'Beginner');
  if (!DB_DIFFICULTIES.includes(difficulty as any)) throw createHttpError(400, `Unknown difficulty: ${difficulty}`);
  const databaseEngine = String(payload?.databaseEngine ?? payload?.engine ?? base.databaseEngine ?? 'sqlite').toLowerCase();
  if (!DB_ENGINES.includes(databaseEngine as any)) throw createHttpError(400, `Unknown database engine: ${databaseEngine}`);
  const sqlDialect = String(payload?.sqlDialect ?? payload?.dialect ?? base.sqlDialect ?? databaseEngine).toLowerCase();
  if (!DB_ENGINES.includes(sqlDialect as any)) throw createHttpError(400, `Unknown SQL dialect: ${sqlDialect}`);
  const durationMinutes = Number(payload?.durationMinutes ?? base.durationMinutes ?? DB_LIMITS.defaultDurationMinutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > DB_LIMITS.maxDurationMinutes) throw createHttpError(400, 'Invalid durationMinutes');
  const maxMarks = Number(payload?.maxMarks ?? base.maxMarks ?? 100);
  if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > DB_LIMITS.maxMarks) throw createHttpError(400, 'Invalid maxMarks');
  const maxAttempts = Number(payload?.maxAttempts ?? base.maxAttempts ?? 5);
  if (!Number.isFinite(maxAttempts) || maxAttempts <= 0 || maxAttempts > DB_LIMITS.maxAttempts) throw createHttpError(400, 'Invalid maxAttempts');

  const incomingEval = payload?.evaluationConfig ?? {};
  const existingEval = base.evaluationConfig || {};
  const rawCriteria = Array.isArray(incomingEval.criteria) ? incomingEval.criteria : existingEval.criteria;
  const criteria = normalizeCriteria(rawCriteria, assessmentType, maxMarks);
  const evaluationConfig = {
    ...DB_DEFAULT_EVALUATION_CONFIG,
    ...existingEval,
    ...incomingEval,
    criteria,
    passingPercentage: Math.max(0, Math.min(100, Number(incomingEval.passingPercentage ?? existingEval.passingPercentage ?? 40))),
    aiFeedbackEnabled: (incomingEval.aiFeedbackEnabled ?? existingEval.aiFeedbackEnabled) !== false,
    statementTimeoutMs: Math.min(DB_LIMITS.maxStatementTimeoutMs, Math.max(250, Number(incomingEval.statementTimeoutMs ?? existingEval.statementTimeoutMs ?? DB_LIMITS.defaultStatementTimeoutMs))),
    comparison: {
      ...DB_DEFAULT_EVALUATION_CONFIG.comparison,
      ...(existingEval.comparison || {}),
      ...(incomingEval.comparison || {}),
    },
  };

  const schema = payload?.schema !== undefined ? payload.schema : (payload?.databaseSchema !== undefined ? payload.databaseSchema : (base.databaseSchema || base.schema || normalizeSchema({})));
  const normalizedSchema = normalizeSchema(schema);
  const initialDataset = payload?.initialDataset !== undefined ? payload.initialDataset : (base.initialDataset || { tables: {} });
  const publicTests = normalizeTestList(payload?.testConfig?.publicTests !== undefined ? payload.testConfig.publicTests : base.testConfig?.publicTests, false);
  const hiddenTests = normalizeTestList(payload?.testConfig?.hiddenTests !== undefined ? payload.testConfig.hiddenTests : base.testConfig?.hiddenTests, true);
  const testConfig = {
    ...(base.testConfig || {}),
    ...(payload?.testConfig || {}),
    publicTests,
    hiddenTests,
  };

  const hints = Array.isArray(payload?.hints) ? payload.hints.slice(0, DB_LIMITS.maxHints).map((h: any, i: number) => ({
    id: String(h?.id || `hint-${i + 1}`),
    text: String(typeof h === 'string' ? h : (h?.text || '')).trim(),
    penalty: Math.max(0, Number(h?.penalty) || 0),
    unlockAfterAttempts: Math.max(0, Number(h?.unlockAfterAttempts) || 0),
    postSubmissionOnly: Boolean(h?.postSubmissionOnly),
  })).filter((h: any) => h.text) : (base.hints || []);

  const readOnlyDefault = assessmentType === 'QUERY' || assessmentType === 'OPTIMIZATION';
  const readOnly = payload?.readOnly !== undefined ? Boolean(payload.readOnly) : (base.readOnly !== undefined ? Boolean(base.readOnly) : readOnlyDefault);
  const defaultOps = readOnly ? ['SELECT'] : ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'];
  const rawOps = Array.isArray(payload?.allowedOperations) ? payload.allowedOperations : (base.allowedOperations || defaultOps);
  const allowedOperations = Array.from(new Set(rawOps.map((o: any) => String(o).toUpperCase()).filter((o: string) => (DB_ALLOWED_OPERATIONS as any).includes(o))));
  if (readOnly) {
    for (const op of ['INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'DROP', 'INDEX', 'TRANSACTION']) {
      const idx = allowedOperations.indexOf(op);
      if (idx >= 0) allowedOperations.splice(idx, 1);
    }
    if (!allowedOperations.includes('SELECT')) allowedOperations.push('SELECT');
  }

  const rawOptimization = { ...(base.optimizationConfig || {}), ...(payload?.optimizationConfig || {}) };
  const optimizationConfig = {
    ...rawOptimization,
    initialQuery: String(rawOptimization.initialQuery ?? payload?.starterQuery ?? base.starterQuery ?? ''),
    requiredIndexes: sanitizeStringList(rawOptimization.requiredIndexes),
    performanceWeight: Number(rawOptimization.performanceWeight ?? 0.1),
  };
  const designConfig = {
    ...(base.designConfig || {}),
    ...(payload?.designConfig || {}),
    requiredEntities: Array.isArray(payload?.designConfig?.requiredEntities) ? payload.designConfig.requiredEntities : (base.designConfig?.requiredEntities || []),
    optionalEntities: Array.isArray(payload?.designConfig?.optionalEntities) ? payload.designConfig.optionalEntities : (base.designConfig?.optionalEntities || []),
    requiredRelationships: Array.isArray(payload?.designConfig?.requiredRelationships) ? payload.designConfig.requiredRelationships : (base.designConfig?.requiredRelationships || []),
    requiredConstraints: Array.isArray(payload?.designConfig?.requiredConstraints) ? payload.designConfig.requiredConstraints : (base.designConfig?.requiredConstraints || []),
    requiredIndexes: Array.isArray(payload?.designConfig?.requiredIndexes) ? payload.designConfig.requiredIndexes : (base.designConfig?.requiredIndexes || []),
    hiddenRules: Array.isArray(payload?.designConfig?.hiddenRules) ? payload.designConfig.hiddenRules : (base.designConfig?.hiddenRules || []),
    normalizationLevel: String(payload?.designConfig?.normalizationLevel ?? base.designConfig?.normalizationLevel ?? '3NF'),
  };
  const normalizationConfig = {
    ...(base.normalizationConfig || {}),
    ...(payload?.normalizationConfig || {}),
    initialTables: Array.isArray(payload?.normalizationConfig?.initialTables) ? payload.normalizationConfig.initialTables : (base.normalizationConfig?.initialTables || []),
    functionalDependencies: Array.isArray(payload?.normalizationConfig?.functionalDependencies) ? payload.normalizationConfig.functionalDependencies : (base.normalizationConfig?.functionalDependencies || []),
    requiredTables: Array.isArray(payload?.normalizationConfig?.requiredTables) ? payload.normalizationConfig.requiredTables : (base.normalizationConfig?.requiredTables || []),
    requiredRelationships: Array.isArray(payload?.normalizationConfig?.requiredRelationships) ? payload.normalizationConfig.requiredRelationships : (base.normalizationConfig?.requiredRelationships || []),
    requiredConstraints: Array.isArray(payload?.normalizationConfig?.requiredConstraints) ? payload.normalizationConfig.requiredConstraints : (base.normalizationConfig?.requiredConstraints || []),
    hiddenValidationRules: Array.isArray(payload?.normalizationConfig?.hiddenValidationRules) ? payload.normalizationConfig.hiddenValidationRules : (base.normalizationConfig?.hiddenValidationRules || []),
    targetNormalForm: String(payload?.normalizationConfig?.targetNormalForm ?? base.normalizationConfig?.targetNormalForm ?? '3NF'),
  };

  let availableFrom: Date | null = base.availableFrom || null;
  if (payload?.availableFrom !== undefined) availableFrom = payload.availableFrom ? new Date(payload.availableFrom) : null;
  let availableUntil: Date | null = base.availableUntil || null;
  if (payload?.availableUntil !== undefined) availableUntil = payload.availableUntil ? new Date(payload.availableUntil) : null;
  if (availableFrom && Number.isNaN(availableFrom.getTime())) throw createHttpError(400, 'Invalid availableFrom date');
  if (availableUntil && Number.isNaN(availableUntil.getTime())) throw createHttpError(400, 'Invalid availableUntil date');
  if (availableFrom && availableUntil && availableFrom > availableUntil) throw createHttpError(400, 'availableFrom must be before availableUntil');

  return {
    title,
    description: String(payload?.description ?? base.description ?? ''),
    category,
    assessmentType,
    difficulty,
    databaseEngine,
    sqlDialect,
    problemStatement: String(payload?.problemStatement ?? base.problemStatement ?? ''),
    businessScenario: String(payload?.businessScenario ?? base.businessScenario ?? ''),
    instructions: payload?.instructions !== undefined ? sanitizeStringList(payload.instructions) : (base.instructions || []),
    inputRequirements: payload?.inputRequirements !== undefined ? sanitizeStringList(payload.inputRequirements) : (base.inputRequirements || []),
    expectedOutputColumns: Array.isArray(payload?.expectedOutputColumns) ? payload.expectedOutputColumns : (base.expectedOutputColumns || []),
    constraints: payload?.constraints !== undefined ? sanitizeStringList(payload.constraints) : (base.constraints || []),
    exampleQueries: Array.isArray(payload?.exampleQueries) ? payload.exampleQueries : (base.exampleQueries || []),
    hints,
    durationMinutes,
    maxMarks,
    maxAttempts,
    starterQuery: String(payload?.starterQuery ?? optimizationConfig.initialQuery ?? base.starterQuery ?? ''),
    readOnly,
    allowedOperations,
    databaseSchema: normalizedSchema,
    initialDataset,
    testConfig,
    optimizationConfig,
    designConfig,
    normalizationConfig,
    evaluationConfig,
    schemaTemplateId: payload?.schemaTemplateId ?? base.schemaTemplateId ?? null,
    datasetId: payload?.datasetId ?? base.datasetId ?? null,
    status: payload?.status === 'PUBLISHED' ? 'PUBLISHED' : (payload?.status === 'ARCHIVED' ? 'ARCHIVED' : (payload?.status === 'DRAFT' ? 'DRAFT' : (base.status || 'DRAFT'))),
    availableFrom,
    availableUntil,
    createdBy: base.createdBy || userId,
    updatedBy: userId,
  };
}

/** Remove hidden tests, hidden expected outputs and hidden structural rules. */
export function presentAssessment(assessment: any): any {
  if (!assessment) return assessment;
  const copy = { ...assessment };
  copy.schema = copy.databaseSchema || copy.schema || {};
  return copy;
}

export function sanitizeAssessmentForCandidate(assessment: any): any {
  if (!assessment) return assessment;
  const cloneDoc = clone(assessment);
  cloneDoc.schema = cloneDoc.databaseSchema || cloneDoc.schema || {};
  delete cloneDoc.databaseSchema;
  if (cloneDoc.testConfig) {
    cloneDoc.testConfig.hiddenTests = undefined;
    cloneDoc.testConfig.hiddenTestCount = Array.isArray(assessment.testConfig?.hiddenTests) ? assessment.testConfig.hiddenTests.length : 0;
    delete cloneDoc.testConfig.hiddenTests;
    if (Array.isArray(cloneDoc.testConfig.publicTests)) {
      cloneDoc.testConfig.publicTests = cloneDoc.testConfig.publicTests.map((t: any) => ({ ...t, hidden: false }));
    }
  }
  if (cloneDoc.designConfig) {
    delete cloneDoc.designConfig.hiddenRules;
  }
  if (cloneDoc.normalizationConfig) {
    delete cloneDoc.normalizationConfig.hiddenValidationRules;
  }
  if (cloneDoc.optimizationConfig) {
    delete cloneDoc.optimizationConfig.expectedResult;
    delete cloneDoc.optimizationConfig.referenceSolution;
    delete cloneDoc.optimizationConfig.optimizedQuery;
  }
  delete cloneDoc.referenceSolution;
  delete cloneDoc.solution;
  delete cloneDoc.hiddenTests;
  return cloneDoc;
}

function cardFromAssessment(assessment: any, attemptStats: any): any {
  return {
    _id: String(assessment._id),
    title: assessment.title,
    description: assessment.description,
    category: assessment.category,
    assessmentType: assessment.assessmentType,
    difficulty: assessment.difficulty,
    databaseEngine: assessment.databaseEngine,
    sqlDialect: assessment.sqlDialect,
    durationMinutes: assessment.durationMinutes,
    maxMarks: assessment.maxMarks,
    status: assessment.status,
    version: assessment.version,
    hiddenTestCount: assessment.testConfig?.hiddenTests?.length || 0,
    publicTestCount: assessment.testConfig?.publicTests?.length || 0,
    completed: Boolean(attemptStats?.completed),
    bestScore: attemptStats?.bestScore ?? null,
    bestPercentage: attemptStats?.bestPercentage ?? null,
    previousAttempts: attemptStats?.attempts || 0,
    completedAttempts: attemptStats?.completedCount || 0,
    inProgressAttemptId: attemptStats?.inProgressAttemptId || null,
  };
}

export async function createAssessment(payload: any, userId: string): Promise<any> {
  const data = normalizeAssessmentPayload(payload, userId);
  const doc = await DatabaseAssessment.create({ ...data, version: 1 });
  return presentAssessment(doc.toObject());
}

export async function listAssessmentsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.category) q.category = params.category;
  if (params?.difficulty) q.difficulty = params.difficulty;
  if (params?.search) {
    q.$or = [
      { title: { $regex: String(params.search), $options: 'i' } },
      { description: { $regex: String(params.search), $options: 'i' } },
      { category: { $regex: String(params.search), $options: 'i' } },
    ];
  }
  const list = await DatabaseAssessment.find(q).sort({ updatedAt: -1 }).lean();
  return list.map((a: any) => ({
    ...sanitizeAssessmentForCandidate(a),
    hiddenTestCount: a.testConfig?.hiddenTests?.length || 0,
    publicTestCount: a.testConfig?.publicTests?.length || 0,
  }));
}

export async function getAssessmentAdmin(id: string): Promise<any> {
  const doc = await DatabaseAssessment.findById(id).lean();
  if (!doc) throw createHttpError(404, 'Assessment not found');
  return presentAssessment(doc);
}

export async function updateAssessment(id: string, payload: any, userId: string): Promise<any> {
  const existing = await DatabaseAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const data = normalizeAssessmentPayload(payload, userId, existing.toObject());
  const nextVersion = (existing.version || 1) + 1;
  const publishHistory = [...((existing.publishHistory as any[]) || [])];
  if (existing.status === 'PUBLISHED') {
    publishHistory.push({
      version: nextVersion,
      action: 'UPDATED_PUBLISHED',
      at: new Date().toISOString(),
      by: userId,
      note: 'Published configuration changed. Existing attempts keep their snapshotted version.',
    });
  }
  Object.assign(existing, data, { version: nextVersion, publishHistory });
  await existing.save();
  return presentAssessment(existing.toObject());
}

export async function deleteAssessment(id: string): Promise<any> {
  const res = await DatabaseAssessment.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Assessment not found');
  return { deleted: true };
}

export async function duplicateAssessment(id: string, userId: string): Promise<any> {
  const existing = await getAssessmentAdmin(id);
  const copy = clone(existing);
  delete copy._id;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.publishHistory;
  copy.title = `${existing.title} (Copy)`;
  copy.status = 'DRAFT';
  copy.version = 1;
  copy.createdBy = userId;
  copy.updatedBy = userId;
  const doc = await DatabaseAssessment.create(copy);
  return presentAssessment(doc.toObject());
}

export async function publishAssessment(id: string, userId: string): Promise<any> {
  const existing = await DatabaseAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const type = existing.assessmentType || assessmentTypeForCategory(existing.category);
  const criteria = existing.evaluationConfig?.criteria || [];
  const total = criteria.reduce((sum: number, c: any) => sum + Number(c?.maxMarks || 0), 0);
  if (!criteria.length || Math.abs(total - Number(existing.maxMarks)) > 0.001) throw createHttpError(400, 'Evaluation criteria total must equal maxMarks');
  if (type === 'QUERY' || type === 'OPTIMIZATION') {
    const schemaCheck = validateSchemaDefinition(existing.databaseSchema || existing.schema);
    if (!schemaCheck.valid) throw createHttpError(400, `Schema is invalid: ${schemaCheck.errors.join('; ')}`);
    const hidden = existing.testConfig?.hiddenTests || [];
    if (!Array.isArray(hidden) || hidden.length === 0) throw createHttpError(400, 'At least one hidden test case is required before publishing');
    for (const t of hidden) {
      if (!t.expected && !t.expectedSql) throw createHttpError(400, `Hidden test ${t.name || t.id} needs expected rows or an expected SQL query`);
    }
  }
  if (type === 'DESIGN') {
    if (!Array.isArray(existing.designConfig?.requiredEntities) || existing.designConfig.requiredEntities.length === 0) {
      throw createHttpError(400, 'Database design assessments need required entities before publishing');
    }
  }
  if (type === 'NORMALIZATION') {
    if (!Array.isArray(existing.normalizationConfig?.requiredTables) || existing.normalizationConfig.requiredTables.length === 0) {
      throw createHttpError(400, 'Normalization assessments need required decomposed tables before publishing');
    }
  }
  if (existing.databaseEngine !== 'sqlite') {
    throw createHttpError(400, `Database engine ${existing.databaseEngine} is not available in the local execution provider yet. Publish as sqlite, or configure the external isolated database provider.`);
  }
  existing.status = 'PUBLISHED';
  existing.updatedBy = userId;
  existing.publishHistory = [...((existing.publishHistory as any[]) || []), {
    version: existing.version || 1,
    action: 'PUBLISHED',
    at: new Date().toISOString(),
    by: userId,
  }] as any;
  await existing.save();
  return presentAssessment(existing.toObject());
}

export async function unpublishAssessment(id: string, userId: string): Promise<any> {
  const existing = await DatabaseAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'DRAFT';
  existing.updatedBy = userId;
  await existing.save();
  return presentAssessment(existing.toObject());
}

export async function archiveAssessment(id: string, userId: string): Promise<any> {
  const existing = await DatabaseAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'ARCHIVED';
  existing.updatedBy = userId;
  await existing.save();
  return presentAssessment(existing.toObject());
}

export async function previewAssessmentAdmin(id: string): Promise<any> {
  const assessment = await getAssessmentAdmin(id);
  return { assessment, candidateView: sanitizeAssessmentForCandidate(assessment) };
}

export async function listUserAssessments(userId: string, filters: any = {}): Promise<any[]> {
  const now = new Date();
  const q: any = { status: 'PUBLISHED' };
  if (filters?.difficulty) q.difficulty = filters.difficulty;
  if (filters?.category) q.category = filters.category;
  if (filters?.engine) q.databaseEngine = filters.engine;
  if (filters?.search) {
    q.$or = [
      { title: { $regex: String(filters.search), $options: 'i' } },
      { description: { $regex: String(filters.search), $options: 'i' } },
      { category: { $regex: String(filters.search), $options: 'i' } },
    ];
  }
  q.$and = [
    { $or: [{ availableFrom: null }, { availableFrom: { $lte: now } }] },
    { $or: [{ availableUntil: null }, { availableUntil: { $gte: now } }] },
  ];
  const assessments = await DatabaseAssessment.find(q).sort({ difficulty: 1, title: 1 }).lean();
  const ids = assessments.map((a: any) => String(a._id));
  const attempts = ids.length ? await DatabaseAttempt.find({ userId, assessmentId: { $in: ids } })
    .select('assessmentId status score percentage createdAt').lean() : [];
  const stats: Record<string, any> = {};
  for (const a of attempts as any[]) {
    const key = String(a.assessmentId);
    if (!stats[key]) stats[key] = { attempts: 0, completedCount: 0, completed: false, bestScore: null, bestPercentage: null, inProgressAttemptId: null };
    stats[key].attempts += 1;
    if (a.status === 'EVALUATED') {
      stats[key].completedCount += 1;
      stats[key].completed = true;
      if (typeof a.score === 'number') stats[key].bestScore = Math.max(stats[key].bestScore ?? 0, a.score);
      if (typeof a.percentage === 'number') stats[key].bestPercentage = Math.max(stats[key].bestPercentage ?? 0, a.percentage);
    }
    if (a.status === 'IN_PROGRESS') stats[key].inProgressAttemptId = String(a._id);
  }
  return assessments.map((a: any) => cardFromAssessment(a, stats[String(a._id)]));
}

export async function getUserAssessment(userId: string, id: string): Promise<any> {
  const assessment = await DatabaseAssessment.findById(id).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  if (assessment.availableFrom && new Date(assessment.availableFrom) > new Date()) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availableUntil && new Date(assessment.availableUntil) < new Date()) throw createHttpError(403, 'Assessment is no longer available');
  const attempts = await DatabaseAttempt.find({ userId, assessmentId: id }).select('status score percentage createdAt submittedAt').sort({ createdAt: -1 }).lean();
  const sanitized = sanitizeAssessmentForCandidate(assessment);
  return {
    assessment: sanitized,
    attemptStats: {
      attempts: attempts.length,
      completed: attempts.filter((a: any) => a.status === 'EVALUATED').length,
      bestPercentage: attempts.reduce((best: number | null, a: any) => typeof a.percentage === 'number' ? Math.max(best ?? 0, a.percentage) : best, null),
    },
  };
}

// ---- Admin schema templates and datasets ----

export async function createSchemaTemplate(payload: any, userId: string): Promise<any> {
  const name = String(payload?.name || '').trim();
  if (!name) throw createHttpError(400, 'name is required');
  const engine = String(payload?.databaseEngine || 'sqlite').toLowerCase();
  if (!DB_ENGINES.includes(engine as any)) throw createHttpError(400, 'Unknown database engine');
  const schema = normalizeSchema(payload?.schema || {});
  const validation = validateSchemaDefinition(schema);
  if (!validation.valid) throw createHttpError(400, `Schema is invalid: ${validation.errors.join('; ')}`);
  const doc = await DatabaseSchemaTemplate.create({
    name,
    description: String(payload?.description || ''),
    databaseEngine: engine,
    sqlDialect: String(payload?.sqlDialect || engine).toLowerCase(),
    schema,
    version: 1,
    createdBy: userId,
    updatedBy: userId,
  });
  return doc.toObject();
}

export async function listSchemaTemplates(): Promise<any[]> {
  return DatabaseSchemaTemplate.find({}).sort({ updatedAt: -1 }).lean();
}

export async function updateSchemaTemplate(id: string, payload: any, userId: string): Promise<any> {
  const existing = await DatabaseSchemaTemplate.findById(id);
  if (!existing) throw createHttpError(404, 'Schema template not found');
  if (payload?.name !== undefined) existing.name = String(payload.name).trim();
  if (payload?.description !== undefined) existing.description = String(payload.description);
  if (payload?.schema !== undefined) {
    const schema = normalizeSchema(payload.schema);
    const validation = validateSchemaDefinition(schema);
    if (!validation.valid) throw createHttpError(400, `Schema is invalid: ${validation.errors.join('; ')}`);
    existing.schema = schema;
  }
  existing.version = (existing.version || 1) + 1;
  existing.updatedBy = userId;
  await existing.save();
  return presentAssessment(existing.toObject());
}

export async function deleteSchemaTemplate(id: string): Promise<any> {
  const res = await DatabaseSchemaTemplate.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Schema template not found');
  return { deleted: true };
}

export async function createDataset(payload: any, userId: string): Promise<any> {
  const name = String(payload?.name || '').trim();
  if (!name) throw createHttpError(400, 'name is required');
  const engine = String(payload?.databaseEngine || 'sqlite').toLowerCase();
  if (!DB_ENGINES.includes(engine as any)) throw createHttpError(400, 'Unknown database engine');
  const tables = payload?.tables && typeof payload.tables === 'object' ? payload.tables : {};
  let rowCount = 0;
  for (const rows of Object.values(tables)) {
    if (!Array.isArray(rows)) throw createHttpError(400, 'Dataset tables must contain arrays of rows');
    if (rows.length > DB_LIMITS.maxDatasetRowsPerTable) throw createHttpError(400, `A table cannot contain more than ${DB_LIMITS.maxDatasetRowsPerTable} rows`);
    rowCount += rows.length;
  }
  const doc = await DatabaseDataset.create({
    name,
    description: String(payload?.description || ''),
    schemaTemplateId: payload?.schemaTemplateId || null,
    databaseEngine: engine,
    tables,
    rowCount,
    visibility: payload?.visibility === 'hidden' ? 'hidden' : 'public',
    version: 1,
    createdBy: userId,
    updatedBy: userId,
  });
  return doc.toObject();
}

export async function listDatasets(): Promise<any[]> {
  return DatabaseDataset.find({}).sort({ updatedAt: -1 }).lean();
}

export async function deleteDataset(id: string): Promise<any> {
  const res = await DatabaseDataset.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Dataset not found');
  return { deleted: true };
}
