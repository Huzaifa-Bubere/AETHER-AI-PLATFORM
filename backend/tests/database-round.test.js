process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'db-test-access-only';
process.env.JWT_REFRESH_SECRET = 'db-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const assessmentService = require('../dist/databaseRound/services/assessment.service');
const attemptService = require('../dist/databaseRound/services/attempt.service');
const { executeSql } = require('../dist/databaseRound/services/sqlEngine.service');
const { compareQueryResults, evaluateDatabaseSubmission } = require('../dist/databaseRound/services/evaluation.service');
const { SAMPLE_DB_ASSESSMENTS } = require('../dist/databaseRound/seed/sampleAssessments');

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-db@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

afterEach(() => jest.restoreAllMocks());

describe('database round route authorization', () => {
  test('candidate routes reject admins and anonymous requests', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue([]);
    const res = await request(app).get('/api/database/assessments').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/database/assessments').set('Authorization', adminToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/database/assessments');
    expect(anon.status).toBe(401);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(assessmentService, 'listAssessmentsAdmin').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/database/assessments').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/database/assessments').set('Authorization', userToken);
    expect(denied.status).toBe(403);
  });

  test('route maps service errors and ownership errors', async () => {
    const token = signInAs('user');
    jest.spyOn(attemptService, 'executeAttemptQuery').mockRejectedValue(Object.assign(new Error('SQL operation UPDATE is not allowed'), { statusCode: 403 }));
    const res = await request(app)
      .post('/api/database/attempts/507f1f77bcf86cd799439055/query/execute')
      .set('Authorization', token)
      .send({ sql: 'UPDATE employees SET salary = 1' });
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);

    jest.spyOn(attemptService, 'getAttempt').mockRejectedValue(Object.assign(new Error('Attempt not found'), { statusCode: 404 }));
    const notFound = await request(app).get('/api/database/attempts/507f1f77bcf86cd799439055').set('Authorization', token);
    expect(notFound.status).toBe(404);
  });

  test('admin publish and seed endpoints map to services', async () => {
    const adminToken = signInAs('admin');
    const publishSpy = jest.spyOn(assessmentService, 'publishAssessment').mockResolvedValue({ _id: 'a1', status: 'PUBLISHED' });
    const res = await request(app).post('/api/admin/database/assessments/507f1f77bcf86cd799439099/publish').set('Authorization', adminToken).send({});
    expect(res.status).toBe(200);
    expect(publishSpy).toHaveBeenCalled();
  });
});

describe('candidate sanitization and result comparison', () => {
  test('candidate assessment view strips hidden tests and hidden structural rules', () => {
    const assessment = SAMPLE_DB_ASSESSMENTS[0];
    assessment.designConfig = { hiddenRules: [{ rule: 'requiresTable', table: 'secret_table' }] };
    const safe = assessmentService.sanitizeAssessmentForCandidate(assessment);
    expect(safe.testConfig.hiddenTests).toBeUndefined();
    expect(safe.testConfig.hiddenTestCount).toBeGreaterThan(0);
    expect(JSON.stringify(safe)).not.toContain('secret_table');
    expect(safe.designConfig.hiddenRules).toBeUndefined();
    expect(safe.schema.tables.length).toBeGreaterThan(0);
  });

  test('deterministic comparison supports order, column names, tolerance, NULL and duplicates', () => {
    const base = { columns: ['name', 'amount'], rows: [['A', 10], ['B', null]] };
    expect(compareQueryResults({ columns: ['name', 'amount'], rows: [['B', null], ['A', 10.004]] }, base, { ordered: false, numericTolerance: 0.01 }).passed).toBe(true);
    expect(compareQueryResults({ columns: ['name', 'amount'], rows: [['A', 10], ['B', null]] }, base, { ordered: true }).passed).toBe(true);
    expect(compareQueryResults({ columns: ['name', 'amount'], rows: [['B', null], ['A', 10]] }, base, { ordered: true }).passed).toBe(false);
    expect(compareQueryResults({ columns: ['wrong', 'amount'], rows: base.rows }, base, { columnNames: true }).passed).toBe(false);
    expect(compareQueryResults({ columns: ['name', 'amount'], rows: [['A', 10], ['A', 10]] }, base, {}).passed).toBe(false);
    expect(compareQueryResults({ columns: ['name', 'amount'], rows: [['A', 10], ['B', 0]] }, base, { nullsEqual: true }).passed).toBe(false);
  });
});

describe('isolated SQL execution engine', () => {
  const assessment = SAMPLE_DB_ASSESSMENTS[0];

  test('runs SELECT in a fresh in-memory database and returns columns and rows', async () => {
    const res = await executeSql({
      engine: 'sqlite', sql: 'SELECT COUNT(*) AS total FROM employees', schema: assessment.schema, dataset: assessment.initialDataset,
      readOnly: true, allowedOperations: ['SELECT'], maxRows: 10,
    });
    expect(res.success).toBe(true);
    expect(res.columns).toEqual(['total']);
    expect(res.rows).toEqual([[6]]);
  });

  test('read-only assessments block writes at SQLite engine level even through a WITH statement', async () => {
    const res = await executeSql({
      engine: 'sqlite', sql: 'WITH x AS (SELECT 1) DELETE FROM employees', schema: assessment.schema, dataset: assessment.initialDataset,
      readOnly: true, allowedOperations: ['SELECT'],
    });
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/readonly|read-only/i);
  });

  test('write-enabled design executions can create tables and indexes in isolation', async () => {
    const res = await executeSql({
      engine: 'sqlite', sql: 'CREATE TABLE members (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL); CREATE INDEX idx_members_email ON members(email);',
      schema: {}, dataset: {}, readOnly: false, allowedOperations: ['CREATE', 'INDEX'], collectSchema: true,
    });
    expect(res.success).toBe(true);
    expect((res.schema || []).some((s) => s.type === 'table' && s.name === 'members')).toBe(true);
    expect((res.schema || []).some((s) => s.type === 'index' && s.name === 'idx_members_email')).toBe(true);
  });

  test('slow queries are stopped by the worker timeout', async () => {
    const res = await executeSql({
      engine: 'sqlite', sql: 'WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt) SELECT x FROM cnt', schema: {}, dataset: {},
      readOnly: true, allowedOperations: ['SELECT'], timeoutMs: 300,
    });
    expect(res.success).toBe(false);
    expect(res.timedOut).toBe(true);
  });

  test('non-SQLite engine is rejected clearly when no provider is configured', async () => {
    await expect(executeSql({ engine: 'postgresql', sql: 'SELECT 1', schema: {}, dataset: {}, readOnly: true, allowedOperations: ['SELECT'] }))
      .rejects.toThrow(/not available/i);
  });
});

describe('evaluation engine', () => {
  test('correct query passes public and hidden tests with full score', async () => {
    const assessment = SAMPLE_DB_ASSESSMENTS[0];
    const sql = "SELECT name, department, salary FROM employees e WHERE salary > (SELECT AVG(salary) FROM employees e2 WHERE e2.department = e.department) ORDER BY salary DESC, name ASC";
    const result = await evaluateDatabaseSubmission({ assessment, attempt: { _id: 'test-1', query: sql } });
    expect(result.finalScore).toBe(100);
    expect(result.hiddenSummary).toEqual({ total: 2, passed: 2, failed: 0 });
    expect(result.publicTestResults[0].passed).toBe(true);
    // Hidden results are summaries only: no hidden datasets or expected rows leak.
    for (const hidden of result.hiddenResults) {
      expect(hidden.expected).toBeUndefined();
      expect(hidden.actual).toBeUndefined();
      expect(hidden.dataset).toBeUndefined();
    }
  });

  test('wrong query fails tests and scores lower than correct query', async () => {
    const assessment = SAMPLE_DB_ASSESSMENTS[1];
    const result = await evaluateDatabaseSubmission({ assessment, attempt: { _id: 'test-2', query: "SELECT c.name AS customer_name, COUNT(o.id) AS total_orders, SUM(o.total_amount) AS total_spent FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total_spent DESC, customer_name ASC" } });
    expect(result.finalScore).toBeLessThan(60);
    expect(result.hiddenSummary.failed).toBeGreaterThan(0);
  });

  test('optimization preserves results, rewards index use, and rejects result-changing rewrites', async () => {
    const assessment = SAMPLE_DB_ASSESSMENTS[6];
    const goodSql = "SELECT id, customer_id, total_amount FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' ORDER BY created_at ASC";
    const good = await evaluateDatabaseSubmission({ assessment, attempt: { _id: 'test-3', query: goodSql } });
    expect(good.optimizationResult.equivalent).toBe(true);
    expect(good.optimizationResult.after.analysis.fullScans).toBe(0);
    expect(good.optimizationResult.after.analysis.indexUses).toBeGreaterThan(0);
    expect(good.finalScore).toBe(100);

    const bad = await evaluateDatabaseSubmission({ assessment, attempt: { _id: 'test-4', query: "SELECT id, customer_id, total_amount FROM orders WHERE created_at >= '2026-01-01' ORDER BY created_at ASC" } });
    expect(bad.optimizationResult.equivalent).toBe(false);
    expect(bad.finalScore).toBeLessThan(good.finalScore);
  });

  test('database design evaluation scores complete schemas high and incomplete schemas lower', async () => {
    const lib = SAMPLE_DB_ASSESSMENTS[9];
    const complete = {
      tables: [
        { id: 't1', name: 'members', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true, notNull: true }, { name: 'name', type: 'TEXT', notNull: true }, { name: 'email', type: 'TEXT', unique: true, notNull: true }] },
        { id: 't2', name: 'books', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true, notNull: true }, { name: 'title', type: 'TEXT', notNull: true }, { name: 'isbn', type: 'TEXT', unique: true, notNull: true }, { name: 'author', type: 'TEXT' }] },
        { id: 't3', name: 'loans', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true, notNull: true }, { name: 'member_id', type: 'INTEGER', notNull: true, references: { table: 'members', column: 'id' } }, { name: 'book_id', type: 'INTEGER', notNull: true, references: { table: 'books', column: 'id' } }, { name: 'loan_date', type: 'TEXT' }, { name: 'due_date', type: 'TEXT' }, { name: 'return_date', type: 'TEXT' }], indexes: [{ columns: ['member_id'] }, { columns: ['book_id'] }] },
      ],
      relationships: [],
    };
    const ddl = 'CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL); CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT NOT NULL, isbn TEXT UNIQUE NOT NULL, author TEXT); CREATE TABLE loans (id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id), book_id INTEGER NOT NULL REFERENCES books(id), loan_date TEXT, due_date TEXT, return_date TEXT); CREATE INDEX idx_loans_member ON loans(member_id); CREATE INDEX idx_loans_book ON loans(book_id);';
    const good = await evaluateDatabaseSubmission({ assessment: lib, attempt: { _id: 'test-5', visualSchema: complete, generatedDDL: ddl } });
    expect(good.finalScore).toBeGreaterThanOrEqual(90);
    expect(good.designResult.ddlValid).toBe(true);

    const incomplete = await evaluateDatabaseSubmission({ assessment: lib, attempt: { _id: 'test-6', visualSchema: { tables: [{ name: 'members', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT' }] }], relationships: [] }, generatedDDL: 'CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT);' } });
    expect(incomplete.finalScore).toBeLessThan(good.finalScore);
    expect(incomplete.designResult.entitiesMissing).toContain('books');
  });
});
