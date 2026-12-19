import { executeSql, explainSql, validateSchemaDefinition } from './sqlEngine.service';
import {
  DB_DEFAULT_EVALUATION_CONFIG,
  DB_EVALUATION_ENGINE_VERSION,
  assessmentTypeForCategory,
  defaultCriteriaForType,
} from '../constants';
import { buildSchemaSql, clone, createHttpError, normalizeDatasetRows, normalizeSchema, pct, statementKind } from './utils';
import { generateJson } from '../../services/ai/provider';
import logger from '../../utils/logger';

export interface TestComparisonOptions {
  ordered?: boolean;
  columnNames?: boolean;
  numericTolerance?: number;
  nullsEqual?: boolean;
  caseSensitive?: boolean;
}

export interface QueryResultShape {
  columns: string[];
  rows: any[][];
}

function normalizeValue(value: any): any {
  if (value === undefined) return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  return value;
}

function valueEquals(a: any, b: any, options: TestComparisonOptions): boolean {
  a = normalizeValue(a);
  b = normalizeValue(b);
  if (a === null || b === null) {
    if (a === null && b === null) return options.nullsEqual !== false;
    return false;
  }
  const tolerance = Number(options.numericTolerance || 0);
  const aNum = typeof a === 'number' ? a : (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a)) ? Number(a) : null);
  const bNum = typeof b === 'number' ? b : (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b)) ? Number(b) : null);
  if (aNum !== null && bNum !== null && (typeof a === 'number' || typeof b === 'number')) {
    return Math.abs(aNum - bNum) <= tolerance + 1e-9;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return Boolean(a) === Boolean(b);
  const aText = String(a);
  const bText = String(b);
  if (options.caseSensitive === false) return aText.toLowerCase() === bText.toLowerCase();
  return aText === bText;
}

function rowEquals(a: any[], b: any[], options: TestComparisonOptions): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!valueEquals(a[i], b[i], options)) return false;
  }
  return true;
}

export interface ComparisonResult {
  passed: boolean;
  columnsMatch: boolean;
  rowsMatch: boolean;
  orderMatch: boolean;
  rowCountMatch: boolean;
  message: string;
  expectedRowCount: number;
  actualRowCount: number;
}

export function compareQueryResults(actual: QueryResultShape, expected: QueryResultShape, rawOptions: TestComparisonOptions = {}): ComparisonResult {
  const options: TestComparisonOptions = {
    ordered: false,
    columnNames: true,
    numericTolerance: 0,
    nullsEqual: true,
    caseSensitive: true,
    ...rawOptions,
  };
  const actualColumns = (actual.columns || []).map((c) => String(c).trim());
  const expectedColumns = (expected.columns || []).map((c) => String(c).trim());
  const actualRows = (actual.rows || []).map((r) => r.map(normalizeValue));
  const expectedRows = (expected.rows || []).map((r) => r.map(normalizeValue));

  let columnsMatch = actualRows.every((r) => r.length === actualColumns.length) && actualColumns.length === expectedColumns.length;
  if (options.columnNames !== false && expectedColumns.length > 0) {
    const aCols = actualColumns.map((c) => (options.caseSensitive === false ? c.toLowerCase() : c));
    const eCols = expectedColumns.map((c) => (options.caseSensitive === false ? c.toLowerCase() : c));
    columnsMatch = aCols.length === eCols.length && aCols.every((c, i) => c === eCols[i]);
  }
  const rowCountMatch = actualRows.length === expectedRows.length;
  let orderMatch = false;
  let rowsMatch = false;

  const compareOrdered = () => {
    if (!rowCountMatch) return false;
    return actualRows.every((row, i) => rowEquals(row, expectedRows[i], options));
  };
  const compareUnordered = () => {
    if (!rowCountMatch) return false;
    const used = new Array(expectedRows.length).fill(false);
    for (const row of actualRows) {
      let found = false;
      for (let i = 0; i < expectedRows.length; i += 1) {
        if (!used[i] && rowEquals(row, expectedRows[i], options)) {
          used[i] = true;
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  };

  if (options.ordered) {
    orderMatch = compareOrdered();
    rowsMatch = orderMatch;
  } else {
    orderMatch = compareOrdered();
    rowsMatch = compareUnordered();
  }
  const passed = columnsMatch && rowsMatch;
  let message = 'Result matches the expected output.';
  if (!columnsMatch) message = `Output columns do not match. Expected ${expectedColumns.length} column(s), received ${actualColumns.length}.`;
  else if (!rowCountMatch) message = `Row count mismatch. Expected ${expectedRows.length} row(s), received ${actualRows.length}.`;
  else if (!rowsMatch) message = 'Row values do not match the expected output.';
  return { passed, columnsMatch, rowsMatch, orderMatch, rowCountMatch, message, expectedRowCount: expectedRows.length, actualRowCount: actualRows.length };
}

function mergeDatasets(base: any, override: any): any {
  const baseRows = normalizeDatasetRows(base);
  const overrideRows = normalizeDatasetRows(override);
  const merged: Record<string, any[]> = { ...baseRows };
  for (const [table, rows] of Object.entries(overrideRows)) merged[table] = rows;
  return merged;
}

function quoteIdentSafe(name: string): string {
  const safe = String(name || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(safe)) throw createHttpError(400, `Invalid identifier: ${safe}`);
  return `"${safe}"`;
}

export async function runSingleTest(assessment: any, sql: string, test: any, baseDataset: any): Promise<ComparisonResult & { error?: string; durationMs: number; columns: string[]; rows: any[][] }> {
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  const readOnly = type === 'QUERY' || type === 'OPTIMIZATION' ? true : Boolean(assessment.readOnly);
  const allowedOperations = assessment.allowedOperations || ['SELECT'];
  const dataset = test?.dataset ? mergeDatasets(baseDataset, test.dataset) : baseDataset;
  const execution = await executeSql({
    engine: assessment.databaseEngine || 'sqlite',
    dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
    sql,
    schema: assessment.schema || {},
    dataset,
    setupSql: test?.setupSql || '',
    readOnly,
    allowedOperations,
    timeoutMs: test?.timeoutMs || assessment.evaluationConfig?.statementTimeoutMs || 3000,
    maxRows: 500,
    attemptId: test?.attemptId,
  });
  if (!execution.success) {
    return {
      passed: false, columnsMatch: false, rowsMatch: false, orderMatch: false, rowCountMatch: false,
      message: execution.error || 'Query execution failed', expectedRowCount: 0, actualRowCount: 0,
      error: execution.error, durationMs: execution.durationMs, columns: [], rows: [],
    };
  }
  let expected: QueryResultShape;
  if (test?.expected) {
    expected = { columns: test.expected.columns || [], rows: test.expected.rows || [] };
  } else if (test?.expectedSql) {
    const expectedRun = await executeSql({
      engine: assessment.databaseEngine || 'sqlite',
      dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
      sql: test.expectedSql,
      schema: assessment.schema || {},
      dataset,
      setupSql: test?.setupSql || '',
      readOnly,
      allowedOperations,
      timeoutMs: test?.timeoutMs || 3000,
      maxRows: 500,
    });
    if (!expectedRun.success) {
      return {
        passed: false, columnsMatch: false, rowsMatch: false, orderMatch: false, rowCountMatch: false,
        message: `Reference query failed: ${expectedRun.error || 'unknown error'}`, expectedRowCount: 0, actualRowCount: execution.rowCount,
        error: 'Reference query failed', durationMs: execution.durationMs, columns: execution.columns, rows: execution.rows,
      };
    }
    expected = { columns: expectedRun.columns, rows: expectedRun.rows };
  } else {
    throw createHttpError(400, `Test ${test?.id || test?.name || ''} has no expected output`);
  }
  const comparisonOptions = {
    ...(assessment.evaluationConfig?.comparison || {}),
    ...(test.comparison || {}),
  };
  const result = compareQueryResults({ columns: execution.columns, rows: execution.rows }, expected, comparisonOptions);
  return { ...result, durationMs: execution.durationMs, columns: execution.columns, rows: execution.rows };
}

function queryQualityFraction(sql: string, syntaxValid: boolean, allPassed: boolean): number {
  if (!syntaxValid) return 0;
  let score = 0.45;
  if (!/\bSELECT\s+\*/i.test(sql)) score += 0.15;
  if (/\b(FROM|JOIN)\b/i.test(sql)) score += 0.1;
  if (allPassed) score += 0.3;
  return Math.min(1, score);
}

function buildPublicAndHiddenTests(assessment: any): { publicTests: any[]; hiddenTests: any[] } {
  const publicTests = Array.isArray(assessment.testConfig?.publicTests) ? assessment.testConfig.publicTests : [];
  const hiddenTests = Array.isArray(assessment.testConfig?.hiddenTests) ? assessment.testConfig.hiddenTests : [];
  return { publicTests, hiddenTests };
}

function evaluateTestsForMarks(tests: any[], results: any[]): number {
  const totalMarks = tests.reduce((sum, t) => sum + Math.max(0, Number(t.marks ?? t.maxMarks ?? 1)), 0);
  if (totalMarks <= 0) return 0;
  let earned = 0;
  for (let i = 0; i < tests.length; i += 1) {
    if (results[i]?.passed) earned += Math.max(0, Number(tests[i].marks ?? tests[i].maxMarks ?? 1));
  }
  return earned / totalMarks;
}

function publicTestResultShape(test: any, result: any): any {
  return {
    testId: String(test.id || test.testId || test.name || 'test'),
    name: String(test.name || test.id || 'Test'),
    visibility: 'public',
    passed: Boolean(result.passed),
    marks: result.passed ? Number(test.marks ?? test.maxMarks ?? 1) : 0,
    maxMarks: Number(test.marks ?? test.maxMarks ?? 1),
    message: result.message,
    columnsMatch: result.columnsMatch,
    rowsMatch: result.rowsMatch,
    orderMatch: result.orderMatch,
    expectedRowCount: result.expectedRowCount,
    actualRowCount: result.actualRowCount,
    durationMs: result.durationMs,
    expected: test.expected || undefined,
    actual: { columns: result.columns || [], rows: result.rows || [] },
  };
}

function hiddenTestResultShape(test: any, result: any): any {
  // Never persist hidden expected outputs or datasets in candidate-visible results.
  return {
    testId: String(test.id || test.testId || test.name || 'hidden-test'),
    name: String(test.name || 'Hidden test'),
    visibility: 'hidden',
    passed: Boolean(result.passed),
    marks: result.passed ? Number(test.marks ?? test.maxMarks ?? 1) : 0,
    maxMarks: Number(test.marks ?? test.marks ?? test.maxMarks ?? 1),
    message: result.passed ? 'Hidden test passed.' : 'Hidden test failed.',
    durationMs: result.durationMs,
  };
}

function criteriaScoring(criteria: any[], metrics: Record<string, number>, fallbackFraction: number): any[] {
  const list = Array.isArray(criteria) && criteria.length ? criteria : [];
  return list.map((criterion: any) => {
    const maxMarks = Math.max(0, Number(criterion.maxMarks || 0));
    const metricKey = String(criterion.key || '');
    const fraction = metrics[metricKey] !== undefined ? Math.max(0, Math.min(1, metrics[metricKey])) : fallbackFraction;
    const score = Math.round(maxMarks * fraction * 100) / 100;
    return {
      key: metricKey,
      label: String(criterion.label || metricKey),
      score,
      maxMarks,
      passed: score >= maxMarks * 0.6,
      details: `Scored ${score}/${maxMarks} (${Math.round(fraction * 100)}%).`,
    };
  });
}

function summaryFromCriteria(criteriaScores: any[], maxMarks: number, passingPercentage: number) {
  const score = Math.round(criteriaScores.reduce((sum, c) => sum + Number(c.score || 0), 0) * 100) / 100;
  const totalMax = criteriaScores.reduce((sum, c) => sum + Number(c.maxMarks || 0), 0) || maxMarks;
  const percentage = pct(score, totalMax);
  return {
    finalScore: score,
    maxMarks: totalMax,
    percentage,
    passed: percentage >= passingPercentage,
    passedCriteria: criteriaScores.filter((c) => c.passed),
    failedCriteria: criteriaScores.filter((c) => !c.passed),
  };
}

function analyzePlan(plan: Array<{ detail: string }> | null, requiredIndexes: string[] = []) {
  const details = (plan || []).map((p) => String(p.detail || ''));
  const joined = details.join('\n');
  // SQLite reports a full scan as "SCAN table ...", even when it walks an index.
  // An efficient lookup is "SEARCH table USING INDEX ...".
  const fullScans = details.filter((d) => /^\s*SCAN\s+(?!SUBQUERY|CONSTANT)/i.test(d));
  const indexUses = details.filter((d) => /^\s*SEARCH\s+.*USING\s+(COVERING\s+)?INDEX/i.test(d));
  const indexedScans = details.filter((d) => /^\s*SCAN\s+.*USING\s+(COVERING\s+)?INDEX/i.test(d));
  const tempBtree = details.filter((d) => /TEMP\s+B-TREE/i.test(d));
  const missingIndexes = requiredIndexes.filter((idx) => !joined.toLowerCase().includes(String(idx).toLowerCase()));
  const planFraction = Math.max(0, Math.min(1, 0.85 + (indexUses.length ? 0.15 : 0) - fullScans.length * 0.3 - tempBtree.length * 0.15));
  let indexFraction = indexUses.length ? 1 : (indexedScans.length ? 0.5 : (fullScans.length ? 0.25 : 0.8));
  if (requiredIndexes.length) {
    let found = 0;
    for (const idx of requiredIndexes) {
      const name = String(idx).toLowerCase();
      if (indexUses.some((d) => d.toLowerCase().includes(name))) found += 1;
      else if (joined.toLowerCase().includes(name)) found += 0.5;
    }
    indexFraction = found / requiredIndexes.length;
  }
  return {
    details,
    fullScans: fullScans.length,
    fullScanDetails: fullScans,
    indexUses: indexUses.length,
    indexUseDetails: indexUses,
    indexedScans: indexedScans.length,
    temporaryBTrees: tempBtree.length,
    requiredIndexes,
    missingIndexes,
    planFraction,
    indexFraction,
  };
}

async function measureQuery(assessment: any, sql: string, dataset: any, runs = 3): Promise<number | null> {
  const durations: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const res = await executeSql({
      engine: assessment.databaseEngine || 'sqlite',
      dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
      sql,
      schema: assessment.schema || {},
      dataset,
      readOnly: true,
      allowedOperations: ['SELECT'],
      timeoutMs: assessment.evaluationConfig?.statementTimeoutMs || 3000,
      maxRows: 500,
    });
    if (!res.success || res.timedOut) return null;
    durations.push(res.durationMs);
  }
  durations.sort((a, b) => a - b);
  return durations[Math.floor(durations.length / 2)];
}

export async function evaluateQueryWriting(assessment: any, sql: string, options: { runHidden?: boolean; attemptId?: string } = {}): Promise<any> {
  const { publicTests, hiddenTests } = buildPublicAndHiddenTests(assessment);
  const schema = assessment.schema || {};
  const baseDataset = normalizeDatasetRows(assessment.initialDataset);
  const publicResults = [] as any[];
  const publicRaw = [] as any[];
  for (const test of publicTests) {
    const result = await runSingleTest(assessment, sql, { ...test, attemptId: options.attemptId }, baseDataset);
    publicRaw.push(result);
    publicResults.push(publicTestResultShape(test, result));
  }
  const hiddenResults = [] as any[];
  const hiddenRaw = [] as any[];
  if (options.runHidden !== false) {
    for (const test of hiddenTests) {
      const result = await runSingleTest(assessment, sql, { ...test, attemptId: options.attemptId }, baseDataset);
      hiddenRaw.push(result);
      hiddenResults.push(hiddenTestResultShape(test, result));
    }
  }
  const allTests = [...publicTests, ...(options.runHidden !== false ? hiddenTests : [])];
  const allRaw = [...publicRaw, ...hiddenRaw];
  const syntaxValid = allRaw.length === 0 ? Boolean(sql.trim()) : allRaw.some((r) => r.durationMs > 0 || r.passed);
  const testsPassed = allRaw.filter((r) => r.passed).length;
  const passFraction = allTests.length ? evaluateTestsForMarks(allTests, allRaw) : (sql.trim() ? 0 : 0);
  const edgeTests = [...publicTests, ...(options.runHidden !== false ? hiddenTests : [])].filter((t) => t.edgeCase || t.category === 'edge' || /edge|null|duplicate|empty/i.test(String(t.name || '')));
  const edgeFraction = edgeTests.length
    ? evaluateTestsForMarks(edgeTests, edgeTests.map((t) => allRaw[allTests.indexOf(t)]))
    : passFraction;
  const shapeFraction = allRaw.length
    ? allRaw.filter((r) => r.columnsMatch).length / allRaw.length
    : 0;
  const qualityFraction = queryQualityFraction(sql, syntaxValid, allRaw.length > 0 && allRaw.every((r) => r.passed));

  const metrics: Record<string, number> = {
    queryCorrectness: passFraction,
    edgeCases: edgeFraction,
    outputShape: shapeFraction,
    queryQuality: qualityFraction,
  };
  const type = assessmentTypeForCategory(assessment.category);
  const criteria = assessment.evaluationConfig?.criteria?.length ? assessment.evaluationConfig.criteria : defaultCriteriaForType(type);
  const criterionScores = criteriaScoring(criteria, metrics, passFraction);
  const maxMarks = assessment.maxMarks || criteria.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0) || 100;
  const summary = summaryFromCriteria(criterionScores, maxMarks, Number(assessment.evaluationConfig?.passingPercentage ?? DB_DEFAULT_EVALUATION_CONFIG.passingPercentage));
  const suggestions: string[] = [];
  if (!sql.trim()) suggestions.push('Write a SQL query before submitting.');
  if (allRaw.some((r) => !r.passed && r.error)) suggestions.push('Fix SQL errors before optimizing: one or more test queries failed to execute.');
  if (shapeFraction < 1) suggestions.push('Check the expected output column names and their order. Use explicit aliases for calculated columns.');
  if (edgeFraction < 1) suggestions.push('Review NULL handling, duplicate rows, and filtering conditions for edge cases.');
  if (qualityFraction < 0.8) suggestions.push('Avoid SELECT * where possible and select only the required columns.');
  return {
    evaluationVersion: DB_EVALUATION_ENGINE_VERSION,
    publicTestResults: publicResults,
    hiddenResults: options.runHidden === false ? [] : hiddenResults,
    hiddenSummary: {
      total: hiddenTests.length,
      passed: hiddenResults.filter((r) => r.passed).length,
      failed: hiddenResults.filter((r) => !r.passed).length,
    },
    testResults: options.runHidden === false ? publicResults : [...publicResults, ...hiddenResults],
    queryStats: {
      testsPassed,
      testsFailed: allRaw.length - testsPassed,
      testsTotal: allTests.length,
      publicTestsPassed: publicRaw.filter((r) => r.passed).length,
      publicTestsTotal: publicTests.length,
      hiddenTestsPassed: hiddenRaw.filter((r) => r.passed).length,
      hiddenTestsTotal: hiddenTests.length,
      syntaxValid,
      queryLength: sql.length,
      statementCount: sql.split(';').filter((s) => s.trim()).length,
      averageExecutionMs: allRaw.length ? Math.round((allRaw.reduce((s, r) => s + (r.durationMs || 0), 0) / allRaw.length) * 100) / 100 : 0,
    },
    criterionScores,
    suggestions,
    ...summary,
  };
}

export async function evaluateOptimization(assessment: any, sql: string, options: { runHidden?: boolean; attemptId?: string } = {}): Promise<any> {
  const base = await evaluateQueryWriting(assessment, sql, options);
  const optimizationConfig = assessment.optimizationConfig || {};
  const initialSql = String(optimizationConfig.initialQuery || assessment.starterQuery || '').trim();
  const requiredIndexes: string[] = Array.isArray(optimizationConfig.requiredIndexes) ? optimizationConfig.requiredIndexes.map(String) : [];
  const explainTarget: any = {
    engine: assessment.databaseEngine || 'sqlite',
    dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
    schema: assessment.schema || {},
    dataset: normalizeDatasetRows(assessment.initialDataset),
    readOnly: true,
    allowedOperations: ['SELECT'],
    timeoutMs: optimizationConfig.explainTimeoutMs || 3000,
  };
  let afterPlan: any = null;
  let beforePlan: any = null;
  if (sql.trim()) {
    const res = await explainSql({ ...explainTarget, sql });
    if (res.success) afterPlan = res.plan || [];
    else afterPlan = null;
  }
  if (initialSql) {
    const res = await explainSql({ ...explainTarget, sql: initialSql });
    if (res.success) beforePlan = res.plan || [];
    else beforePlan = null;
  }
  const beforeAnalysis = analyzePlan(beforePlan, []);
  const afterAnalysis = analyzePlan(afterPlan, requiredIndexes);
  const beforeMs = initialSql ? await measureQuery(assessment, initialSql, explainTarget.dataset) : null;
  const afterMs = sql.trim() ? await measureQuery(assessment, sql, explainTarget.dataset) : null;
  let performanceFraction = 0;
  if (afterMs !== null && beforeMs !== null) {
    performanceFraction = afterMs <= beforeMs * 1.15 ? 1 : Math.max(0, Math.min(1, beforeMs / Math.max(1, afterMs)));
  } else if (afterMs !== null) {
    performanceFraction = 1;
  }
  const planFraction = afterPlan ? afterAnalysis.planFraction : 0;
  // Result equivalence is authoritative: an "optimization" that changes results gets no plan/index/performance credit.
  const correctnessFraction = base.queryStats.testsTotal > 0
    ? (base.queryStats.testsPassed / base.queryStats.testsTotal)
    : (optimizationConfig.expectedResult ? 1 : 0);
  const equivalent = correctnessFraction >= 1;
  const metrics: Record<string, number> = {
    resultEquivalence: correctnessFraction,
    executionPlan: equivalent ? planFraction : 0,
    indexUsage: equivalent ? afterAnalysis.indexFraction : 0,
    performance: equivalent ? performanceFraction : 0,
    queryQuality: equivalent ? Math.max(0.5, base.criterionScores.find((c: any) => c.key === 'queryQuality')?.score / Math.max(1, base.criterionScores.find((c: any) => c.key === 'queryQuality')?.maxMarks || 1) || 0.5) : 0,
  };
  const type = assessmentTypeForCategory(assessment.category);
  const criteria = assessment.evaluationConfig?.criteria?.length ? assessment.evaluationConfig.criteria : defaultCriteriaForType(type);
  const criterionScores = criteriaScoring(criteria, metrics, correctnessFraction);
  const maxMarks = assessment.maxMarks || criteria.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0) || 100;
  const summary = summaryFromCriteria(criterionScores, maxMarks, Number(assessment.evaluationConfig?.passingPercentage ?? DB_DEFAULT_EVALUATION_CONFIG.passingPercentage));
  const optimizationResult = {
    before: { sql: initialSql, plan: beforePlan || [], analysis: beforeAnalysis, medianMs: beforeMs },
    after: { sql, plan: afterPlan || [], analysis: afterAnalysis, medianMs: afterMs },
    equivalent,
    performanceFraction,
    timingMethod: 'median of 3 isolated runs + EXPLAIN QUERY PLAN; execution time is never the sole criterion',
    resultPreserved: equivalent,
  };
  const suggestions = [...base.suggestions];
  if (afterPlan && afterAnalysis.fullScans > 0) suggestions.push('The execution plan still shows a full table SCAN. Consider a WHERE predicate that can use an index.');
  if (requiredIndexes.length && afterAnalysis.missingIndexes.length) suggestions.push(`The plan is not using required index(es): ${afterAnalysis.missingIndexes.join(', ')}.`);
  if (!equivalent) suggestions.push('The optimized query changes the expected result. Correctness must be preserved before performance is scored.');
  if (initialSql && afterPlan && beforeAnalysis.fullScans > afterAnalysis.fullScans) suggestions.push('Good improvement: the optimized plan uses fewer full scans than the original query.');
  return {
    ...base,
    optimizationResult,
    criterionScores,
    suggestions,
    ...summary,
  };
}

export function visualSchemaToSchema(visual: any): any {
  const tables = Array.isArray(visual?.tables) ? visual.tables : [];
  const relationships = Array.isArray(visual?.relationships) ? visual.relationships : [];
  const relByFrom = new Map<string, any>();
  for (const rel of relationships) {
    const key = `${String(rel.fromTable || rel.from || '').toLowerCase()}.${String(rel.fromColumn || rel.from_field || '').toLowerCase()}`;
    relByFrom.set(key, rel);
  }
  return {
    name: visual?.name || 'designed_db',
    tables: tables.map((t: any) => ({
      name: String(t.name || t.tableName || '').trim(),
      columns: (Array.isArray(t.columns) ? t.columns : []).map((c: any) => {
        const key = `${String(t.name || t.tableName || '').toLowerCase()}.${String(c.name || '').toLowerCase()}`;
        const rel = relByFrom.get(key);
        const ref = c.references || (rel ? { table: rel.toTable || rel.to || '', column: rel.toColumn || 'id' } : null);
        return {
          name: String(c.name || '').trim(),
          type: String(c.type || c.dataType || 'TEXT').trim(),
          primaryKey: Boolean(c.primaryKey || c.primary_key || c.pk),
          notNull: Boolean(c.notNull || c.not_null || c.required),
          unique: Boolean(c.unique),
          defaultValue: c.defaultValue ?? c.default,
          references: ref,
          autoIncrement: Boolean(c.autoIncrement || c.auto_increment),
        };
      }).filter((c: any) => c.name),
      indexes: Array.isArray(t.indexes) ? t.indexes : [],
      constraints: Array.isArray(t.constraints) ? t.constraints : [],
    })).filter((t: any) => t.name),
    relationships,
  };
}

function inferTypeFamily(type: string): string {
  const t = String(type || '').toLowerCase();
  if (/int|serial|number|numeric|decimal|real|float|double/.test(t)) return 'number';
  if (/char|text|string|varchar|clob/.test(t)) return 'string';
  if (/bool/.test(t)) return 'boolean';
  if (/date|time/.test(t)) return 'datetime';
  if (/json|blob|uuid/.test(t)) return 'other';
  return 'other';
}

function findTable(schema: any, name: string, aliases: string[] = []): any {
  const candidates = [name, ...aliases].map((n) => String(n || '').toLowerCase());
  return (schema.tables || []).find((t: any) => candidates.includes(String(t.name || '').toLowerCase()));
}

function columnNames(table: any): string[] {
  return (table?.columns || []).map((c: any) => String(c.name || '').toLowerCase());
}

function tableHasColumns(table: any, required: any[]): { found: string[]; missing: string[]; typeMismatches: string[] } {
  const found: string[] = [];
  const missing: string[] = [];
  const typeMismatches: string[] = [];
  for (const req of required) {
    const reqName = typeof req === 'string' ? req : String(req?.name || '');
    const reqType = typeof req === 'object' && req ? String(req.type || '') : '';
    const col = (table?.columns || []).find((c: any) => String(c.name).toLowerCase() === reqName.toLowerCase());
    if (!col) { missing.push(reqName); continue; }
    found.push(reqName);
    if (reqType && reqType !== 'any') {
      const expectedFamily = inferTypeFamily(reqType);
      if (expectedFamily !== 'other' && inferTypeFamily(col.type) !== expectedFamily) typeMismatches.push(`${reqName} (expected ${reqType}, got ${col.type})`);
    }
  }
  return { found, missing, typeMismatches };
}

function hasRelationship(schema: any, req: any): boolean {
  const fromName = String(req.fromTable || req.from || '').toLowerCase();
  const toName = String(req.toTable || req.to || '').toLowerCase();
  const fromCol = String(req.fromColumn || req.from_field || '').toLowerCase();
  const toCol = String(req.toColumn || '').toLowerCase();
  const checkDirection = (aName: string, bName: string, aCol: string, bCol: string) => {
    const table = (schema.tables || []).find((t: any) => String(t.name).toLowerCase() === aName);
    if (!table) return false;
    return (table.columns || []).some((c: any) => {
      if (!c.references || String(c.references.table || '').toLowerCase() !== bName) return false;
      if (aCol && String(c.name).toLowerCase() !== aCol) return false;
      if (bCol && String(c.references.column || 'id').toLowerCase() !== bCol) return false;
      return true;
    });
  };
  if (checkDirection(fromName, toName, fromCol, toCol)) return true;
  if (checkDirection(toName, fromName, toCol, fromCol)) return true;
  // Many-to-many: accept a junction table that references both entities.
  const junction = (schema.tables || []).find((t: any) => {
    const refs = (t.columns || []).filter((c: any) => c.references?.table).map((c: any) => String(c.references.table).toLowerCase());
    return refs.includes(fromName) && refs.includes(toName);
  });
  return Boolean(junction);
}

function evaluateRequiredConstraints(schema: any, required: any[] = []): { fraction: number; missing: string[] } {
  if (!Array.isArray(required) || required.length === 0) return { fraction: 1, missing: [] };
  const missing: string[] = [];
  let found = 0;
  for (const req of required) {
    if (typeof req === 'string') {
      // Format: "table.column:unique" or "table.column:notNull"
      const [left, kind = 'unique'] = req.split(':');
      const [tableName, colName] = left.split('.');
      const table = findTable(schema, tableName || '');
      const col = (table?.columns || []).find((c: any) => String(c.name).toLowerCase() === String(colName || '').toLowerCase());
      const ok = kind === 'notNull' ? Boolean(col?.notNull || col?.primaryKey) : kind === 'unique' ? Boolean(col?.unique || col?.primaryKey) : Boolean(col);
      if (ok) found += 1; else missing.push(req);
      continue;
    }
    const table = findTable(schema, req.table || req.entity || '', req.aliases || []);
    let ok = Boolean(table);
    if (ok && req.type === 'unique') {
      const cols = (req.columns || [req.column]).filter(Boolean).map((c: any) => String(c).toLowerCase());
      ok = table.columns.some((c: any) => c.unique && cols.includes(String(c.name).toLowerCase()))
        || table.columns.filter((c: any) => cols.includes(String(c.name).toLowerCase())).every((c: any) => c.primaryKey);
    } else if (ok && req.type === 'notNull') {
      const cols = (req.columns || [req.column]).filter(Boolean).map((c: any) => String(c).toLowerCase());
      ok = cols.every((col: string) => table.columns.some((c: any) => String(c.name).toLowerCase() === col && (c.notNull || c.primaryKey)));
    }
    if (ok) found += 1; else missing.push(typeof req === 'string' ? req : `${req.table || req.entity}:${req.type || 'constraint'}`);
  }
  return { found, fraction: found / required.length, missing } as any;
}

export async function evaluateDatabaseDesign(assessment: any, visualSchema: any, ddl: string, options: { checkDdl?: boolean } = {}): Promise<any> {
  const rawSchema = visualSchemaToSchema(visualSchema || {});
  const schemaValidation = validateSchemaDefinition(rawSchema);
  const designConfig = assessment.designConfig || {};
  const config = assessment.normalizationConfig || {};
  const requiredEntities: any[] = designConfig.requiredEntities || config.requiredTables || designConfig.requiredTables || [];
  const optionalEntities: any[] = designConfig.optionalEntities || [];
  const requiredRelationships: any[] = designConfig.requiredRelationships || config.requiredRelationships || [];
  const requiredConstraints: any[] = designConfig.requiredConstraints || config.requiredConstraints || [];
  const requiredIndexes: any[] = designConfig.requiredIndexes || config.requiredIndexes || [];
  const hiddenRules: any[] = [...(designConfig.hiddenRules || []), ...(config.hiddenValidationRules || [])].filter(Boolean);
  const targetNormalForm = String(designConfig.normalizationLevel || config.targetNormalForm || '3NF');

  const entityFound: string[] = [];
  const entityMissing: string[] = [];
  const attrFound: string[] = [];
  const attrMissing: string[] = [];
  const typeMismatches: string[] = [];
  for (const req of requiredEntities) {
    const name = typeof req === 'string' ? req : String(req.name || req.entity || '');
    const aliases = typeof req === 'object' && req ? (req.aliases || []) : [];
    const table = findTable(rawSchema, name, aliases);
    if (!table) { entityMissing.push(name); continue; }
    entityFound.push(name);
    const requiredCols = typeof req === 'object' && req ? (req.requiredColumns || req.columns || []) : [];
    if (requiredCols.length) {
      const check = tableHasColumns(table, requiredCols);
      for (const c of check.found) attrFound.push(`${name}.${c}`);
      for (const c of check.missing) attrMissing.push(`${name}.${c}`);
      for (const m of check.typeMismatches) typeMismatches.push(`${name}.${m}`);
    }
  }
  for (const req of hiddenRules) {
    if (!req || typeof req !== 'object') continue;
    if (req.rule === 'requiresTable') {
      const table = findTable(rawSchema, req.table || req.name || '', req.aliases || []);
      if (!table) { entityMissing.push(`${req.table || req.name} (hidden structural rule)`); }
      else { entityFound.push(`${req.table || req.name} (hidden structural rule)`); }
    } else if (req.rule === 'requiresColumn' && req.table && req.column) {
      const table = findTable(rawSchema, req.table);
      if (!table || !tableHasColumns(table, [req.column]).found.length) attrMissing.push(`${req.table}.${req.column} (hidden structural rule)`);
      else attrFound.push(`${req.table}.${req.column} (hidden structural rule)`);
    }
  }

  const pkTables = (rawSchema.tables || []).filter((t: any) => (t.columns || []).some((c: any) => c.primaryKey));
  const pkFraction = rawSchema.tables.length ? pkTables.length / rawSchema.tables.length : 0;

  const relFound: string[] = [];
  const relMissing: string[] = [];
  for (const req of requiredRelationships) {
    const label = `${req.fromTable || req.from || '?'} → ${req.toTable || req.to || '?'}${req.via ? ` via ${req.via}` : ''}`;
    if (hasRelationship(rawSchema, req)) relFound.push(label); else relMissing.push(label);
  }
  let relFraction = requiredRelationships.length ? relFound.length / requiredRelationships.length : (rawSchema.tables.length > 1 ? (rawSchema.tables.some((t: any) => t.columns.some((c: any) => c.references?.table)) ? 1 : 0.5) : 1);

  const constraints = evaluateRequiredConstraints(rawSchema, requiredConstraints) as any;
  const totalRefs = (rawSchema.tables || []).reduce((sum: number, t: any) => sum + (t.columns || []).filter((c: any) => c.references?.table).length, 0);
  const hasJunction = (rawSchema.tables || []).some((t: any) => (t.columns || []).filter((c: any) => c.references?.table).length >= 2);
  let normalizationFraction = 0.5;
  if (rawSchema.tables.length) {
    normalizationFraction = 0.4 * pkFraction + 0.3 * (constraints.fraction || 0) + 0.15 * (totalRefs > 0 || rawSchema.tables.length === 1 ? 1 : 0) + 0.15 * (relFraction || 0);
    if (targetNormalForm.toUpperCase() === 'BCNF') {
      // BCNF bonus requires every table to have a primary key and relationships to be represented with FKs.
      normalizationFraction *= pkFraction === 1 && relFraction >= 0.75 ? 1 : 0.8;
    }
    if (/many-to-many/i.test(JSON.stringify(requiredRelationships)) && hasJunction) normalizationFraction = Math.min(1, normalizationFraction + 0.1);
  }

  const entityCount = requiredEntities.length + hiddenRules.filter((r: any) => r.rule === 'requiresTable').length;
  const entitiesFraction = entityCount ? Math.min(1, entityFound.length / entityCount) : (rawSchema.tables.length ? 1 : 0);
  const attrCount = attrFound.length + attrMissing.length;
  const attributesFraction = attrCount ? attrFound.length / attrCount : (rawSchema.tables.length ? 0.8 : 0);
  const relationshipsFraction = relFraction;
  const indexesPresent = (rawSchema.tables || []).reduce((sum: number, t: any) => sum + ((t.indexes || []).length + (t.columns || []).filter((c: any) => c.unique && !c.primaryKey).length), 0);
  let choicesIndexes: any[] = requiredIndexes;
  if (!choicesIndexes.length && Array.isArray(designConfig.expectedIndexes)) choicesIndexes = designConfig.expectedIndexes.map((i: any) => typeof i === 'string' ? { column: i } : i);
  let indexFraction = 0;
  if (choicesIndexes.length) {
    let found = 0;
    for (const idx of choicesIndexes) {
      const req = typeof idx === 'string' ? { column: idx } : idx;
      const table = req.table ? findTable(rawSchema, req.table) : null;
      const columns = (req.columns || [req.column]).filter(Boolean).map((c: any) => String(c).toLowerCase());
      const ok = table
        ? (table.indexes || []).some((ix: any) => columns.every((c: string) => (ix.columns || []).map((x: any) => String(x).toLowerCase()).includes(c))) || columns.every((c: string) => table.columns.some((col: any) => String(col.name).toLowerCase() === c && (col.unique || col.primaryKey)))
        : rawSchema.tables.some((t: any) => (t.indexes || []).some((ix: any) => columns.every((c: string) => (ix.columns || []).map((x: any) => String(x).toLowerCase()).includes(c))));
      if (ok) found += 1;
    }
    indexFraction = found / choicesIndexes.length;
  } else {
    indexFraction = indexesPresent > 0 ? 1 : 0.4;
  }

  // Execute generated DDL in an isolated SQLite database to validate it.
  let ddlValid = false;
  let ddlError = '';
  let executedDdlSchema: any[] = [];
  const ddlToRun = String(ddl || '').trim() || buildSchemaSql(rawSchema, assessment.sqlDialect || assessment.databaseEngine || 'sqlite');
  if (ddlToRun && rawSchema.tables.length) {
    try {
      const res = await executeSql({
        engine: assessment.databaseEngine || 'sqlite',
        dialect: assessment.sqlDialect || assessment.databaseEngine || 'sqlite',
        sql: ddlToRun,
        schema: {},
        dataset: {},
        readOnly: false,
        allowedOperations: ['CREATE', 'INDEX', 'ALTER', 'SELECT', 'TRANSACTION'],
        timeoutMs: assessment.evaluationConfig?.statementTimeoutMs || 3000,
        maxRows: 10,
        collectSchema: true,
      });
      ddlValid = res.success;
      ddlError = res.error || '';
      executedDdlSchema = res.schema || [];
    } catch (err: any) {
      ddlValid = false;
      ddlError = err?.message || 'DDL execution failed';
    }
  }
  if (!ddlValid) indexFraction *= 0.5;

  const semanticFraction = entitiesFraction * 0.45 + attributesFraction * 0.35 + (typeMismatches.length === 0 ? 0.2 : Math.max(0, 0.2 - typeMismatches.length * 0.05));

  const metrics: Record<string, number> = {
    entities: entitiesFraction,
    attributes: Math.min(1, attributesFraction + (typeMismatches.length === 0 ? 0.05 : 0)),
    primaryKeys: pkFraction,
    relationships: relationshipsFraction,
    normalization: Math.min(1, normalizationFraction * 0.7 + constraints.fraction * 0.3),
    indexes: indexFraction,
    ddlValidity: ddlValid ? 1 : 0,
    queryCorrectness: semanticFraction,
  };
  const type = assessmentTypeForCategory(assessment.category);
  const criteria = assessment.evaluationConfig?.criteria?.length ? assessment.evaluationConfig.criteria : defaultCriteriaForType(type);
  // Normalization assessments use table/FD criteria keys; map the shared structural metrics.
  if (type === 'NORMALIZATION') {
    metrics.tables = entitiesFraction;
    metrics.functionalDependencies = Math.min(1, normalizationFraction * 0.6 + constraints.fraction * 0.4);
    metrics.referentialIntegrity = relationshipsFraction;
    metrics.redundancy = Math.min(1, 0.5 * normalizationFraction + 0.25 * pkFraction + 0.25 * (constraints.fraction || 0));
  }
  const overall = (entitiesFraction + attributesFraction + pkFraction + relationshipsFraction + normalizationFraction + indexFraction + semanticFraction) / 7;
  const criterionScores = criteriaScoring(criteria, metrics, overall);
  const maxMarks = assessment.maxMarks || criteria.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0) || 100;
  const summary = summaryFromCriteria(criterionScores, maxMarks, Number(assessment.evaluationConfig?.passingPercentage ?? DB_DEFAULT_EVALUATION_CONFIG.passingPercentage));

  const suggestions: string[] = [];
  if (entityMissing.length) suggestions.push(`Add the missing required entities/tables: ${entityMissing.join(', ')}.`);
  if (attrMissing.length) suggestions.push(`Add the missing required columns: ${attrMissing.join(', ')}.`);
  if (typeMismatches.length) suggestions.push(`Review column data types: ${typeMismatches.join('; ')}.`);
  if (pkFraction < 1) suggestions.push('Every table should define a primary key for reliable row identification.');
  if (relMissing.length) suggestions.push(`Add the missing relationships/foreign keys: ${relMissing.join(', ')}.`);
  if (!ddlValid) suggestions.push(`The generated DDL did not execute cleanly${ddlError ? `: ${ddlError}` : '.'}`);
  if (constraints.fraction < 1) suggestions.push(`Add the required constraints: ${(constraints.missing || []).join(', ')}.`);
  if (!indexesPresent) suggestions.push('Consider adding indexes on frequently filtered or joined columns.');

  return {
    evaluationVersion: DB_EVALUATION_ENGINE_VERSION,
    publicTestResults: [],
    hiddenResults: [],
    hiddenSummary: { total: 0, passed: 0, failed: 0 },
    testResults: [],
    queryStats: {
      testsPassed: 0, testsFailed: 0, testsTotal: 0,
      tableCount: rawSchema.tables.length,
      columnCount: rawSchema.tables.reduce((s: number, t: any) => s + (t.columns || []).length, 0),
      relationshipCount: totalRefs,
      ddlValid,
      ddlError,
    },
    designResult: {
      schema: rawSchema,
      validation: schemaValidation,
      ddl: ddlToRun,
      ddlValid,
      ddlError,
      executedSchema: executedDdlSchema,
      requiredEntities: requiredEntities.map((e: any) => (typeof e === 'string' ? e : e.name || e.entity)),
      optionalEntities: optionalEntities.map((e: any) => (typeof e === 'string' ? e : e.name || e.entity)),
      entitiesFound: entityFound,
      entitiesMissing: entityMissing,
      attributesFound: attrFound,
      attributesMissing: attrMissing,
      typeMismatches,
      primaryKeyFraction: pkFraction,
      relationshipsFound: relFound,
      relationshipsMissing: relMissing,
      targetNormalForm,
      hiddenRuleCount: hiddenRules.length,
      constraints: { fraction: constraints.fraction, missing: constraints.missing || [] },
      indexesPresent,
      indexFraction,
      semanticFraction,
    },
    normalizationResult: type === 'NORMALIZATION' ? {
      targetNormalForm,
      functionalDependencies: config.functionalDependencies || designConfig.functionalDependencies || [],
      constraints: { fraction: constraints.fraction, missing: constraints.missing || [] },
      redundancyScoreFraction: metrics.redundancy,
      decompositionFraction: entitiesFraction,
    } : null,
    criterionScores,
    suggestions,
    ...summary,
  };
}

export function sanitizeAiFeedback(raw: any): any {
  if (!raw || typeof raw !== 'object') return null;
  const toStringList = (v: any) => Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 12) : [];
  return {
    summary: String(raw.summary || raw.feedback || '').slice(0, 4000),
    strengths: toStringList(raw.strengths),
    improvements: toStringList(raw.improvements || raw.suggestions),
    alternativeApproaches: toStringList(raw.alternativeApproaches),
    learningRecommendations: toStringList(raw.learningRecommendations || raw.recommendations),
  };
}

export async function generateDatabaseAiFeedback(assessment: any, submission: { sql?: string; explanation?: string; visualSchema?: any; ddl?: string }, evaluation: any): Promise<any> {
  if (assessment?.evaluationConfig?.aiFeedbackEnabled === false) return null;
  if (!process.env.GEMINI_API_KEY) return null;
  const prompt = `You are a senior database instructor. Give concise, specific feedback for a candidate's AETHER Database Round submission.
Category: ${assessment.category}
Difficulty: ${assessment.difficulty}
Problem: ${String(assessment.problemStatement || '').slice(0, 1500)}
Candidate SQL: ${String(submission.sql || '(none)').slice(0, 3000)}
Candidate explanation: ${String(submission.explanation || '(none)').slice(0, 1500)}
Deterministic score: ${evaluation.finalScore}/${evaluation.maxMarks} (${evaluation.percentage}%)
Criterion scores: ${JSON.stringify((evaluation.criterionScores || []).map((c: any) => ({ label: c.label, score: c.score, maxMarks: c.maxMarks })))}
Deterministic suggestions: ${JSON.stringify(evaluation.suggestions || [])}
Rules:
- Do not change the score or contradict deterministic test results.
- Do not invent hidden test data.
- Return only JSON with keys: summary, strengths, improvements, alternativeApproaches, learningRecommendations.
- Each array must contain short strings.`;
  try {
    const generated = await generateJson(prompt, 15000);
    return sanitizeAiFeedback(generated);
  } catch (err: any) {
    logger.warn(`[database-round] AI feedback unavailable: ${err?.message || 'unknown error'}`);
    return null;
  }
}

export async function evaluateDatabaseSubmission(params: { assessment: any; attempt: any }): Promise<any> {
  const { assessment, attempt } = params;
  const type = assessment.assessmentType || assessmentTypeForCategory(assessment.category);
  let result: any;
  if (type === 'DESIGN' || type === 'NORMALIZATION') {
    result = await evaluateDatabaseDesign(assessment, attempt.visualSchema, attempt.generatedDDL || '');
  } else if (type === 'OPTIMIZATION') {
    result = await evaluateOptimization(assessment, String(attempt.query || ''), { runHidden: true, attemptId: String(attempt._id || attempt.id || '') });
  } else {
    result = await evaluateQueryWriting(assessment, String(attempt.query || ''), { runHidden: true, attemptId: String(attempt._id || attempt.id || '') });
  }
  const aiFeedback = await generateDatabaseAiFeedback(assessment, {
    sql: attempt.query,
    explanation: attempt.explanation,
    visualSchema: attempt.visualSchema,
    ddl: attempt.generatedDDL,
  }, result);
  return {
    ...result,
    assessmentType: type,
    aiFeedback,
    evaluatedAt: new Date(),
  };
}
