import type { DatabaseColumn, DatabaseTable, VisualSchema } from './types';

export function createId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 100000).toString(36)}`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '—';
  const n = Number(ms);
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`;
}

export function formatDdlValue(value: any): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function quoteIdentifier(name: string, dialect = 'sqlite'): string {
  const safe = String(name || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(safe)) throw new Error(`Invalid identifier: ${safe}`);
  return dialect === 'mysql' ? `\`${safe}\`` : `"${safe}"`;
}

export function generateTableSql(table: DatabaseTable, dialect = 'sqlite'): string {
  const columns = (table.columns || []).filter((c) => String(c.name || '').trim());
  if (!columns.length) return '';
  const defs = columns.map((c) => {
    const parts = [quoteIdentifier(c.name, dialect)];
    parts.push(String(c.type || 'TEXT'));
    if (c.primaryKey) parts.push('PRIMARY KEY');
    if (c.notNull && !c.primaryKey) parts.push('NOT NULL');
    if (c.unique && !c.primaryKey) parts.push('UNIQUE');
    if (c.defaultValue !== undefined && c.defaultValue !== null && String(c.defaultValue) !== '') {
      const raw = String(c.defaultValue);
      parts.push(`DEFAULT ${/^(CURRENT_TIMESTAMP|CURRENT_DATE|NULL|TRUE|FALSE)$/i.test(raw) ? raw : formatDdlValue(c.defaultValue)}`);
    }
    if (c.references?.table) {
      parts.push(`REFERENCES ${quoteIdentifier(c.references.table, dialect)}(${quoteIdentifier(c.references.column || 'id', dialect)})`);
    }
    return `  ${parts.join(' ')}`;
  });
  const statements = [`CREATE TABLE ${quoteIdentifier(table.name, dialect)} (\n${defs.join(',\n')}\n)`];
  for (const idx of table.indexes || []) {
    const idxCols = (idx.columns || []).map((c) => String(c || '').trim()).filter(Boolean);
    if (!idxCols.length) continue;
    const idxName = idx.name || `idx_${table.name}_${idxCols.join('_')}`;
    statements.push(`CREATE ${idx.unique ? 'UNIQUE ' : ''}INDEX ${quoteIdentifier(idxName, dialect)} ON ${quoteIdentifier(table.name, dialect)} (${idxCols.map((c) => quoteIdentifier(c, dialect)).join(', ')})`);
  }
  return statements.join(';\n');
}

export function visualSchemaToSql(visual: VisualSchema | null | undefined, dialect = 'sqlite'): string {
  const tables = Array.isArray(visual?.tables) ? visual.tables : [];
  const parts: string[] = [];
  for (const table of tables) {
    if (!String(table.name || '').trim() || !(table.columns || []).length) continue;
    try {
      const ddl = generateTableSql(table, dialect);
      if (ddl) parts.push(ddl);
    } catch {
      // Invalid identifiers are reported by schema validation, not during live typing.
    }
  }
  return parts.join(';\n') + (parts.length ? ';' : '');
}

export function buildVisualFromSchema(schemaInput: any, dialect = 'sqlite'): VisualSchema {
  void dialect;
  const rawTables = Array.isArray(schemaInput?.tables) ? schemaInput.tables : [];
  const tables: DatabaseTable[] = rawTables.map((t: any, i: number) => ({
    id: createId('table'),
    name: String(t?.name || ''),
    columns: (Array.isArray(t?.columns) ? t.columns : []).map((c: any) => ({
      id: createId('col'),
      name: String(c?.name || ''),
      type: String(c?.type || 'TEXT'),
      primaryKey: Boolean(c?.primaryKey),
      notNull: Boolean(c?.notNull),
      unique: Boolean(c?.unique),
      defaultValue: c?.defaultValue,
      autoIncrement: Boolean(c?.autoIncrement),
      references: c?.references || null,
    })),
    indexes: Array.isArray(t?.indexes) ? t.indexes.map((idx: any) => ({ ...idx, columns: Array.isArray(idx?.columns) ? idx.columns : [] })) : [],
    constraints: Array.isArray(t?.constraints) ? t.constraints : [],
    x: 80 + (i % 3) * 300,
    y: 80 + Math.floor(i / 3) * 250,
  }));
  const relationships: any[] = [];
  for (const table of tables) {
    for (const col of table.columns) {
      if (col.references?.table) {
        relationships.push({
          id: createId('rel'),
          fromTable: table.name,
          fromColumn: col.name,
          toTable: col.references.table,
          toColumn: col.references.column || 'id',
          type: 'many-to-one',
        });
      }
    }
  }
  return { name: String(schemaInput?.name || 'designed_db'), tables, relationships };
}

export function normalizeVisualSchema(visual: any): VisualSchema {
  const source = visual && typeof visual === 'object' ? visual : {};
  const tables: DatabaseTable[] = (Array.isArray(source.tables) ? source.tables : []).map((t: any, i: number) => ({
    id: String(t?.id || `table-${i + 1}`),
    name: String(t?.name || ''),
    columns: (Array.isArray(t?.columns) ? t.columns : []).map((c: any, j: number) => ({
      id: String(c?.id || `col-${i + 1}-${j + 1}`),
      name: String(c?.name || ''),
      type: String(c?.type || 'TEXT'),
      primaryKey: Boolean(c?.primaryKey),
      notNull: Boolean(c?.notNull),
      unique: Boolean(c?.unique),
      defaultValue: c?.defaultValue,
      autoIncrement: Boolean(c?.autoIncrement),
      references: c?.references?.table ? { table: String(c.references.table), column: String(c.references.column || 'id') } : null,
    })),
    indexes: Array.isArray(t?.indexes) ? t.indexes : [],
    constraints: Array.isArray(t?.constraints) ? t.constraints : [],
    x: Number.isFinite(Number(t?.x)) ? Number(t.x) : 80 + (i % 3) * 300,
    y: Number.isFinite(Number(t?.y)) ? Number(t.y) : 80 + Math.floor(i / 3) * 250,
  }));
  const tableNames = new Set(tables.map((t) => t.name.toLowerCase()));
  const relationships: any[] = [];
  if (Array.isArray(source.relationships) && source.relationships.length) {
    for (const rel of source.relationships) {
      if (!rel) continue;
      relationships.push({
        id: String(rel.id || createId('rel')),
        fromTable: String(rel.fromTable || ''),
        fromColumn: String(rel.fromColumn || ''),
        toTable: String(rel.toTable || ''),
        toColumn: String(rel.toColumn || 'id'),
        type: String(rel.type || 'many-to-one'),
      });
    }
  } else {
    for (const table of tables) {
      for (const col of table.columns) {
        if (col.references?.table && tableNames.has(col.references.table.toLowerCase())) {
          relationships.push({ id: createId('rel'), fromTable: table.name, fromColumn: col.name, toTable: col.references.table, toColumn: col.references.column || 'id', type: 'many-to-one' });
        }
      }
    }
  }
  // Keep inline foreign keys in sync with relationships.
  for (const rel of relationships) {
    const from = tables.find((t) => t.name === rel.fromTable);
    const col = from?.columns.find((c) => c.name === rel.fromColumn);
    if (col && rel.toTable) col.references = { table: rel.toTable, column: rel.toColumn || 'id' };
  }
  return { name: String(source.name || 'designed_db'), tables, relationships };
}

export function addTableToVisual(visual: VisualSchema, name = 'new_table'): VisualSchema {
  const existing = new Set(visual.tables.map((t) => t.name.toLowerCase()));
  let nextName = name;
  let n = 2;
  while (existing.has(nextName.toLowerCase())) nextName = `${name}_${n++}`;
  const table: DatabaseTable = {
    id: createId('table'),
    name: nextName,
    columns: [
      { id: createId('col'), name: 'id', type: 'INTEGER', primaryKey: true, notNull: true },
      { id: createId('col'), name: 'name', type: 'TEXT', notNull: true },
      { id: createId('col'), name: 'created_at', type: 'TEXT' },
    ],
    indexes: [],
    x: 80 + (visual.tables.length % 3) * 290,
    y: 80 + Math.floor(visual.tables.length / 3) * 240,
  };
  return { ...visual, tables: [...visual.tables, table] };
}

export function addColumnToTable(visual: VisualSchema, tableId: string): VisualSchema {
  return {
    ...visual,
    tables: visual.tables.map((t) => {
      if (t.id !== tableId) return t;
      const existing = new Set(t.columns.map((c) => c.name.toLowerCase()));
      let name = 'new_column';
      let n = 2;
      while (existing.has(name.toLowerCase())) name = `new_column_${n++}`;
      return { ...t, columns: [...t.columns, { id: createId('col'), name, type: 'TEXT', notNull: false, unique: false, primaryKey: false, references: null }] };
    }),
  };
}

export function removeColumnFromTable(visual: VisualSchema, tableId: string, columnId: string): VisualSchema {
  const target = visual.tables.find((t) => t.id === tableId);
  const removedName = target?.columns.find((c) => c.id === columnId)?.name;
  const tables = visual.tables.map((t) => (t.id === tableId ? { ...t, columns: t.columns.filter((c) => c.id !== columnId) } : t));
  const relationships = visual.relationships.filter((r) => !(r.fromTable === target?.name && r.fromColumn === removedName));
  return { ...visual, tables, relationships };
}

export function updateTableInVisual(visual: VisualSchema, tableId: string, patch: Partial<DatabaseTable>): VisualSchema {
  const target = visual.tables.find((t) => t.id === tableId);
  const oldName = target?.name;
  const tables = visual.tables.map((t) => (t.id === tableId ? { ...t, ...patch } : t));
  let relationships = visual.relationships;
  if (patch.name !== undefined && oldName && patch.name !== oldName) {
    relationships = relationships.map((r) => ({
      ...r,
      fromTable: r.fromTable === oldName ? patch.name as string : r.fromTable,
      toTable: r.toTable === oldName ? patch.name as string : r.toTable,
    }));
    for (const t of tables) {
      for (const c of t.columns) {
        if (c.references?.table === oldName) c.references = { ...c.references, table: patch.name as string };
      }
    }
  }
  return { ...visual, tables, relationships };
}

export function updateColumnInVisual(visual: VisualSchema, tableId: string, columnId: string, patch: Partial<DatabaseColumn>): VisualSchema {
  const table = visual.tables.find((t) => t.id === tableId);
  const oldCol = table?.columns.find((c) => c.id === columnId);
  const tables = visual.tables.map((t) => (t.id === tableId ? { ...t, columns: t.columns.map((c) => (c.id === columnId ? { ...c, ...patch } : c)) } : t));
  let relationships = visual.relationships;
  if (oldCol && patch.name !== undefined && patch.name !== oldCol.name && table) {
    relationships = relationships.map((r) => (r.fromTable === table.name && r.fromColumn === oldCol.name ? { ...r, fromColumn: patch.name as string } : r));
  }
  if (oldCol && patch.references !== undefined && table) {
    const existing = relationships.filter((r) => !(r.fromTable === table.name && r.fromColumn === oldCol.name));
    if (patch.references?.table) {
      existing.push({ id: createId('rel'), fromTable: table.name, fromColumn: oldCol.name, toTable: patch.references.table, toColumn: patch.references.column || 'id', type: 'many-to-one' });
    }
    relationships = existing;
  }
  return { ...visual, tables, relationships };
}

export function removeTableFromVisual(visual: VisualSchema, tableId: string): VisualSchema {
  const target = visual.tables.find((t) => t.id === tableId);
  if (!target) return visual;
  const tables = visual.tables.filter((t) => t.id !== tableId).map((t) => ({
    ...t,
    columns: t.columns.map((c) => (c.references?.table === target.name ? { ...c, references: null } : c)),
  }));
  const relationships = visual.relationships.filter((r) => r.fromTable !== target.name && r.toTable !== target.name);
  return { ...visual, tables, relationships };
}

export function addRelationshipToVisual(visual: VisualSchema, fromTable: string, fromColumn: string, toTable: string, toColumn = 'id'): VisualSchema {
  if (!fromTable || !toTable) return visual;
  const exists = visual.relationships.some((r) => r.fromTable === fromTable && r.fromColumn === fromColumn && r.toTable === toTable);
  const relationships = exists ? visual.relationships : [...visual.relationships, { id: createId('rel'), fromTable, fromColumn, toTable, toColumn, type: 'many-to-one' }];
  return normalizeVisualSchema({ ...visual, relationships });
}

export function removeRelationshipFromVisual(visual: VisualSchema, relationshipId: string): VisualSchema {
  const relationships = visual.relationships.filter((r) => r.id !== relationshipId);
  return normalizeVisualSchema({ ...visual, relationships });
}

/** Basic CREATE TABLE importer for the admin schema builder. */
export function parseSqlSchema(sql: string): VisualSchema {
  const tables: DatabaseTable[] = [];
  const relationships: any[] = [];
  const regex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?([A-Za-z_][A-Za-z0-9_]*)[`"\]]?\s*\(([\s\S]*?)\)\s*;/gi;
  let match: RegExpExecArray | null;
  let tableIndex = 0;
  while ((match = regex.exec(String(sql || ''))) !== null) {
    const tableName = match[1];
    const body = match[2];
    const parts = splitTopLevelCommas(body);
    const columns: DatabaseColumn[] = [];
    const compositePk: string[] = [];
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (!part) continue;
      const pkMatch = part.match(/^(?:CONSTRAINT\s+\w+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (pkMatch) {
        pkMatch[1].split(',').forEach((c) => compositePk.push(c.trim().replace(/[`"\]]/g, '').replace(/^\[/g, '')));
        continue;
      }
      const fkMatch = part.match(/^(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+[`"\[]?(\w+)[`"\]]?\s*\(([^)]+)\)/i);
      if (fkMatch) {
        const colName = fkMatch[1].trim().replace(/[`"\]]/g, '');
        const target = fkMatch[2];
        const targetCol = fkMatch[3].trim().replace(/[`"\]]/g, '');
        const existing = columns.find((c) => c.name.toLowerCase() === colName.toLowerCase());
        if (existing) existing.references = { table: target, column: targetCol };
        else relationships.push({ fromTable: tableName, fromColumn: colName, toTable: target, toColumn: targetCol, type: 'many-to-one' });
        continue;
      }
      if (/^(UNIQUE|CHECK|INDEX|KEY)\b/i.test(part)) continue;
      const colMatch = part.match(/^[`"\[]?([A-Za-z_][A-Za-z0-9_]*)[`"\]]?\s+([A-Za-z]+(?:\s*\([^)]*\))?)([\s\S]*)$/);
      if (!colMatch) continue;
      const name = colMatch[1];
      const type = colMatch[2].replace(/\s+/g, '').toUpperCase();
      const rest = colMatch[3] || '';
      const references = rest.match(/REFERENCES\s+[`"\[]?(\w+)[`"\]]?(?:\s*\(([^)]+)\))?/i);
      const defMatch = rest.match(/DEFAULT\s+('(?:[^']|'')*'|[^\s,]+)/i);
      let defaultValue: any = undefined;
      if (defMatch) {
        const d = defMatch[1];
        defaultValue = /^'.*'$/.test(d) ? d.slice(1, -1).replace(/''/g, "'") : (/^-?\d+(\.\d+)?$/.test(d) ? Number(d) : d);
      }
      columns.push({
        id: createId('col'),
        name,
        type,
        primaryKey: /\bPRIMARY\s+KEY\b/i.test(rest),
        notNull: /\bNOT\s+NULL\b/i.test(rest),
        unique: /\bUNIQUE\b/i.test(rest),
        defaultValue,
        autoIncrement: /\bAUTOINCREMENT\b|\bAUTO_INCREMENT\b/i.test(rest),
        references: references ? { table: references[1], column: (references[2] || 'id').trim().replace(/[`"\]]/g, '') } : null,
      });
      if (references) relationships.push({ fromTable: tableName, fromColumn: name, toTable: references[1], toColumn: (references[2] || 'id').trim().replace(/[`"\]]/g, ''), type: 'many-to-one' });
    }
    for (const pkCol of compositePk) {
      const col = columns.find((c) => c.name.toLowerCase() === pkCol.toLowerCase());
      if (col) { col.primaryKey = true; col.notNull = true; }
    }
    tables.push({ id: createId('table'), name: tableName, columns, indexes: [], x: 80 + (tableIndex % 3) * 290, y: 80 + Math.floor(tableIndex / 3) * 240 });
    tableIndex += 1;
  }
  return normalizeVisualSchema({ name: 'imported_db', tables, relationships });
}

function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; current += ch; continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue; }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

export function formatSql(sql: string): string {
  const input = String(sql || '');
  if (!input.trim()) return input;
  const keywords = ['SELECT', 'FROM', 'WHERE', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL JOIN', 'JOIN', 'ON', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'CREATE TABLE', 'CREATE INDEX', 'ALTER TABLE', 'DROP TABLE', 'WITH', 'UNION ALL', 'UNION', 'AND', 'OR', 'AS', 'DESC', 'ASC', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END'];
  let out = input.replace(/\s+/g, ' ').trim();
  for (const kw of keywords) {
    const re = new RegExp(`\\b${kw.replace(' ', '\\s+')}\\b`, 'gi');
    out = out.replace(re, kw);
  }
  out = out.replace(/\s+(FROM|WHERE|INNER JOIN|LEFT JOIN|RIGHT JOIN|FULL JOIN|JOIN|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|UNION ALL|UNION)\b/g, '\n$1');
  out = out.replace(/\n(INNER JOIN|LEFT JOIN|RIGHT JOIN|FULL JOIN|JOIN)\b/g, '\n$1');
  return out.trim();
}

export function sortResultRows(rows: any[][], columnIndex: number, direction: 'asc' | 'desc'): any[][] {
  const copy = [...(rows || [])];
  copy.sort((a, b) => {
    const av = a?.[columnIndex];
    const bv = b?.[columnIndex];
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return direction === 'asc' ? av - bv : bv - av;
    const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    return direction === 'asc' ? cmp : -cmp;
  });
  return copy;
}

export function paginateRows(rows: any[][], page: number, pageSize: number): { rows: any[][]; page: number; totalPages: number; totalRows: number; startIndex: number } {
  const totalRows = (rows || []).length;
  const totalPages = Math.max(1, Math.ceil(totalRows / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { rows: (rows || []).slice(start, start + pageSize), page: safePage, totalPages, totalRows, startIndex: start };
}

export function rowsToCsv(columns: string[], rows: any[][]): string {
  const escape = (v: any) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(escape).join(','), ...(rows || []).map((r) => r.map(escape).join(','))].join('\n');
}

export function buildSqlCompletions(schema: any): Array<{ label: string; detail: string; insertText: string }> {
  const out: Array<{ label: string; detail: string; insertText: string }> = [];
  for (const t of Array.isArray(schema?.tables) ? schema.tables : []) {
    if (!t?.name) continue;
    out.push({ label: t.name, detail: 'table', insertText: t.name });
    for (const c of t.columns || []) {
      if (!c?.name) continue;
      out.push({ label: c.name, detail: `${t.name}.${c.name} (${c.type || 'TEXT'})`, insertText: c.name });
    }
  }
  return out;
}

export function computeBestScores(history: any): Record<string, { best: number | null; attempts: number; completed: number }> {
  const out: Record<string, { best: number | null; attempts: number; completed: number }> = {};
  for (const a of history?.attempts || []) {
    const key = String(a.assessmentId);
    if (!out[key]) out[key] = { best: null, attempts: 0, completed: 0 };
    out[key].attempts += 1;
    if (a.status === 'EVALUATED') {
      out[key].completed += 1;
      if (typeof a.percentage === 'number') out[key].best = Math.max(out[key].best ?? 0, a.percentage);
    }
  }
  return out;
}

export const DB_ENGINE_LABELS: Record<string, string> = {
  sqlite: 'SQLite (isolated local)',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
};

export const DB_CATEGORIES = [
  'SQL Query Writing', 'Joins and Relationships', 'Aggregation and Grouping', 'Subqueries and CTEs', 'Window Functions',
  'Query Debugging', 'Query Optimization', 'Indexing', 'Database Design', 'ER Modeling', 'Normalization', 'Transactions and Concurrency',
];
export const DB_DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
export const DB_TYPES = [
  { value: 'INTEGER', label: 'INTEGER' }, { value: 'BIGINT', label: 'BIGINT' }, { value: 'TEXT', label: 'TEXT' },
  { value: 'VARCHAR(255)', label: 'VARCHAR(255)' }, { value: 'REAL', label: 'REAL' }, { value: 'DECIMAL(10,2)', label: 'DECIMAL(10,2)' },
  { value: 'BOOLEAN', label: 'BOOLEAN' }, { value: 'DATE', label: 'DATE' }, { value: 'TIMESTAMP', label: 'TIMESTAMP' }, { value: 'JSON', label: 'JSON' },
];
