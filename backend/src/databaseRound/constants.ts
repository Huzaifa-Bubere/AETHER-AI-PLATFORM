/** AETHER Database Round constants. */

export const DB_CATEGORIES = [
  'SQL Query Writing',
  'Joins and Relationships',
  'Aggregation and Grouping',
  'Subqueries and CTEs',
  'Window Functions',
  'Query Debugging',
  'Query Optimization',
  'Indexing',
  'Database Design',
  'ER Modeling',
  'Normalization',
  'Transactions and Concurrency',
] as const;
export type DbCategory = (typeof DB_CATEGORIES)[number];

export const DB_DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced', 'Expert'] as const;
export type DbDifficulty = (typeof DB_DIFFICULTIES)[number];

export const DB_ENGINES = ['sqlite', 'postgresql', 'mysql'] as const;
export type DbEngine = (typeof DB_ENGINES)[number];

export const DB_ENGINE_LABELS: Record<string, string> = {
  sqlite: 'SQLite (isolated local)',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
};

export const DB_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const DB_ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;

export type DbAssessmentType = 'QUERY' | 'OPTIMIZATION' | 'DESIGN' | 'NORMALIZATION';

export const DB_DESIGN_CATEGORIES = ['Database Design', 'ER Modeling'];
export const DB_OPTIMIZATION_CATEGORIES = ['Query Debugging', 'Query Optimization', 'Indexing'];
export const DB_NORMALIZATION_CATEGORIES = ['Normalization'];

export function assessmentTypeForCategory(category: string): DbAssessmentType {
  if (DB_DESIGN_CATEGORIES.includes(category)) return 'DESIGN';
  if (DB_OPTIMIZATION_CATEGORIES.includes(category)) return 'OPTIMIZATION';
  if (DB_NORMALIZATION_CATEGORIES.includes(category)) return 'NORMALIZATION';
  return 'QUERY';
}

export const DB_LIMITS = {
  maxAssessments: 500,
  maxTables: 40,
  maxColumnsPerTable: 60,
  maxRowsPerQuery: 500,
  maxResultRows: 500,
  maxDatasetRowsPerTable: 5000,
  maxDurationMinutes: 480,
  maxMarks: 1000,
  defaultDurationMinutes: 60,
  defaultStatementTimeoutMs: 3000,
  maxStatementTimeoutMs: 15000,
  maxSqlLength: 100000,
  maxQueryTabs: 12,
  maxExecutionHistory: 50,
  maxExecutionOutputRows: 100,
  maxConcurrentExecutions: 1,
  maxHints: 20,
  maxAttempts: 20,
  maxPublicTests: 30,
  maxHiddenTests: 50,
};

export const DB_ALLOWED_OPERATIONS = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'ALTER',
  'DROP',
  'INDEX',
  'TRANSACTION',
] as const;

export const DB_DEFAULT_CRITERIA: Record<DbAssessmentType, Array<{ key: string; label: string; maxMarks: number }>> = {
  QUERY: [
    { key: 'queryCorrectness', label: 'Query correctness (hidden tests)', maxMarks: 60 },
    { key: 'edgeCases', label: 'Edge-case and NULL handling', maxMarks: 20 },
    { key: 'outputShape', label: 'Output columns and data shape', maxMarks: 10 },
    { key: 'queryQuality', label: 'Readability and SQL quality', maxMarks: 10 },
  ],
  OPTIMIZATION: [
    { key: 'resultEquivalence', label: 'Result equivalence', maxMarks: 45 },
    { key: 'executionPlan', label: 'Execution plan quality', maxMarks: 25 },
    { key: 'indexUsage', label: 'Index usage', maxMarks: 15 },
    { key: 'performance', label: 'Controlled performance comparison', maxMarks: 10 },
    { key: 'queryQuality', label: 'Logical efficiency', maxMarks: 5 },
  ],
  DESIGN: [
    { key: 'entities', label: 'Required entities', maxMarks: 25 },
    { key: 'attributes', label: 'Columns and data types', maxMarks: 20 },
    { key: 'primaryKeys', label: 'Primary keys', maxMarks: 10 },
    { key: 'relationships', label: 'Foreign keys and relationships', maxMarks: 20 },
    { key: 'normalization', label: 'Normalization and constraints', maxMarks: 15 },
    { key: 'indexes', label: 'Indexes and DDL validity', maxMarks: 10 },
  ],
  NORMALIZATION: [
    { key: 'tables', label: 'Decomposition into tables', maxMarks: 25 },
    { key: 'primaryKeys', label: 'Primary key design', maxMarks: 15 },
    { key: 'functionalDependencies', label: 'Functional dependency preservation', maxMarks: 25 },
    { key: 'referentialIntegrity', label: 'Foreign keys and referential integrity', maxMarks: 15 },
    { key: 'redundancy', label: 'Redundancy removal and target normal form', maxMarks: 20 },
  ],
};

export const DB_DEFAULT_EVALUATION_CONFIG = {
  aiFeedbackEnabled: true,
  passingPercentage: 40,
  comparison: {
    ordered: false,
    columnNames: true,
    numericTolerance: 0,
    nullsEqual: true,
    caseSensitive: true,
  },
};

export const DB_EVALUATION_ENGINE_VERSION = 'db-eval-v1';
export const DB_EXECUTION_ENGINE_VERSION = 'sqlite-wasm-v1';

export function defaultCriteriaForType(type: DbAssessmentType) {
  return DB_DEFAULT_CRITERIA[type].map((c) => ({ ...c }));
}
