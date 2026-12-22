/** AETHER AI Coding Round constants. */

export const AC_DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
export type AcDifficulty = (typeof AC_DIFFICULTIES)[number];

export const AC_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type AcStatus = (typeof AC_STATUSES)[number];

export const AC_ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;
export const AC_STAGE_STATUSES = ['LOCKED', 'AWAITING_APPROVAL', 'IN_PROGRESS', 'SUBMITTED', 'EVALUATED'] as const;
export const AC_STAGE_TYPES = ['repair', 'feature'] as const;
export const AC_TRANSITION_MODES = ['auto_after_submit', 'after_evaluation', 'manual_approval'] as const;
export const AC_AI_POLICIES = ['none', 'concepts', 'error_explanation', 'code_review', 'full'] as const;
export const AC_AI_ASSIST_TYPES = ['concept', 'error_explanation', 'debugging_approach', 'file_explanation', 'code_review', 'edge_cases'] as const;

export const AC_AI_POLICY_LABELS: Record<string, string> = {
  none: 'No AI assistance',
  concepts: 'Conceptual hints only',
  error_explanation: 'Error explanation only',
  code_review: 'Code review and suggestions',
  full: 'Full AI coding assistance',
};

export const AC_TECHNOLOGIES = [
  'MERN', 'React', 'Node.js', 'Express', 'TypeScript', 'JavaScript', 'Python',
  'Java', 'FastAPI', 'MongoDB', 'PostgreSQL', 'Full-stack',
] as const;

export const AC_CATEGORIES = [
  'Web Development', 'Full-stack', 'Backend', 'Frontend', 'Python', 'Java',
  'Data Processing', 'Authentication', 'API Development',
] as const;

export const AC_DEFECT_CATEGORIES = [
  'syntax', 'compilation', 'runtime', 'logic', 'incorrect_api_response',
  'broken_api_endpoint', 'incorrect_database_query', 'validation',
  'auth_logic', 'ui_rendering', 'state_management', 'calculation',
  'integration', 'performance',
] as const;

export const AC_LIMITS = {
  maxFilesPerTemplate: 100,
  maxFileBytes: 200000,
  maxTemplateBytes: 5 * 1024 * 1024,
  maxAssessments: 200,
  maxStages: 2,
  maxDefects: 30,
  maxRequirements: 50,
  maxAttempts: 20,
  maxDurationMinutes: 480,
  maxMarks: 1000,
  maxCommandOutputBytes: 200000,
  maxWorkspaceLifetimeMinutes: 720,
  maxTerminalCommandsPerAttempt: 200,
  maxHiddenTestsPerStage: 20,
  maxAiRequestsPerAttempt: 40,
};

export const AC_DEFAULT_WEIGHTS = {
  functionalCorrectness: 0.35,
  buildSuccess: 0.1,
  testCompletion: 0.15,
  regressionSafety: 0.15,
  apiBehavior: 0.05,
  databaseBehavior: 0.05,
  codeQuality: 0.1,
  requirementCoverage: 0.05,
};

export const AC_STAGE1_CRITERIA = [
  { key: 'functionalCorrectness', label: 'Defects repaired (functional correctness)', maxMarks: 30 },
  { key: 'buildSuccess', label: 'Build and compilation', maxMarks: 10 },
  { key: 'testCompletion', label: 'Visible and hidden test completion', maxMarks: 15 },
  { key: 'regressionSafety', label: 'Existing functionality preserved', maxMarks: 15 },
  { key: 'apiBehavior', label: 'API behaviour', maxMarks: 10 },
  { key: 'databaseBehavior', label: 'Database behaviour', maxMarks: 5 },
  { key: 'codeQuality', label: 'Code quality', maxMarks: 10 },
  { key: 'requirementCoverage', label: 'Defect coverage', maxMarks: 5 },
];

export const AC_STAGE2_CRITERIA = [
  { key: 'functionalCorrectness', label: 'Feature correctness', maxMarks: 30 },
  { key: 'buildSuccess', label: 'Build and compilation', maxMarks: 10 },
  { key: 'testCompletion', label: 'Visible and hidden feature tests', maxMarks: 20 },
  { key: 'regressionSafety', label: 'Regression safety (Stage 1 retained)', maxMarks: 15 },
  { key: 'apiBehavior', label: 'API behaviour', maxMarks: 5 },
  { key: 'databaseBehavior', label: 'Database behaviour', maxMarks: 5 },
  { key: 'codeQuality', label: 'Code quality and conventions', maxMarks: 5 },
  { key: 'requirementCoverage', label: 'Acceptance criteria coverage', maxMarks: 10 },
];

export const AC_DEFAULT_TEST_CONFIG = {
  buildCommand: 'npm run build',
  testCommand: 'npm test',
  regressionTestCommand: 'npm test',
  hiddenTestCommand: 'node tests/hidden.test.js',
  previewCommand: 'npm run dev',
  startCommand: 'npm run dev',
  installPolicy: 'locked',
  allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
};

export const AC_EVALUATION_ENGINE_VERSION = 'ac-eval-v1';
export const AC_WORKSPACE_PROVIDER = 'local-isolated';
export const AC_DEFAULT_ATTEMPT_LIMIT = 5;
export const AC_DEFAULT_STAGE_DURATION = 90;
