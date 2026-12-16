/** AETHER Feature Deployment Round constants. */

export const FD_DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced', 'Expert'] as const;
export type FdDifficulty = (typeof FD_DIFFICULTIES)[number];

export const FD_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type FdStatus = (typeof FD_STATUSES)[number];

export const FD_ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;
export type FdAttemptStatus = (typeof FD_ATTEMPT_STATUSES)[number];

export const FD_TECHNOLOGIES = [
  'React',
  'Node.js',
  'Express',
  'TypeScript',
  'JavaScript',
  'Python',
  'FastAPI',
  'MongoDB',
  'PostgreSQL',
  'Full-stack',
] as const;

export const FD_LIMITS = {
  maxFilesPerTemplate: 100,
  maxFileBytes: 200000,
  maxTemplateBytes: 5 * 1024 * 1024,
  maxAssessments: 100,
  maxRequirements: 50,
  maxAttempts: 20,
  maxDurationMinutes: 480,
  maxMarks: 1000,
  maxCommandOutputBytes: 200000,
  maxWorkspaceLifetimeMinutes: 720,
  maxTerminalCommandsPerAttempt: 200,
};

export const FD_DEFAULT_CRITERIA = [
  { key: 'featureCorrectness', label: 'New feature correctness', maxMarks: 35 },
  { key: 'acceptanceCriteria', label: 'Acceptance criteria', maxMarks: 20 },
  { key: 'regressionSafety', label: 'Existing functionality preservation', maxMarks: 15 },
  { key: 'integrationQuality', label: 'Integration quality', maxMarks: 10 },
  { key: 'codeQuality', label: 'Code quality and maintainability', maxMarks: 10 },
  { key: 'errorHandling', label: 'Error handling and validation', maxMarks: 5 },
  { key: 'testsDocumentation', label: 'Tests and documentation', maxMarks: 5 },
];

export const FD_DEFAULT_EVALUATION_CONFIG = {
  criteria: FD_DEFAULT_CRITERIA,
  maxMarks: 100,
  aiFeedbackEnabled: true,
  passingPercentage: 40,
  runLimit: 50,
};

export const FD_DEFAULT_TEST_CONFIG = {
  buildCommand: 'npm run build',
  testCommand: 'npm test',
  regressionTestCommand: 'npm test',
  hiddenTestCommand: 'npm test',
  previewCommand: 'npm run dev',
  startCommand: 'npm run dev',
  installPolicy: 'locked',
  allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
};

export const FD_ALLOWED_COMMANDS_DEFAULT = FD_DEFAULT_TEST_CONFIG.allowedCommands;

export const FD_EVALUATION_ENGINE_VERSION = 'fd-eval-v1';
export const FD_WORKSPACE_PROVIDER = 'local-isolated';
