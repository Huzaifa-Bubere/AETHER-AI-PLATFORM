import { Worker } from 'worker_threads';
import path from 'path';
import { createHttpError, buildSchemaSql, buildDatasetSql, validateSqlStatementSecurity, splitSqlStatements, statementKind, normalizeSchema } from './utils';
import { DB_EXECUTION_ENGINE_VERSION, DB_LIMITS } from '../constants';

/**
 * Isolated SQL execution engine.
 *
 * Working local provider: SQLite compiled to WebAssembly, running inside a
 * disposable worker thread with a fresh in-memory database per execution.
 * No file-system database, no network, no AETHER MongoDB connection, and a hard
 * timeout that terminates the worker. Engine-level read-only enforcement uses
 * SQLite PRAGMA query_only, not keyword filtering alone.
 *
 * PostgreSQL/MySQL are represented in assessment metadata, but execution is
 * rejected until an external provider is configured/implemented.
 */

let sqlJsInitPath = '';
let sqlJsWasmDir = '';
try {
  sqlJsInitPath = require.resolve('sql.js');
  sqlJsWasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.wasm'));
} catch {
  sqlJsInitPath = '';
}

const activeExecutions = new Map<string, number>();

const WORKER_SCRIPT = `
const { parentPort, workerData } = require('worker_threads');
const init = require(workerData.initPath);
(async () => {
  try {
    const SQL = await init({ locateFile: (f) => workerData.wasmDir + '/' + f });
    const db = new SQL.Database();
    if (workerData.schemaSql) db.run(workerData.schemaSql);
    if (workerData.seedSql) db.run(workerData.seedSql);
    if (workerData.setupSql) db.run(workerData.setupSql);
    if (workerData.readOnly) db.run('PRAGMA query_only = ON');
    if (workerData.foreignKeys) db.run('PRAGMA foreign_keys = ON');
    let columns = [];
    let rows = [];
    let truncated = false;
    let statementsRun = 0;
    let plan = null;
    const maxRows = workerData.maxRows || 100;
    const explain = Boolean(workerData.explain);
    const statements = workerData.sql.split(';').map(s => s.trim()).filter(Boolean);
    if (explain) {
      const target = workerData.targetSql || workerData.sql;
      const planRows = [];
      const stmt = db.prepare('EXPLAIN QUERY PLAN ' + target);
      try {
        while (stmt.step()) {
          const row = stmt.getAsObject();
          planRows.push({ detail: row.detail ?? row[Object.keys(row)[3]] ?? Object.values(row).pop() });
        }
      } finally { stmt.free(); }
      plan = planRows;
      statementsRun = 1;
    } else {
      const iterate = db.iterateStatements(workerData.sql);
      try {
        for (const stmt of iterate) {
          statementsRun += 1;
          const cols = stmt.getColumnNames();
          if (cols && cols.length) {
            const localRows = [];
            let extra = false;
            while (stmt.step()) {
              if (localRows.length >= maxRows) { extra = true; break; }
              const obj = stmt.getAsObject();
              localRows.push(cols.map(c => obj[c] === undefined ? null : obj[c]));
            }
            if (cols.length) { columns = cols; rows = localRows; truncated = extra; }
          } else {
            stmt.step();
          }
        }
      } finally { iterate.close?.(); }
    }
    let affectedRows = 0;
    try { affectedRows = db.getRowsModified(); } catch {}
    let schema = [];
    try {
      const schemaRes = db.exec("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','index','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
      if (schemaRes[0]) schema = schemaRes[0].values.map((r) => ({ type: r[0], name: r[1], sql: r[2] }));
    } catch {}
    db.close();
    parentPort.postMessage({
      success: true, columns, rows, truncated, statementsRun, affectedRows, plan, schema,
      engineVersion: workerData.engineVersion,
    });
  } catch (err) {
    parentPort.postMessage({
      success: false,
      error: String(err && err.message ? err.message : err),
      engineVersion: workerData.engineVersion,
    });
  }
})();
`;

export function executionEngineAvailable(engine: string): boolean {
  return String(engine || '').toLowerCase() === 'sqlite' && Boolean(sqlJsInitPath);
}

function assertEngineSupported(engine: string): void {
  const normalized = String(engine || 'sqlite').toLowerCase();
  if (normalized !== 'sqlite') {
    throw createHttpError(400, `Database engine "${engine}" is not available in this environment. Configure the isolated execution provider for PostgreSQL/MySQL, or use the SQLite assessment engine.`);
  }
  if (!sqlJsInitPath) throw createHttpError(500, 'SQL execution engine is not installed');
}

export interface ExecuteSqlOptions {
  attemptId?: string;
  engine?: string;
  dialect?: string;
  sql: string;
  schema?: any;
  dataset?: any;
  setupSql?: string;
  readOnly?: boolean;
  allowedOperations?: string[];
  timeoutMs?: number;
  maxRows?: number;
  explain?: boolean;
  targetSql?: string;
  collectSchema?: boolean;
}

export interface ExecuteSqlResult {
  success: boolean;
  error?: string;
  columns: string[];
  rows: any[][];
  rowCount: number;
  truncated: boolean;
  statementsRun: number;
  affectedRows: number;
  durationMs: number;
  timedOut: boolean;
  plan: Array<{ detail: string }> | null;
  schema?: Array<{ type: string; name: string; sql: string }>;
  engineVersion: string;
}

function runWorker(payload: any, timeoutMs: number): Promise<any> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(WORKER_SCRIPT, {
      eval: true,
      workerData: payload,
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 },
    });
    const timer = setTimeout(async () => {
      if (settled) return;
      settled = true;
      try { await worker.terminate(); } catch { /* already gone */ }
      resolve({ success: false, timedOut: true, error: `Query timed out after ${timeoutMs} ms` });
    }, timeoutMs);
    worker.once('message', async (message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { await worker.terminate(); } catch { /* worker already ended */ }
      resolve(message);
    });
    worker.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ success: false, error: err?.message || 'SQL worker failed' });
    });
    worker.once('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ success: false, error: `SQL worker exited with code ${code}` });
    });
  });
}

export async function executeSql(options: ExecuteSqlOptions): Promise<ExecuteSqlResult> {
  const engine = String(options.engine || 'sqlite').toLowerCase();
  assertEngineSupported(engine);
  const started = Date.now();
  const maxRows = Math.min(DB_LIMITS.maxResultRows, Math.max(1, Number(options.maxRows) || DB_LIMITS.maxExecutionOutputRows));
  const timeoutMs = Math.min(DB_LIMITS.maxStatementTimeoutMs, Math.max(250, Number(options.timeoutMs) || DB_LIMITS.defaultStatementTimeoutMs));

  if (!options.explain) {
    validateSqlStatementSecurity(options.sql, {
      readOnly: options.readOnly !== false,
      allowedOperations: options.allowedOperations || ['SELECT'],
    });
  }

  // One concurrent execution per attempt.
  if (options.attemptId) {
    const current = activeExecutions.get(options.attemptId) || 0;
    if (current >= DB_LIMITS.maxConcurrentExecutions) throw createHttpError(429, 'Another query is already running for this attempt');
    activeExecutions.set(options.attemptId, current + 1);
  }

  try {
    const schemaSql = buildSchemaSql(options.schema || {}, options.dialect || engine, true);
    const seedSql = buildDatasetSql(options.schema || {}, options.dataset || {});
    let sql = String(options.sql || '').trim();
    const explain = Boolean(options.explain);
    let targetSql = '';
    if (explain) {
      // Only the first read statement is explained.
      const statements = splitSqlStatements(options.targetSql || sql);
      const first = statements.find((s) => ['SELECT', 'WITH'].includes(statementKind(s)));
      if (!first) throw createHttpError(400, 'EXPLAIN requires a SELECT or WITH query');
      targetSql = first;
      sql = first;
    }
    const message = await runWorker({
      initPath: sqlJsInitPath,
      wasmDir: sqlJsWasmDir,
      schemaSql,
      seedSql,
      setupSql: options.setupSql || '',
      readOnly: options.readOnly !== false,
      foreignKeys: !options.readOnly,
      sql,
      targetSql,
      explain,
      maxRows,
      engineVersion: DB_EXECUTION_ENGINE_VERSION,
    }, timeoutMs);
    const durationMs = Date.now() - started;
    if (!message.success) {
      return {
        success: false,
        error: message.error || 'SQL execution failed',
        columns: [], rows: [], rowCount: 0, truncated: false, statementsRun: 0, affectedRows: 0,
        durationMs, timedOut: Boolean(message.timedOut), plan: null,
        engineVersion: DB_EXECUTION_ENGINE_VERSION,
      };
    }
    return {
      success: true,
      columns: message.columns || [],
      rows: message.rows || [],
      rowCount: (message.rows || []).length,
      truncated: Boolean(message.truncated),
      statementsRun: message.statementsRun || 0,
      affectedRows: message.affectedRows || 0,
      durationMs,
      timedOut: false,
      plan: message.plan || null,
      schema: options.collectSchema ? message.schema || [] : undefined,
      engineVersion: DB_EXECUTION_ENGINE_VERSION,
    };
  } finally {
    if (options.attemptId) {
      const current = activeExecutions.get(options.attemptId) || 1;
      if (current <= 1) activeExecutions.delete(options.attemptId); else activeExecutions.set(options.attemptId, current - 1);
    }
  }
}

/**
 * Inspect how SQLite plans query execution. Used for query optimization scoring
 * and for the workspace Execution Plan tab. We use EXPLAIN QUERY PLAN only; we
 * never run uncontrolled EXPLAIN ANALYZE on candidate SQL.
 */
export async function explainSql(options: Omit<ExecuteSqlOptions, 'explain'> & { targetSql?: string }): Promise<ExecuteSqlResult> {
  return executeSql({ ...options, explain: true, readOnly: true, maxRows: 1000, timeoutMs: Math.min(5000, options.timeoutMs || 5000) });
}

/** Validate a schema definition structurally before any DDL executes. */
export function validateSchemaDefinition(schema: any): { valid: boolean; errors: string[]; warnings: string[] } {
  const normalized = normalizeSchema(schema);
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!normalized.tables.length) errors.push('At least one table is required');
  if (normalized.tables.length > DB_LIMITS.maxTables) errors.push(`At most ${DB_LIMITS.maxTables} tables are allowed`);
  const tableNames = new Set<string>();
  for (const table of normalized.tables) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table.name)) errors.push(`Invalid table name: ${table.name}`);
    if (tableNames.has(table.name.toLowerCase())) errors.push(`Duplicate table name: ${table.name}`);
    tableNames.add(table.name.toLowerCase());
    if (table.columns.length === 0) errors.push(`Table ${table.name} needs at least one column`);
    if (table.columns.length > DB_LIMITS.maxColumnsPerTable) errors.push(`Table ${table.name} has too many columns`);
    const colNames = new Set<string>();
    let pkCount = 0;
    for (const col of table.columns) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(col.name)) errors.push(`Invalid column name: ${table.name}.${col.name}`);
      if (colNames.has(col.name.toLowerCase())) errors.push(`Duplicate column: ${table.name}.${col.name}`);
      colNames.add(col.name.toLowerCase());
      if (col.primaryKey) pkCount += 1;
    }
    if (pkCount === 0) warnings.push(`Table ${table.name} has no primary key`);
    for (const col of table.columns) {
      if (col.references?.table && !tableNames.has(col.references.table.toLowerCase())) {
        // Forward references may be defined later; check after all tables are read.
      }
    }
  }
  for (const table of normalized.tables) {
    for (const col of table.columns) {
      if (col.references?.table && !tableNames.has(col.references.table.toLowerCase())) {
        errors.push(`Foreign key ${table.name}.${col.name} references missing table ${col.references.table}`);
      }
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}
