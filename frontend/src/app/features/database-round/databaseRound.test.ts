import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumnToTable,
  addRelationshipToVisual,
  addTableToVisual,
  buildSqlCompletions,
  computeBestScores,
  formatClock,
  formatSql,
  normalizeVisualSchema,
  paginateRows,
  parseSqlSchema,
  rowsToCsv,
  sortResultRows,
  visualSchemaToSql,
} from './utils';

test('generates SQL DDL with primary keys, constraints, foreign keys, and indexes', () => {
  const visual = normalizeVisualSchema({
    name: 'shop',
    tables: [
      { name: 'customers', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'email', type: 'TEXT', unique: true, notNull: true }] },
      { name: 'orders', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'customer_id', type: 'INTEGER', notNull: true, references: { table: 'customers', column: 'id' } }, { name: 'status', type: 'TEXT', defaultValue: 'pending' }], indexes: [{ columns: ['customer_id'], unique: false }] },
    ],
  });
  const sql = visualSchemaToSql(visual);
  assert.match(sql, /CREATE TABLE "customers"/);
  assert.match(sql, /"id" INTEGER PRIMARY KEY/);
  assert.match(sql, /"email" TEXT UNIQUE NOT NULL/);
  assert.match(sql, /"customer_id" INTEGER NOT NULL REFERENCES "customers"\("id"\)/);
  assert.match(sql, /"status" TEXT DEFAULT 'pending'/);
  assert.match(sql, /CREATE INDEX "idx_orders_customer_id" ON "orders" \("customer_id"\)/);
});

test('edits visual schema tables, columns, and relationships', () => {
  let visual = normalizeVisualSchema({ tables: [], relationships: [] });
  visual = addTableToVisual(visual, 'users');
  assert.equal(visual.tables.length, 1);
  assert.equal(visual.tables[0].name, 'users');
  visual = addColumnToTable(visual, visual.tables[0].id!);
  assert.equal(visual.tables[0].columns.length, 4);
  visual = addTableToVisual(visual, 'posts');
  visual = addRelationshipToVisual(visual, 'posts', 'user_id', 'users', 'id');
  assert.equal(visual.relationships.length, 1);
  assert.deepEqual(visual.tables[1].columns.find((c) => c.name === 'user_id')?.references, { table: 'users', column: 'id' });
});

test('imports CREATE TABLE SQL into a visual schema including foreign keys', () => {
  const parsed = parseSqlSchema(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL);
    CREATE TABLE posts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title VARCHAR(200) NOT NULL,
      status TEXT DEFAULT 'draft',
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);
  assert.equal(parsed.tables.length, 2);
  assert.equal(parsed.tables[0].columns.find((c) => c.name === 'email')?.unique, true);
  const posts = parsed.tables[1];
  assert.equal(posts.columns.find((c) => c.name === 'user_id')?.references?.table, 'users');
  assert.equal(posts.columns.find((c) => c.name === 'status')?.defaultValue, 'draft');
});

test('sorts, paginates, and exports result rows deterministically', () => {
  const rows = [[3, 'c'], [1, 'a'], [2, 'b'], [4, 'd']];
  assert.deepEqual(sortResultRows(rows, 0, 'asc').map((r) => r[0]), [1, 2, 3, 4]);
  assert.deepEqual(sortResultRows(rows, 1, 'desc').map((r) => r[1]), ['d', 'c', 'b', 'a']);
  const page = paginateRows(rows, 2, 2);
  assert.deepEqual(page.rows, [[2, 'b'], [4, 'd']]);
  assert.equal(page.totalPages, 2);
  assert.equal(page.totalRows, 4);
  const csv = rowsToCsv(['id', 'name'], [[1, 'A, B'], [2, 'say "hi"']]);
  assert.equal(csv, 'id,name\n1,"A, B"\n2,"say ""hi"""');
});

test('formats SQL, clocks, completions, and best scores', () => {
  assert.equal(formatClock(3661), '01:01:01');
  assert.equal(formatClock(65), '01:05');
  assert.match(formatSql('select name from users where id = 1 order by name desc'), /SELECT name\nFROM users\nWHERE id = 1\nORDER BY name DESC/);
  const completions = buildSqlCompletions({ tables: [{ name: 'users', columns: [{ name: 'id', type: 'INTEGER' }] }] });
  assert.ok(completions.some((c) => c.label === 'users' && c.detail === 'table'));
  assert.ok(completions.some((c) => c.label === 'id'));
  const stats = computeBestScores({ attempts: [{ assessmentId: 'a', status: 'EVALUATED', percentage: 60 }, { assessmentId: 'a', status: 'EVALUATED', percentage: 80 }, { assessmentId: 'b', status: 'IN_PROGRESS', percentage: null }] });
  assert.equal(stats.a.best, 80);
  assert.equal(stats.a.attempts, 2);
  assert.equal(stats.b.attempts, 1);
});
