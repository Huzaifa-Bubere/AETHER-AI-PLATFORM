/** Shared helpers for the AETHER Database Round. */

export function createHttpError(statusCode: number, message: string): Error {
  return Object.assign(new Error(message), { statusCode });
}

export function clone<T>(value: T): T {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value));
}

export function quoteIdent(name: string): string {
  const safe = String(name || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(safe)) {
    throw createHttpError(400, `Invalid SQL identifier: ${safe}`);
  }
  return `"${safe}"`;
}

export function safeSqlLiteral(value: any): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (value instanceof Date) return `'${value.toISOString()}'`;
  if (typeof value === 'object') return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

export interface NormalizedColumn {
  name: string;
  type: string;
  primaryKey?: boolean;
  notNull?: boolean;
  unique?: boolean;
  defaultValue?: any;
  references?: { table: string; column?: string } | null;
  autoIncrement?: boolean;
}

export interface NormalizedTable {
  name: string;
  columns: NormalizedColumn[];
  indexes?: Array<{ name?: string; columns: string[]; unique?: boolean }>;
  constraints?: string[];
}

export interface NormalizedSchema {
  name: string;
  tables: NormalizedTable[];
  relationships?: any[];
}

export function normalizeSchema(schema: any): NormalizedSchema {
  const rawTables = Array.isArray(schema?.tables) ? schema.tables : [];
  const tables: NormalizedTable[] = rawTables.map((t: any) => {
    const columns = Array.isArray(t?.columns) ? t.columns.map((c: any) => ({
      name: String(c?.name || '').trim(),
      type: String(c?.type || 'TEXT').trim(),
      primaryKey: Boolean(c?.primaryKey || c?.primary_key || c?.pk),
      notNull: Boolean(c?.notNull || c?.not_null),
      unique: Boolean(c?.unique),
      defaultValue: c?.defaultValue !== undefined ? c.defaultValue : c?.default,
      references: c?.references || (c?.referencesTable ? { table: c.referencesTable, column: c.referencesColumn } : null),
      autoIncrement: Boolean(c?.autoIncrement || c?.auto_increment),
    })).filter((c: NormalizedColumn) => c.name) : [];
    const indexes = Array.isArray(t?.indexes) ? t.indexes.map((idx: any) => ({
      name: idx?.name ? String(idx.name) : undefined,
      columns: Array.isArray(idx?.columns) ? idx.columns.map(String) : [],
      unique: Boolean(idx?.unique),
    })).filter((idx: any) => idx.columns.length > 0) : [];
    return { name: String(t?.name || '').trim(), columns, indexes, constraints: Array.isArray(t?.constraints) ? t.constraints.map(String) : [] };
  }).filter((t: NormalizedTable) => t.name);
  return {
    name: String(schema?.name || 'assessment_db'),
    tables,
    relationships: Array.isArray(schema?.relationships) ? schema.relationships : [],
  };
}

function columnDefinitionSql(c: NormalizedColumn, dialect: string): string {
  const parts = [quoteIdent(c.name)];
  let type = c.type || 'TEXT';
  if (String(dialect).toLowerCase() === 'postgresql') {
    if (c.autoIncrement && /int/i.test(type)) type = 'SERIAL';
  }
  if (String(dialect).toLowerCase() === 'sqlite' && c.autoIncrement && /int/i.test(type)) {
    parts.push('INTEGER');
  } else {
    parts.push(type);
  }
  if (c.primaryKey) parts.push('PRIMARY KEY');
  if (c.notNull && !c.primaryKey) parts.push('NOT NULL');
  if (c.unique && !c.primaryKey) parts.push('UNIQUE');
  if (c.defaultValue !== undefined && c.defaultValue !== null && c.defaultValue !== '') {
    const raw = String(c.defaultValue);
    parts.push(`DEFAULT ${/^(CURRENT_TIMESTAMP|CURRENT_DATE|NULL|TRUE|FALSE)$/i.test(raw) ? raw : typeof c.defaultValue === 'number' ? raw : safeSqlLiteral(c.defaultValue)}`);
  }
  if (c.references?.table) {
    parts.push(`REFERENCES ${quoteIdent(c.references.table)}(${quoteIdent(c.references.column || 'id')})`);
  }
  return parts.join(' ');
}

export function buildSchemaSql(schemaInput: any, dialect = 'sqlite', includeIndexes = true): string {
  const schema = normalizeSchema(schemaInput);
  const statements: string[] = [];
  for (const table of schema.tables) {
    const colDefs = table.columns.map((c) => columnDefinitionSql(c, dialect));
    if (colDefs.length === 0) continue;
    for (const constraint of table.constraints || []) {
      // Admin-defined constraints are accepted only as simple SQL text, never from candidates.
      if (constraint && !/;\s*$/i.test(constraint)) colDefs.push(constraint);
    }
    statements.push(`CREATE TABLE ${quoteIdent(table.name)} (\n  ${colDefs.join(',\n  ')}\n)`);
    if (includeIndexes) {
      for (const idx of table.indexes || []) {
        if (!idx.columns.length) continue;
        const idxName = idx.name || `idx_${table.name}_${idx.columns.join('_')}`;
        const cols = idx.columns.map((c: string) => quoteIdent(c)).join(', ');
        statements.push(`CREATE ${idx.unique ? 'UNIQUE ' : ''}INDEX ${quoteIdent(idxName)} ON ${quoteIdent(table.name)} (${cols})`);
      }
    }
  }
  return statements.join(';\n') + (statements.length ? ';' : '');
}

export function normalizeDatasetRows(dataset: any, tableName?: string): Record<string, any[]> {
  const source = dataset?.tables && typeof dataset.tables === 'object' ? dataset.tables : dataset;
  if (!source || typeof source !== 'object') return {};
  if (tableName) {
    const rows = source[tableName];
    return rows && Array.isArray(rows) ? { [tableName]: rows } : {};
  }
  const out: Record<string, any[]> = {};
  for (const [key, value] of Object.entries(source)) {
    if (Array.isArray(value)) out[key] = value as any[];
  }
  return out;
}

export function buildDatasetSql(schemaInput: any, dataset: any): string {
  const schema = normalizeSchema(schemaInput);
  const rowsByTable = normalizeDatasetRows(dataset);
  const statements: string[] = [];
  for (const table of schema.tables) {
    const rows = rowsByTable[table.name] || [];
    for (const row of rows) {
      const columns = table.columns.map((c) => c.name).filter((name) => row && Object.prototype.hasOwnProperty.call(row, name));
      if (columns.length === 0) continue;
      const values = columns.map((c) => safeSqlLiteral(row[c]));
      statements.push(`INSERT INTO ${quoteIdent(table.name)} (${columns.map(quoteIdent).join(', ')}) VALUES (${values.join(', ')})`);
    }
  }
  return statements.join(';\n') + (statements.length ? ';' : '');
}

/** Split SQL on semicolons outside quotes and comments. */
export function splitSqlStatements(sql: string): string[] {
  const text = String(sql || '');
  const out: string[] = [];
  let current = '';
  let quote: string | null = null;
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (lineComment) {
      if (ch === '\n') { lineComment = false; current += ch; }
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) {
        if (next === quote) { current += next; i += 1; }
        else quote = null;
      }
      continue;
    }
    if (ch === '-' && next === '-') { lineComment = true; i += 1; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; current += ch; continue; }
    if (ch === ';') {
      if (current.trim()) out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

export function statementKind(stmt: string): string {
  const cleaned = String(stmt || '').replace(/^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/g, '');
  const match = cleaned.match(/^([A-Za-z]+)/);
  return (match?.[1] || '').toUpperCase();
}

/** Map a statement to a configurable operation name. */
export function operationForStatement(stmt: string): string {
  const kind = statementKind(stmt);
  if (kind === 'WITH') {
    // A CTE can precede SELECT/INSERT/UPDATE/DELETE. Classify by the first top-level action keyword.
    const upper = stmt.toUpperCase();
    if (/\b(INSERT|UPDATE|DELETE)\b/.test(upper)) return 'SELECT';
    return 'SELECT';
  }
  if (kind === 'CREATE') {
    if (/^\s*CREATE\s+(UNIQUE\s+)?INDEX\b/i.test(stmt)) return 'INDEX';
    return 'CREATE';
  }
  if (kind === 'REPLACE') return 'INSERT';
  if (kind === 'BEGIN' || kind === 'COMMIT' || kind === 'ROLLBACK' || kind === 'SAVEPOINT' || kind === 'RELEASE') return 'TRANSACTION';
  if (['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'ALTER', 'DROP', 'EXPLAIN'].includes(kind)) {
    return kind === 'EXPLAIN' ? 'SELECT' : kind;
  }
  return kind || 'UNKNOWN';
}

export function validateSqlStatementSecurity(sql: string, options: { readOnly?: boolean; allowedOperations?: string[]; allowExplain?: boolean }): { statements: string[]; operations: string[] } {
  if (typeof sql !== 'string' || !sql.trim()) throw createHttpError(400, 'SQL query is required');
  if (sql.length > 100000) throw createHttpError(400, 'SQL query is too large');
  const statements = splitSqlStatements(sql);
  if (statements.length === 0) throw createHttpError(400, 'SQL query is empty');
  if (statements.length > 20) throw createHttpError(400, 'Too many SQL statements in one execution');
  const allowed = new Set((options.allowedOperations || ['SELECT']).map((x) => x.toUpperCase()));
  if (options.readOnly) {
    for (const op of ['INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'DROP', 'INDEX', 'TRANSACTION']) allowed.delete(op);
  }
  const operations: string[] = [];
  for (const stmt of statements) {
    const kind = statementKind(stmt);
    const blocked = ['ATTACH', 'DETACH', 'PRAGMA', 'VACUUM', 'REINDEX', 'LOAD_EXTENSION'];
    if (blocked.includes(kind) || /\b(LOAD_EXTENSION|ATTACH\s+DATABASE|DETACH\s+DATABASE|PRAGMA)\b/i.test(stmt)) {
      throw createHttpError(403, `SQL operation ${kind || 'UNKNOWN'} is not allowed`);
    }
    if (/\b(WRITEFILE|READFILE|LOAD_EXTENSION|FTS3_TOKENIZER)\s*\(/i.test(stmt)) {
      throw createHttpError(403, 'SQLite file and extension functions are not allowed');
    }
    const op = operationForStatement(stmt);
    if (kind === 'REPLACE') {
      if (!allowed.has('INSERT')) throw createHttpError(403, 'SQL operation INSERT is not allowed for this assessment');
      operations.push('INSERT');
      continue;
    }
    if (kind === 'WITH') {
      // Read-only assessments use PRAGMA query_only as the authoritative write blocker.
      // Write-enabled assessments can use data-changing CTEs when their write operation is allowed.
      if (!options.readOnly && !allowed.has('SELECT') && !allowed.has('UPDATE') && !allowed.has('INSERT') && !allowed.has('DELETE')) {
        throw createHttpError(403, 'SQL operation WITH is not allowed for this assessment');
      }
    }
    if (!allowed.has(op)) {
      throw createHttpError(403, `SQL operation ${op} is not allowed for this assessment`);
    }
    operations.push(op);
  }
  return { statements, operations };
}

export function pct(score: number, max: number): number {
  if (!max) return 0;
  return Math.round((score / max) * 10000) / 100;
}

export function sanitizeStringList(value: any): string[] {
  return Array.isArray(value) ? value.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
}
