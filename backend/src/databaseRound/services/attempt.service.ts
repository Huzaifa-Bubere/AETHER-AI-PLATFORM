import mongoose from 'mongoose';
import { DatabaseAssessment } from '../models/DatabaseAssessment';
import { DatabaseAttempt } from '../models/DatabaseAttempt';
import { DatabaseEvaluation } from '../models/DatabaseEvaluation';
import { DB_DEFAULT_EVALUATION_CONFIG, DB_LIMITS, assessmentTypeForCategory } from '../constants';
import { clone, createHttpError, normalizeSchema, validateSqlStatementSecurity, splitSqlStatements } from './utils';
import { executeSql, explainSql, validateSchemaDefinition } from './sqlEngine.service';
import {
  evaluateDatabaseSubmission,
  evaluateOptimization,
  evaluateQueryWriting,
  visualSchemaToSchema,
} from './evaluation.service';
import { sanitizeAssessmentForCandidate } from './assessment.service';
import { buildSchemaSql } from './utils';

function publicAttemptView(attempt: any): any {
  const assessment = attempt.snapshot?.assessment || {};
  return {
    id: String(attempt._id),
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    query: attempt.query || '',
    queryTabs: attempt.queryTabs || [],
    activeTabId: attempt.activeTabId || 'tab-1',
    queryHistory: attempt.queryHistory || [],
    executionHistory: attempt.executionHistory || [],
    visualSchema: attempt.visualSchema || { tables: [], relationships: [] },
    generatedDDL: attempt.generatedDDL || '',
    ddlEdited: Boolean(attempt.ddlEdited),
    explanation: attempt.explanation || '',
    hintReveals: attempt.hintReveals || [],
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    expiresAt: attempt.expiresAt,
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)),
    timeLimitSeconds: (assessment.durationMinutes || 60) * 60,
    timeSpentSeconds: attempt.timeSpentSeconds || 0,
    maxMarks: assessment.maxMarks || 100,
    maxAttempts: assessment.maxAttempts || 5,
    score: attempt.score,
    percentage: attempt.percentage,
    runCount: attempt.runCount || 0,
    evaluationId: attempt.evaluationId,
    assessment,
  };
}

function assertEditable(attempt: any): void {
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not editable');
  if (new Date() > new Date(attempt.expiresAt)) throw createHttpError(410, 'Attempt has expired');
}

function initialVisualSchema(assessment: any): any {
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  if (type !== 'DESIGN' && type !== 'NORMALIZATION') return { tables: [], relationships: [] };
  if (assessment.designConfig?.initialSchema?.tables?.length) return clone(assessment.designConfig.initialSchema);
  if (Array.isArray(assessment.normalizationConfig?.initialTables) && assessment.normalizationConfig.initialTables.length) {
    return {
      name: 'normalization_source',
      tables: assessment.normalizationConfig.initialTables.map((t: any, i: number) => ({
        id: `src-${i + 1}`,
        name: t.name || `table_${i + 1}`,
        columns: (t.columns || []).map((c: any, j: number) => ({
          id: `src-${i + 1}-c-${j + 1}`,
          name: typeof c === 'string' ? c : c.name,
          type: typeof c === 'string' ? 'TEXT' : (c.type || 'TEXT'),
          primaryKey: typeof c === 'object' && Boolean(c.primaryKey),
          notNull: typeof c === 'object' && Boolean(c.notNull),
          unique: typeof c === 'object' && Boolean(c.unique),
        })),
        x: 80 + (i % 2) * 300,
        y: 80 + Math.floor(i / 2) * 240,
      })),
      relationships: [],
    };
  }
  return { tables: [], relationships: [] };
}

export async function startAttempt(userId: string, assessmentId: string): Promise<any> {
  const assessment = await DatabaseAssessment.findById(assessmentId).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  if (assessment.availableFrom && new Date(assessment.availableFrom) > new Date()) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availableUntil && new Date(assessment.availableUntil) < new Date()) throw createHttpError(403, 'Assessment is no longer available');
  if (assessment.databaseEngine !== 'sqlite') {
    throw createHttpError(400, `Database engine ${assessment.databaseEngine} is not available in this execution environment`);
  }

  const existing = await DatabaseAttempt.findOne({ userId, assessmentId, status: 'IN_PROGRESS' }).sort({ createdAt: -1 });
  if (existing) return { attempt: publicAttemptView(existing.toObject()), resumed: true };

  const count = await DatabaseAttempt.countDocuments({ userId, assessmentId });
  if (count >= (assessment.maxAttempts || 5)) throw createHttpError(403, 'Attempt limit reached');

  const durationMinutes = assessment.durationMinutes || 60;
  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
  const starter = String(assessment.starterQuery || '');
  const tabs = [{ id: 'tab-1', name: 'Query 1', sql: starter }];
  const visualSchema = initialVisualSchema(assessment);
  const generatedDDL = (assessment.assessmentType === 'DESIGN' || assessment.assessmentType === 'NORMALIZATION') && visualSchema.tables?.length
    ? buildSchemaSql(visualSchemaToSchema(visualSchema), assessment.sqlDialect || assessment.databaseEngine || 'sqlite')
    : '';

  const doc = await DatabaseAttempt.create({
    userId,
    assessmentId,
    assessmentVersion: assessment.version || 1,
    attemptNumber: count + 1,
    status: 'IN_PROGRESS',
    query: starter,
    queryTabs: tabs,
    activeTabId: 'tab-1',
    visualSchema,
    generatedDDL,
    startedAt: new Date(),
    lastSavedAt: new Date(),
    expiresAt,
    snapshot: {
      // Candidate-safe snapshot. Hidden material lives only in evaluationAssessment and is never returned.
      assessment: sanitizeAssessmentForCandidate(assessment),
      evaluationAssessment: clone(assessment),
    },
  });

  return { attempt: publicAttemptView(doc.toObject()), resumed: false };
}

export async function getAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  return { attempt: publicAttemptView(attempt) };
}

export async function saveAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);

  if (payload.query !== undefined) {
    if (String(payload.query).length > DB_LIMITS.maxSqlLength) throw createHttpError(400, 'Query is too large');
    attempt.query = String(payload.query);
  }
  if (Array.isArray(payload.queryTabs)) {
    const tabs = payload.queryTabs.slice(0, DB_LIMITS.maxQueryTabs).map((t: any, i: number) => ({
      id: String(t?.id || `tab-${i + 1}`).slice(0, 80),
      name: String(t?.name || `Query ${i + 1}`).slice(0, 60),
      sql: String(t?.sql ?? '').slice(0, DB_LIMITS.maxSqlLength),
    }));
    attempt.queryTabs = tabs as any;
  }
  if (payload.activeTabId !== undefined) attempt.activeTabId = String(payload.activeTabId).slice(0, 80);
  if (payload.visualSchema !== undefined) attempt.visualSchema = payload.visualSchema;
  if (payload.generatedDDL !== undefined) {
    if (String(payload.generatedDDL).length > 500000) throw createHttpError(400, 'Generated DDL is too large');
    attempt.generatedDDL = String(payload.generatedDDL);
  }
  if (payload.ddlEdited !== undefined) attempt.ddlEdited = Boolean(payload.ddlEdited);
  if (payload.explanation !== undefined) attempt.explanation = String(payload.explanation).slice(0, 10000);
  attempt.lastSavedAt = new Date();
  attempt.timeSpentSeconds = Number(payload.timeSpentSeconds ?? attempt.timeSpentSeconds ?? 0);
  await attempt.save();
  return {
    savedAt: attempt.lastSavedAt.toISOString(),
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)),
  };
}

function assessmentFromAttempt(attempt: any): any {
  const raw = attempt.snapshot?.evaluationAssessment;
  if (!raw) throw createHttpError(500, 'Attempt snapshot is missing assessment configuration');
  return { ...raw, schema: raw.databaseSchema || raw.schema || {} };
}

function assertDatabaseAttempt(query: string): void {
  if (String(query).length > DB_LIMITS.maxSqlLength) throw createHttpError(400, 'Query is too large');
}

async function recordExecution(attempt: any, entry: any): Promise<void> {
  const history = [...((attempt.executionHistory as any[]) || []), entry].slice(-DB_LIMITS.maxExecutionHistory);
  attempt.executionHistory = history as any;
  await attempt.save();
}

export async function executeAttemptQuery(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = assessmentFromAttempt(attempt);
  const sql = String(payload.sql ?? attempt.query ?? '').trim();
  if (!sql) throw createHttpError(400, 'SQL query is required');
  assertDatabaseAttempt(sql);
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  const readOnly = type === 'QUERY' || type === 'OPTIMIZATION' ? true : Boolean(assessment.readOnly);
  validateSqlStatementSecurity(sql, { readOnly, allowedOperations: assessment.allowedOperations || ['SELECT'] });
  const maxRows = Math.min(DB_LIMITS.maxResultRows, Math.max(1, Number(assessment.evaluationConfig?.maxReturnedRows) || 100));
  const result = await executeSql({
    attemptId,
    engine: assessment.databaseEngine || 'sqlite',
    dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
    sql,
    schema: assessment.schema || {},
    dataset: assessment.initialDataset || {},
    readOnly,
    allowedOperations: assessment.allowedOperations || ['SELECT'],
    timeoutMs: Number(payload.timeoutMs) || assessment.evaluationConfig?.statementTimeoutMs || DB_LIMITS.defaultStatementTimeoutMs,
    maxRows,
  });

  const executedAt = new Date();
  const entry = {
    id: `exec-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    sql: sql.slice(0, 5000),
    status: result.success ? 'SUCCESS' : (result.timedOut ? 'TIMEOUT' : 'ERROR'),
    columns: result.columns,
    rowCount: result.rowCount,
    truncated: result.truncated,
    affectedRows: result.affectedRows,
    durationMs: result.durationMs,
    error: result.error || null,
    executedAt,
  };
  attempt.executionHistory = [...((attempt.executionHistory as any[]) || []), entry].slice(-DB_LIMITS.maxExecutionHistory) as any;
  attempt.queryHistory = [
    { id: entry.id, sql: sql.slice(0, 5000), status: entry.status, executedAt, durationMs: result.durationMs },
    ...((attempt.queryHistory as any[]) || []),
  ].slice(0, DB_LIMITS.maxExecutionHistory) as any;
  attempt.query = sql;
  attempt.runCount = (attempt.runCount || 0) + 1;
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return {
    id: entry.id,
    success: result.success,
    status: entry.status,
    columns: result.columns,
    rows: result.rows,
    rowCount: result.rowCount,
    truncated: result.truncated,
    maxRows,
    affectedRows: result.affectedRows,
    durationMs: result.durationMs,
    timedOut: result.timedOut,
    error: result.error || null,
    engineVersion: result.engineVersion,
  };
}

export async function validateAttemptQuery(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = assessmentFromAttempt(attempt);
  const sql = String(payload.sql ?? attempt.query ?? '').trim();
  if (!sql) throw createHttpError(400, 'SQL query is required');
  assertDatabaseAttempt(sql);
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  if (type === 'DESIGN' || type === 'NORMALIZATION') {
    throw createHttpError(400, 'Use schema validation for database design assessments');
  }
  const validation = type === 'OPTIMIZATION'
    ? await evaluateOptimization(assessment, sql, { runHidden: false, attemptId })
    : await evaluateQueryWriting(assessment, sql, { runHidden: false, attemptId });
  attempt.runCount = (attempt.runCount || 0) + 1;
  await attempt.save();
  return {
    publicTestResults: validation.publicTestResults,
    hiddenSummary: { total: 0, passed: 0, failed: 0 },
    queryStats: validation.queryStats,
    criterionScores: validation.criterionScores,
    suggestions: validation.suggestions,
    optimizationResult: validation.optimizationResult ? {
      before: validation.optimizationResult.before,
      after: validation.optimizationResult.after,
      equivalent: validation.optimizationResult.equivalent,
      timingMethod: validation.optimizationResult.timingMethod,
    } : null,
    note: 'Public validation only. Hidden tests run on final submission.',
  };
}

export async function explainAttemptQuery(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = assessmentFromAttempt(attempt);
  const sql = String(payload.sql ?? attempt.query ?? '').trim();
  if (!sql) throw createHttpError(400, 'SQL query is required');
  assertDatabaseAttempt(sql);
  const result = await explainSql({
    attemptId,
    engine: assessment.databaseEngine || 'sqlite',
    dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
    sql,
    schema: assessment.schema || {},
    dataset: assessment.initialDataset || {},
    timeoutMs: Number(payload.timeoutMs) || 3000,
  });
  if (!result.success) {
    return { success: false, error: result.error, plan: [], durationMs: result.durationMs, timedOut: result.timedOut };
  }
  const details = (result.plan || []).map((p) => p.detail);
  const fullScans = details.filter((d) => /^\s*SCAN\s+(?!SUBQUERY|CONSTANT)/i.test(d));
  const indexUses = details.filter((d) => /^\s*SEARCH\s+.*USING\s+(COVERING\s+)?INDEX/i.test(d));
  const indexedScans = details.filter((d) => /^\s*SCAN\s+.*USING\s+(COVERING\s+)?INDEX/i.test(d));
  const tempBTrees = details.filter((d) => /TEMP\s+B-TREE/i.test(d));
  return {
    success: true,
    plan: result.plan || [],
    analysis: {
      fullScans: fullScans.length,
      fullScanDetails: fullScans,
      indexUses: indexUses.length,
      indexUseDetails: indexUses,
      indexedScans: indexedScans.length,
      temporaryBTrees: tempBTrees.length,
      note: 'SQLite EXPLAIN QUERY PLAN for this isolated database. No query is run by EXPLAIN QUERY PLAN.',
    },
    durationMs: result.durationMs,
  };
}

export async function validateAttemptSchema(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = assessmentFromAttempt(attempt);
  const visual = payload.visualSchema ?? attempt.visualSchema ?? { tables: [], relationships: [] };
  const schema = visualSchemaToSchema(visual);
  const validation = validateSchemaDefinition(schema);
  const ddl = String(payload.ddl ?? buildSchemaSql(schema, assessment.sqlDialect || assessment.databaseEngine || 'sqlite'));
  let ddlExecution: any = null;
  if (validation.valid && schema.tables.length) {
    const result = await executeSql({
      attemptId,
      engine: assessment.databaseEngine || 'sqlite',
      dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
      sql: ddl,
      schema: {},
      dataset: {},
      readOnly: false,
      allowedOperations: ['CREATE', 'INDEX', 'ALTER', 'SELECT', 'TRANSACTION'],
      timeoutMs: 3000,
      maxRows: 10,
      collectSchema: true,
    });
    ddlExecution = { success: result.success, error: result.error || null, durationMs: result.durationMs, schema: result.schema || [] };
    if (!result.success) validation.errors.push(`DDL execution failed: ${result.error}`);
  }
  return {
    valid: validation.valid && Boolean(ddlExecution?.success !== false),
    errors: validation.errors,
    warnings: validation.warnings,
    schema,
    ddl,
    ddlExecution,
  };
}

export async function executeAttemptSchema(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = assessmentFromAttempt(attempt);
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  if (type !== 'DESIGN' && type !== 'NORMALIZATION') throw createHttpError(400, 'Schema execution is only available for database design assessments');
  const ddl = String(payload.ddl ?? payload.sql ?? '').trim();
  if (!ddl) throw createHttpError(400, 'DDL is required');
  if (ddl.length > 500000) throw createHttpError(400, 'DDL is too large');
  const allowed = Array.from(new Set([...(assessment.allowedOperations || []), 'CREATE', 'INDEX', 'ALTER', 'SELECT', 'TRANSACTION']));
  validateSqlStatementSecurity(ddl, { readOnly: false, allowedOperations: allowed });
  const result = await executeSql({
    attemptId,
    engine: assessment.databaseEngine || 'sqlite',
    dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
    sql: ddl,
    schema: {},
    dataset: {},
    readOnly: false,
    allowedOperations: allowed,
    timeoutMs: Number(payload.timeoutMs) || assessment.evaluationConfig?.statementTimeoutMs || 3000,
    maxRows: 100,
    collectSchema: true,
  });
  const entry = {
    id: `schema-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    sql: '-- Schema DDL execution --\n' + ddl.slice(0, 5000),
    status: result.success ? 'SUCCESS' : (result.timedOut ? 'TIMEOUT' : 'ERROR'),
    columns: result.columns,
    rowCount: result.rowCount,
    truncated: result.truncated,
    affectedRows: result.affectedRows,
    durationMs: result.durationMs,
    error: result.error || null,
    executedAt: new Date(),
  };
  attempt.executionHistory = [...((attempt.executionHistory as any[]) || []), entry].slice(-DB_LIMITS.maxExecutionHistory) as any;
  attempt.queryHistory = [
    { id: entry.id, sql: entry.sql.slice(0, 5000), status: entry.status, executedAt: entry.executedAt, durationMs: result.durationMs },
    ...((attempt.queryHistory as any[]) || []),
  ].slice(0, DB_LIMITS.maxExecutionHistory) as any;
  attempt.generatedDDL = ddl;
  attempt.runCount = (attempt.runCount || 0) + 1;
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return {
    id: entry.id,
    success: result.success,
    status: entry.status,
    error: result.error || null,
    durationMs: result.durationMs,
    timedOut: result.timedOut,
    schema: result.schema || [],
    affectedRows: result.affectedRows,
  };
}

export async function revealAttemptHint(userId: string, attemptId: string, hintId: string): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const assessment = attempt.snapshot?.assessment || {};
  const hints = Array.isArray(assessment.hints) ? assessment.hints : [];
  const hint = hints.find((h: any) => String(h.id) === String(hintId));
  if (!hint) throw createHttpError(404, 'Hint not found');
  if (hint.postSubmissionOnly) throw createHttpError(403, 'This hint is available after submission only');
  const existing = (attempt.hintReveals || []).find((h: any) => String(h.hintId) === String(hintId));
  if (!existing) {
    attempt.hintReveals = [...((attempt.hintReveals as any[]) || []), { hintId: String(hintId), penalty: Number(hint.penalty) || 0, revealedAt: new Date() }] as any;
    await attempt.save();
  }
  return { hint: { id: hint.id, text: hint.text, penalty: Number(hint.penalty) || 0 }, revealedAt: new Date() };
}

export async function submitAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt already submitted');
  if (payload.query !== undefined) attempt.query = String(payload.query).slice(0, DB_LIMITS.maxSqlLength);
  if (Array.isArray(payload.queryTabs)) {
    attempt.queryTabs = payload.queryTabs.slice(0, DB_LIMITS.maxQueryTabs).map((t: any, i: number) => ({
      id: String(t?.id || `tab-${i + 1}`),
      name: String(t?.name || `Query ${i + 1}`),
      sql: String(t?.sql ?? '').slice(0, DB_LIMITS.maxSqlLength),
    })) as any;
  }
  if (payload.visualSchema !== undefined) attempt.visualSchema = payload.visualSchema;
  if (payload.generatedDDL !== undefined) attempt.generatedDDL = String(payload.generatedDDL).slice(0, 500000);
  if (payload.ddlEdited !== undefined) attempt.ddlEdited = Boolean(payload.ddlEdited);
  if (payload.explanation !== undefined) attempt.explanation = String(payload.explanation).slice(0, 10000);
  const elapsed = Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000);
  attempt.timeSpentSeconds = payload.timeSpentSeconds !== undefined ? Math.max(0, Number(payload.timeSpentSeconds) || 0) : elapsed;
  attempt.submittedAt = new Date();
  attempt.lastSavedAt = new Date();
  attempt.status = 'SUBMITTED';
  await attempt.save();

  const assessment = assessmentFromAttempt(attempt);
  const attemptObj = attempt.toObject();
  const evaluation = await evaluateDatabaseSubmission({ assessment, attempt: attemptObj });

  const evalDoc = await DatabaseEvaluation.create({
    attemptId: String(attempt._id),
    userId,
    assessmentId: String(attempt.assessmentId),
    assessmentVersion: attempt.assessmentVersion,
    category: assessment.category,
    assessmentType: evaluation.assessmentType,
    evaluationVersion: evaluation.evaluationVersion,
    testResults: evaluation.testResults || [],
    publicTestResults: evaluation.publicTestResults || [],
    hiddenSummary: evaluation.hiddenSummary || {},
    criterionScores: evaluation.criterionScores || [],
    passedCriteria: evaluation.passedCriteria || [],
    failedCriteria: evaluation.failedCriteria || [],
    suggestions: evaluation.suggestions || [],
    queryStats: evaluation.queryStats || {},
    optimizationResult: evaluation.optimizationResult || null,
    designResult: evaluation.designResult || null,
    normalizationResult: evaluation.normalizationResult || null,
    aiFeedback: evaluation.aiFeedback || null,
    finalScore: evaluation.finalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    evaluatedAt: new Date(),
  });

  attempt.status = 'EVALUATED';
  attempt.score = evaluation.finalScore;
  attempt.percentage = evaluation.percentage;
  attempt.evaluationId = String(evalDoc._id);
  await attempt.save();

  return getResult(userId, String(attempt._id));
}

function redactEvaluationForCandidate(evaluation: any): any {
  if (!evaluation) return null;
  const out = clone(evaluation);
  let hiddenIndex = 0;
  out.testResults = (out.testResults || []).map((t: any) => {
    if (t.visibility !== 'hidden') return t;
    hiddenIndex += 1;
    return {
      testId: `hidden-${hiddenIndex}`,
      name: `Hidden test ${hiddenIndex}`,
      visibility: 'hidden',
      passed: Boolean(t.passed),
      marks: t.marks,
      maxMarks: t.maxMarks,
      message: t.passed ? 'Hidden test passed.' : 'Hidden test failed.',
      durationMs: t.durationMs,
    };
  });
  if (out.designResult) {
    out.designResult.entitiesMissing = (out.designResult.entitiesMissing || []).filter((x: string) => !/\(hidden structural rule\)/.test(x));
    out.designResult.attributesMissing = (out.designResult.attributesMissing || []).filter((x: string) => !/\(hidden structural rule\)/.test(x));
    out.designResult.entitiesFound = (out.designResult.entitiesFound || []).filter((x: string) => !/\(hidden structural rule\)/.test(x));
    out.designResult.attributesFound = (out.designResult.attributesFound || []).filter((x: string) => !/\(hidden structural rule\)/.test(x));
    delete out.designResult.hiddenRules;
  }
  return out;
}

export async function getResult(userId: string, attemptId: string): Promise<any> {
  const attempt = await DatabaseAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const evaluation = await DatabaseEvaluation.findOne({ attemptId }).lean();
  const assessment = attempt.snapshot?.assessment || {};
  const attemptNumbers = await DatabaseAttempt.countDocuments({ userId, assessmentId: attempt.assessmentId });
  return {
    attemptId: String(attempt._id),
    assessmentId: String(attempt.assessmentId),
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    totalAttempts: attemptNumbers,
    status: attempt.status,
    assessment: {
      _id: String(assessment._id || attempt.assessmentId),
      title: assessment.title || '',
      description: assessment.description || '',
      category: assessment.category || '',
      assessmentType: assessment.assessmentType || '',
      difficulty: assessment.difficulty || '',
      databaseEngine: assessment.databaseEngine || '',
      sqlDialect: assessment.sqlDialect || '',
      maxMarks: assessment.maxMarks || 100,
      durationMinutes: assessment.durationMinutes || 60,
    },
    score: attempt.score,
    maxMarks: assessment.maxMarks || 100,
    percentage: attempt.percentage,
    passed: evaluation?.passed || false,
    timeTakenSeconds: attempt.timeSpentSeconds || 0,
    submittedAt: attempt.submittedAt,
    startedAt: attempt.startedAt,
    queriesExecuted: attempt.runCount || 0,
    query: attempt.query || '',
    queryTabs: attempt.queryTabs || [],
    queryHistory: attempt.queryHistory || [],
    executionHistory: (attempt.executionHistory || []).slice(-20),
    visualSchema: attempt.visualSchema || { tables: [], relationships: [] },
    generatedDDL: attempt.generatedDDL || '',
    explanation: attempt.explanation || '',
    evaluation: redactEvaluationForCandidate(evaluation ? {
      evaluationVersion: evaluation.evaluationVersion,
      evaluationEngineVersion: evaluation.evaluationVersion,
      category: evaluation.category,
      assessmentType: evaluation.assessmentType,
      testResults: evaluation.testResults,
      publicTestResults: evaluation.publicTestResults,
      hiddenSummary: evaluation.hiddenSummary,
      criterionScores: evaluation.criterionScores,
      passedCriteria: evaluation.passedCriteria,
      failedCriteria: evaluation.failedCriteria,
      suggestions: evaluation.suggestions,
      queryStats: evaluation.queryStats,
      optimizationResult: evaluation.optimizationResult,
      designResult: evaluation.designResult,
      normalizationResult: evaluation.normalizationResult,
      aiFeedback: evaluation.aiFeedback,
      finalScore: evaluation.finalScore,
      maxMarks: evaluation.maxMarks,
      percentage: evaluation.percentage,
      passed: evaluation.passed,
      evaluatedAt: evaluation.evaluatedAt,
    } : null),
  };
}

export async function getHistory(userId: string, limit = 30): Promise<any> {
  const attempts = await DatabaseAttempt.find({ userId }).sort({ createdAt: -1 }).limit(Math.min(100, Math.max(1, limit))).lean();
  return {
    attempts: attempts.map((a: any) => ({
      attemptId: String(a._id),
      assessmentId: String(a.assessmentId),
      title: a.snapshot?.assessment?.title || '',
      category: a.snapshot?.assessment?.category || '',
      assessmentType: a.snapshot?.assessment?.assessmentType || '',
      databaseEngine: a.snapshot?.assessment?.databaseEngine || '',
      sqlDialect: a.snapshot?.assessment?.sqlDialect || '',
      status: a.status,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      score: a.score,
      maxMarks: a.snapshot?.assessment?.maxMarks || 100,
      percentage: a.percentage,
      timeSpentSeconds: a.timeSpentSeconds || 0,
    })),
    statistics: {
      totalAttempts: attempts.length,
      completedAttempts: attempts.filter((a: any) => a.status === 'EVALUATED').length,
    },
  };
}

// ---- Admin attempt and analytics views ----

export async function listAdminAttempts(params: any = {}): Promise<any> {
  const q: any = {};
  if (params.userId) q.userId = params.userId;
  if (params.assessmentId) q.assessmentId = params.assessmentId;
  if (params.status) q.status = params.status;
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
  const total = await DatabaseAttempt.countDocuments(q);
  const attempts = await DatabaseAttempt.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
  return {
    attempts: attempts.map((a: any) => ({
      _id: String(a._id),
      userId: a.userId,
      assessmentId: String(a.assessmentId),
      assessmentVersion: a.assessmentVersion,
      attemptNumber: a.attemptNumber,
      title: a.snapshot?.assessment?.title || '',
      category: a.snapshot?.assessment?.category || '',
      status: a.status,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      score: a.score,
      maxMarks: a.snapshot?.assessment?.maxMarks || 100,
      percentage: a.percentage,
      timeSpentSeconds: a.timeSpentSeconds || 0,
      runCount: a.runCount || 0,
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getAdminAttempt(id: string): Promise<any> {
  const attempt = await DatabaseAttempt.findById(id).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const evaluation = await DatabaseEvaluation.findOne({ attemptId: id }).lean();
  return {
    attempt: {
      id: String(attempt._id),
      userId: attempt.userId,
      assessmentId: String(attempt.assessmentId),
      assessmentVersion: attempt.assessmentVersion,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      query: attempt.query || '',
      queryTabs: attempt.queryTabs || [],
      visualSchema: attempt.visualSchema || {},
      generatedDDL: attempt.generatedDDL || '',
      explanation: attempt.explanation || '',
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      timeSpentSeconds: attempt.timeSpentSeconds || 0,
      runCount: attempt.runCount || 0,
      score: attempt.score,
      percentage: attempt.percentage,
      assessment: attempt.snapshot?.assessment || {},
      hiddenTestsAvailable: Array.isArray(attempt.snapshot?.evaluationAssessment?.testConfig?.hiddenTests),
    },
    evaluation,
  };
}

export async function getAdminAnalytics(): Promise<any> {
  const [totalAssessments, publishedAssessments, assessments, attempts, evaluations] = await Promise.all([
    DatabaseAssessment.countDocuments(),
    DatabaseAssessment.countDocuments({ status: 'PUBLISHED' }),
    DatabaseAssessment.find({}).select('title category assessmentType difficulty databaseEngine sqlDialect maxMarks').lean(),
    DatabaseAttempt.find({}).select('userId assessmentId status score percentage timeSpentSeconds runCount snapshot.assessment.title snapshot.assessment.category snapshot.assessment.assessmentType snapshot.assessment.databaseEngine snapshot.assessment.sqlDialect').lean(),
    DatabaseEvaluation.find({}).select('attemptId testResults criteriaScores criterionScores suggestions queryStats finalScore percentage designResult optimizationResult normalizationResult category assessmentType').lean(),
  ]);
  const assessmentById = new Map<string, any>(assessments.map((a: any) => [String(a._id), a]));
  const totalAttempts = attempts.length;
  const completed = attempts.filter((a: any) => a.status === 'EVALUATED');
  const scored = completed.filter((a: any) => typeof a.score === 'number');
  const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const execTimes: number[] = [];
  const failedTests: Record<string, { name: string; failed: number; total: number }> = {};
  const mistakeCounts: Record<string, number> = {};
  for (const ev of evaluations as any[]) {
    if (typeof ev.queryStats?.averageExecutionMs === 'number') execTimes.push(ev.queryStats.averageExecutionMs);
    for (const t of ev.testResults || []) {
      const key = String(t.testId || t.name || 'unknown');
      if (!failedTests[key]) failedTests[key] = { name: String(t.name || key), failed: 0, total: 0 };
      failedTests[key].total += 1;
      if (!t.passed) failedTests[key].failed += 1;
    }
    for (const s of ev.suggestions || []) {
      const key = String(s).slice(0, 180);
      mistakeCounts[key] = (mistakeCounts[key] || 0) + 1;
    }
  }
  const groupPerformance = (keyFn: (a: any) => string[]) => {
    const groups: Record<string, { attempts: number; completed: number; percentages: number[]; scores: number[] }> = {};
    for (const a of attempts as any[]) {
      const meta = assessmentById.get(String(a.assessmentId)) || a.snapshot?.assessment || {};
      for (const key of keyFn(meta)) {
        if (!groups[key]) groups[key] = { attempts: 0, completed: 0, percentages: [], scores: [] };
        groups[key].attempts += 1;
        if (a.status === 'EVALUATED') {
          groups[key].completed += 1;
          if (typeof a.percentage === 'number') groups[key].percentages.push(a.percentage);
          if (typeof a.score === 'number') groups[key].scores.push(a.score);
        }
      }
    }
    return Object.entries(groups).map(([key, v]) => ({
      key,
      attempts: v.attempts,
      completed: v.completed,
      completionRate: v.attempts ? v.completed / v.attempts : null,
      averagePercentage: avg(v.percentages),
      averageScore: avg(v.scores),
    }));
  };
  const byUser: Record<string, { attempts: number; completed: number; scores: number[]; percentages: number[]; bestScore: number | null; bestPercentage: number | null }> = {};
  for (const a of attempts as any[]) {
    if (!byUser[a.userId]) byUser[a.userId] = { attempts: 0, completed: 0, scores: [], percentages: [], bestScore: null, bestPercentage: null };
    byUser[a.userId].attempts += 1;
    if (a.status === 'EVALUATED') {
      byUser[a.userId].completed += 1;
      if (typeof a.score === 'number') {
        byUser[a.userId].scores.push(a.score);
        byUser[a.userId].bestScore = Math.max(byUser[a.userId].bestScore ?? 0, a.score);
      }
      if (typeof a.percentage === 'number') {
        byUser[a.userId].percentages.push(a.percentage);
        byUser[a.userId].bestPercentage = Math.max(byUser[a.userId].bestPercentage ?? 0, a.percentage);
      }
    }
  }
  const typePerf: Record<string, { attempts: number; completed: number; percentages: number[] }> = {};
  for (const a of attempts as any[]) {
    const meta = assessmentById.get(String(a.assessmentId)) || a.snapshot?.assessment || {};
    const type = String(meta.assessmentType || 'QUERY');
    if (!typePerf[type]) typePerf[type] = { attempts: 0, completed: 0, percentages: [] };
    typePerf[type].attempts += 1;
    if (a.status === 'EVALUATED') {
      typePerf[type].completed += 1;
      if (typeof a.percentage === 'number') typePerf[type].percentages.push(a.percentage);
    }
  }
  return {
    totals: {
      totalAssessments,
      publishedAssessments,
      totalAttempts,
      completedAttempts: completed.length,
      completionRate: totalAttempts ? completed.length / totalAttempts : null,
      averageScore: avg(scored.map((a: any) => Number(a.score))),
      averagePercentage: avg(completed.filter((a: any) => typeof a.percentage === 'number').map((a: any) => a.percentage)),
      averageTimeSeconds: avg(completed.map((a: any) => Number(a.timeSpentSeconds || 0))),
      averageQueryExecutionMs: avg(execTimes),
    },
    mostFailedQuestions: Object.entries(failedTests)
      .map(([testId, v]) => ({ testId, name: v.name, failed: v.failed, total: v.total, failRate: v.total ? v.failed / v.total : null }))
      .filter((x) => x.failed > 0)
      .sort((a, b) => b.failed - a.failed)
      .slice(0, 15),
    mostCommonSqlMistakes: Object.entries(mistakeCounts)
      .map(([mistake, count]) => ({ mistake, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15),
    categoryPerformance: groupPerformance((a) => [String(a.category || 'Unknown')]),
    dialectPerformance: groupPerformance((a) => [String(a.sqlDialect || a.databaseEngine || 'Unknown')]),
    assessmentTypePerformance: Object.entries(typePerf).map(([type, v]) => ({
      assessmentType: type,
      attempts: v.attempts,
      completed: v.completed,
      averagePercentage: avg(v.percentages),
      completionRate: v.attempts ? v.completed / v.attempts : null,
    })),
    designPerformance: Object.entries(typePerf).filter(([t]) => t === 'DESIGN' || t === 'NORMALIZATION').map(([type, v]) => ({ assessmentType: type, attempts: v.attempts, completed: v.completed, averagePercentage: avg(v.percentages) })),
    optimizationPerformance: Object.entries(typePerf).filter(([t]) => t === 'OPTIMIZATION').map(([type, v]) => ({ assessmentType: type, attempts: v.attempts, completed: v.completed, averagePercentage: avg(v.percentages) })),
    userPerformance: Object.entries(byUser).map(([userId, v]) => ({
      userId,
      attempts: v.attempts,
      completed: v.completed,
      bestScore: v.bestScore,
      bestPercentage: v.bestPercentage,
      averageScore: avg(v.scores),
      averagePercentage: avg(v.percentages),
    })),
  };
}
