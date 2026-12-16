/**
 * AETHER Debugging Round — shared constants and vocabularies.
 *
 * All difficulty, topic, problem-type, language, test-group and evaluation
 * vocabulary lives here so routes, services and validation read one source.
 */

export interface DebuggingLanguageDef {
  key: string;
  label: string;
  monaco: string;
  fileName: string;
  /** Language id passed to the existing AETHER execution service. */
  runtimeLanguage: string | null;
  /** SQL problems are wrapped by the debugging adapter over the Python runner. */
  adapter?: 'sql';
}

export const DEBUGGING_LANGUAGES: DebuggingLanguageDef[] = [
  { key: 'python', label: 'Python', monaco: 'python', fileName: 'main.py', runtimeLanguage: 'python' },
  { key: 'javascript', label: 'JavaScript', monaco: 'javascript', fileName: 'main.js', runtimeLanguage: 'javascript' },
  { key: 'typescript', label: 'TypeScript', monaco: 'typescript', fileName: 'main.ts', runtimeLanguage: 'typescript' },
  { key: 'java', label: 'Java', monaco: 'java', fileName: 'Main.java', runtimeLanguage: 'java' },
  { key: 'cpp', label: 'C++', monaco: 'cpp', fileName: 'main.cpp', runtimeLanguage: 'cpp' },
  { key: 'c', label: 'C', monaco: 'c', fileName: 'main.c', runtimeLanguage: 'c' },
  { key: 'sql', label: 'SQL', monaco: 'sql', fileName: 'query.sql', runtimeLanguage: 'python', adapter: 'sql' },
];

export const DEBUGGING_LANGUAGE_KEYS = DEBUGGING_LANGUAGES.map(l => l.key);
export const DEBUGGING_LANGUAGE_MAP: Record<string, DebuggingLanguageDef> = Object.fromEntries(
  DEBUGGING_LANGUAGES.map(l => [l.key, l]),
);

export const DEBUGGING_DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Expert'] as const;
export type DebuggingDifficulty = (typeof DEBUGGING_DIFFICULTIES)[number];

export const DEBUGGING_TOPICS = [
  'Arrays',
  'Strings',
  'Searching',
  'Sorting',
  'Recursion',
  'Dynamic Programming',
  'Data Structures',
  'Algorithms',
  'Object-Oriented Programming',
  'Database',
  'API and Backend',
  'Frontend',
  'Language-specific debugging',
] as const;

export const DEBUGGING_PROBLEM_TYPES = [
  'logical',
  'syntax',
  'runtime',
  'edge_case',
  'performance',
  'memory',
  'api_backend',
  'frontend',
] as const;
export type DebuggingProblemType = (typeof DEBUGGING_PROBLEM_TYPES)[number];

export const DEBUGGING_PROBLEM_TYPE_LABELS: Record<string, string> = {
  logical: 'Logical Error',
  syntax: 'Syntax Error',
  runtime: 'Runtime Error',
  edge_case: 'Edge Case Error',
  performance: 'Performance Error',
  memory: 'Memory Error',
  api_backend: 'API and Backend Debugging',
  frontend: 'Frontend Debugging',
};

export const DEBUGGING_TEST_GROUPS = ['normal', 'edge', 'boundary', 'performance', 'custom'] as const;
export const DEBUGGING_TEST_VISIBILITIES = ['public', 'hidden'] as const;

export const BUG_CATEGORIES = [
  'logic',
  'boundary',
  'off_by_one',
  'null_reference',
  'type_error',
  'state_management',
  'validation',
  'error_handling',
  'performance',
  'memory',
  'syntax',
  'api_contract',
  'database_query',
] as const;

export const BUG_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;

export const EVALUATION_CRITERIA_KEYS = [
  'visible_tests',
  'hidden_tests',
  'edge_cases',
  'code_quality',
  'performance',
  'time_efficiency',
] as const;
export type EvaluationCriterionKey = (typeof EVALUATION_CRITERIA_KEYS)[number];

export const DEFAULT_CRITERIA: Array<{ key: EvaluationCriterionKey; label: string; maxMarks: number }> = [
  { key: 'visible_tests', label: 'Correctness against visible tests', maxMarks: 10 },
  { key: 'hidden_tests', label: 'Hidden test cases', maxMarks: 50 },
  { key: 'edge_cases', label: 'Edge-case handling', maxMarks: 15 },
  { key: 'code_quality', label: 'Code quality', maxMarks: 10 },
  { key: 'performance', label: 'Performance', maxMarks: 10 },
  { key: 'time_efficiency', label: 'Time efficiency', maxMarks: 5 },
];

export const DEFAULT_EVALUATION_CONFIG = {
  criteria: DEFAULT_CRITERIA,
  maxMarks: 100,
  hintsEnabled: true,
  hintPenaltyMarks: 5,
  hintsVisibleAfterSubmission: true,
  showBugCount: false,
  showBugCategories: false,
  showBuggyCodeAfterSubmit: true,
  showUserCodeAfterSubmit: true,
  showBugDescriptionsAfterSubmit: true,
  showReferenceSolutionAfterSubmit: false,
  aiFeedbackEnabled: true,
  runLimit: 20,
  timeoutMs: 5000,
  maxSourceBytes: 50000,
  passingPercentage: 40,
  responseTimeoutMs: 2000,
};

export const DEBUGGING_LIMITS = {
  maxSourceBytes: 50000,
  maxFilesPerTemplate: 6,
  maxFileBytes: 50000,
  maxTemplates: 8,
  maxPublicTests: 20,
  maxHiddenTests: 30,
  maxHints: 10,
  maxBugs: 30,
  maxExamples: 20,
  maxConstraints: 30,
  maxInstructions: 30,
  maxTags: 20,
  maxOutputBytes: 64 * 1024,
  maxExecutionHistory: 30,
  maxTitleLength: 160,
  maxStatementLength: 20000,
  maxShortTextLength: 2000,
  maxHintsPerAttempt: 10,
  maxAttempts: 20,
  maxDurationMinutes: 300,
  maxMarksCeiling: 1000,
  maxCriteria: 10,
  maxTestInputBytes: 20000,
  maxTestOutputBytes: 20000,
};

export const EVALUATION_ENGINE_VERSION = 'dbg-eval-v1';
export const ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;
export type DebuggingAttemptStatus = (typeof ATTEMPT_STATUSES)[number];
