process.env.NODE_ENV = 'test';
delete process.env.GEMINI_API_KEY;

const { executeSql } = require('../dist/databaseRound/services/sqlEngine.service');
const { normalizeAssessmentPayload, sanitizeAssessmentForCandidate } = require('../dist/databaseRound/services/assessment.service');
const { evaluateDatabaseSubmission } = require('../dist/databaseRound/services/evaluation.service');
const { validateSchemaDefinition } = require('../dist/databaseRound/services/sqlEngine.service');
const { normalizeDatasetRows } = require('../dist/databaseRound/services/utils');
const { SAMPLE_DB_ASSESSMENTS } = require('../dist/databaseRound/seed/sampleAssessments');

jest.setTimeout(180000);

describe('Database Round sample content', () => {
  test('contains all 15 sample assessments across the requested categories', () => {
    expect(SAMPLE_DB_ASSESSMENTS).toHaveLength(15);
    const categories = new Set(SAMPLE_DB_ASSESSMENTS.map((a) => a.category));
    for (const category of ['SQL Query Writing', 'Joins and Relationships', 'Aggregation and Grouping', 'Window Functions', 'Query Debugging', 'Query Optimization', 'Indexing', 'Database Design', 'ER Modeling', 'Normalization']) {
      expect(categories.has(category)).toBe(true);
    }
    expect(SAMPLE_DB_ASSESSMENTS.filter((a) => a.assessmentType === 'QUERY')).toHaveLength(5);
    expect(SAMPLE_DB_ASSESSMENTS.filter((a) => a.assessmentType === 'OPTIMIZATION')).toHaveLength(4);
    expect(SAMPLE_DB_ASSESSMENTS.filter((a) => a.assessmentType === 'DESIGN')).toHaveLength(5);
    expect(SAMPLE_DB_ASSESSMENTS.filter((a) => a.assessmentType === 'NORMALIZATION')).toHaveLength(1);
  });

  test('every sample normalizes, has valid evaluation marks, and keeps hidden material separable', () => {
    for (const sample of SAMPLE_DB_ASSESSMENTS) {
      const normalized = normalizeAssessmentPayload(sample, 'admin-test');
      expect(normalized.title).toBe(sample.title);
      expect(normalized.assessmentType).toBe(sample.assessmentType || normalized.assessmentType);
      const criteriaTotal = normalized.evaluationConfig.criteria.reduce((s, c) => s + c.maxMarks, 0);
      expect(criteriaTotal).toBe(normalized.maxMarks);
      expect(Array.isArray(normalized.testConfig.publicTests)).toBe(true);
      expect(Array.isArray(normalized.testConfig.hiddenTests)).toBe(true);
      if (normalized.assessmentType === 'QUERY' || normalized.assessmentType === 'OPTIMIZATION') {
        const schemaCheck = validateSchemaDefinition(normalized.databaseSchema);
        expect(schemaCheck.valid).toBe(true);
        expect(normalized.testConfig.hiddenTests.length).toBeGreaterThan(0);
        for (const t of normalized.testConfig.hiddenTests) {
          expect(Boolean(t.expected || t.expectedSql)).toBe(true);
        }
        // Hidden expected SQL and hidden datasets disappear from candidate view.
        const safe = sanitizeAssessmentForCandidate(normalized);
        expect(safe.testConfig.hiddenTests).toBeUndefined();
        expect(JSON.stringify(safe)).not.toContain('expectedSql');
      }
      if (normalized.assessmentType === 'DESIGN') {
        expect(normalized.designConfig.requiredEntities.length).toBeGreaterThan(0);
        expect(normalized.designConfig.requiredRelationships.length).toBeGreaterThan(0);
      }
      if (normalized.assessmentType === 'NORMALIZATION') {
        expect(normalized.normalizationConfig.requiredTables.length).toBeGreaterThan(0);
        expect(normalized.normalizationConfig.functionalDependencies.length).toBeGreaterThan(0);
      }
    }
  });

  test('all hidden query/optimization expected SQL runs successfully on hidden datasets', async () => {
    const queryLike = SAMPLE_DB_ASSESSMENTS.filter((a) => a.assessmentType === 'QUERY' || a.assessmentType === 'OPTIMIZATION');
    for (const assessment of queryLike) {
      for (const test of assessment.testConfig.hiddenTests) {
        const dataset = test.dataset
          ? { ...normalizeDatasetRows(assessment.initialDataset), ...normalizeDatasetRows(test.dataset) }
          : normalizeDatasetRows(assessment.initialDataset);
        const res = await executeSql({
          engine: 'sqlite', sql: test.expectedSql, schema: assessment.schema, dataset,
          setupSql: test.setupSql || '', readOnly: true, allowedOperations: ['SELECT'], timeoutMs: 3000, maxRows: 500,
        });
        expect({ title: assessment.title, test: test.name, error: res.error, success: res.success }).toEqual({ title: assessment.title, test: test.name, error: undefined, success: true });
      }
    }
  });

  test('normalization sample scores a correct 3NF decomposition at full marks', async () => {
    const assessment = SAMPLE_DB_ASSESSMENTS[14];
    const visualSchema = {
      tables: [
        { id: 'n1', name: 'students', columns: [{ id: 'a', name: 'id', type: 'INTEGER', primaryKey: true }, { id: 'b', name: 'name', type: 'TEXT' }, { id: 'c', name: 'email', type: 'TEXT', unique: true }] },
        { id: 'n2', name: 'instructors', columns: [{ id: 'd', name: 'id', type: 'INTEGER', primaryKey: true }, { id: 'e', name: 'name', type: 'TEXT' }, { id: 'f', name: 'email', type: 'TEXT', unique: true }] },
        { id: 'n3', name: 'courses', columns: [{ id: 'g', name: 'id', type: 'INTEGER', primaryKey: true }, { id: 'h', name: 'name', type: 'TEXT' }, { id: 'i', name: 'instructor_id', type: 'INTEGER', references: { table: 'instructors', column: 'id' } }] },
        { id: 'n4', name: 'enrollments', columns: [{ id: 'j', name: 'id', type: 'INTEGER', primaryKey: true }, { id: 'k', name: 'student_id', type: 'INTEGER', notNull: true, references: { table: 'students', column: 'id' } }, { id: 'l', name: 'course_id', type: 'INTEGER', notNull: true, references: { table: 'courses', column: 'id' } }, { id: 'm', name: 'enrollment_date', type: 'TEXT' }, { id: 'n', name: 'grade', type: 'TEXT' }], indexes: [{ columns: ['student_id'] }, { columns: ['course_id'] }] },
      ],
      relationships: [],
    };
    const ddl = 'CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE); CREATE TABLE instructors (id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE); CREATE TABLE courses (id INTEGER PRIMARY KEY, name TEXT, instructor_id INTEGER REFERENCES instructors(id)); CREATE TABLE enrollments (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id), course_id INTEGER NOT NULL REFERENCES courses(id), enrollment_date TEXT, grade TEXT); CREATE INDEX idx_enr_s ON enrollments(student_id); CREATE INDEX idx_enr_c ON enrollments(course_id);';
    const result = await evaluateDatabaseSubmission({ assessment, attempt: { _id: 'norm-1', visualSchema, generatedDDL: ddl } });
    expect(result.finalScore).toBe(100);
    expect(result.normalizationResult.targetNormalForm).toBe('3NF');
    expect(result.designResult.entitiesMissing).toEqual([]);
  });

  test('optimization starter queries fail equivalence or plan criteria before rewrite', async () => {
    const opt = SAMPLE_DB_ASSESSMENTS[6];
    const starter = await evaluateDatabaseSubmission({ assessment: opt, attempt: { _id: 'opt-starter', query: opt.starterQuery } });
    const rewritten = await evaluateDatabaseSubmission({
      assessment: opt,
      attempt: { _id: 'opt-good', query: "SELECT id, customer_id, total_amount FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' ORDER BY created_at ASC" },
    });
    expect(starter.finalScore).toBeLessThan(rewritten.finalScore);
    expect(rewritten.optimizationResult.after.analysis.fullScans).toBeLessThan(starter.optimizationResult.after.analysis.fullScans + 1);
  });
});
