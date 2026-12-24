/** AETHER Security Round constants. */

export const SEC_DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
export type SecDifficulty = (typeof SEC_DIFFICULTIES)[number];

export const SEC_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const SEC_ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;
export const SEC_TASK_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED'] as const;

export const SEC_ASSESSMENT_TYPES = [
  { key: 'vulnerable_code_repair', label: 'Vulnerable Code Repair' },
  { key: 'vulnerability_identification', label: 'Vulnerability Identification' },
  { key: 'full_project_security_repair', label: 'Full Project Security Repair' },
  { key: 'security_configuration', label: 'Security Configuration' },
  { key: 'scenario_analysis', label: 'Security Scenario Analysis' },
] as const;
export const SEC_ASSESSMENT_TYPE_KEYS = SEC_ASSESSMENT_TYPES.map((t) => t.key) as unknown as string[];
export function assessmentTypeLabel(key: string): string {
  return SEC_ASSESSMENT_TYPES.find((t) => t.key === key)?.label || key || 'Security Assessment';
}

export const SEC_CATEGORIES = [
  'sql-injection',
  'xss',
  'broken-authentication',
  'broken-access-control',
  'insecure-file-upload',
  'csrf',
  'security-misconfiguration',
  'api-security',
  'sensitive-data-exposure',
  'dependency-security',
] as const;
export type SecCategory = (typeof SEC_CATEGORIES)[number];

export const SEC_CATEGORY_LABELS: Record<string, string> = {
  'sql-injection': 'SQL Injection',
  xss: 'Cross-Site Scripting (XSS)',
  'broken-authentication': 'Broken Authentication',
  'broken-access-control': 'Broken Access Control',
  'insecure-file-upload': 'Insecure File Upload',
  csrf: 'Cross-Site Request Forgery (CSRF)',
  'security-misconfiguration': 'Security Misconfiguration',
  'api-security': 'Insecure API Security',
  'sensitive-data-exposure': 'Sensitive Data Exposure',
  'dependency-security': 'Dependency and Package Security',
};

export const SEC_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'Node.js', 'SQL', 'Configuration'] as const;

export const SEC_RISK_LEVELS = ['Low', 'Medium', 'High', 'Critical'] as const;

export const SEC_AI_POLICIES = ['none', 'concepts', 'vulnerability_explanation', 'code_review', 'full'] as const;
export const SEC_AI_ASSIST_TYPES = ['concept', 'vulnerability_explanation', 'error_explanation', 'code_review', 'findings_review'] as const;

export const SEC_AI_POLICY_LABELS: Record<string, string> = {
  none: 'No AI assistance',
  concepts: 'Conceptual hints only',
  vulnerability_explanation: 'Vulnerability explanations',
  code_review: 'Code review suggestions',
  full: 'Full AI assistance',
};

export const SEC_ALLOWED_AI_TYPES: Record<string, string[]> = {
  none: [],
  concepts: ['concept'],
  vulnerability_explanation: ['concept', 'vulnerability_explanation', 'error_explanation'],
  code_review: ['concept', 'vulnerability_explanation', 'error_explanation', 'code_review'],
  full: [...SEC_AI_ASSIST_TYPES],
};

export const SEC_TEST_CATEGORIES = ['functional', 'security', 'regression'] as const;
export const SEC_TEST_VISIBILITIES = ['visible', 'hidden'] as const;
export const SEC_CHECK_CATEGORIES = ['security', 'functional', 'regression'] as const;

/** Default scoring criteria. Admins can change weights; weights are converted to marks. */
export const SEC_DEFAULT_CRITERIA = [
  { key: 'vulnerabilityIdentification', label: 'Vulnerability identification', weight: 15 },
  { key: 'rootCauseAnalysis', label: 'Root-cause analysis', weight: 15 },
  { key: 'securityRemediation', label: 'Security remediation', weight: 35 },
  { key: 'functionalCorrectness', label: 'Functional correctness', weight: 15 },
  { key: 'regressionSafety', label: 'Regression tests', weight: 10 },
  { key: 'codeQuality', label: 'Code quality', weight: 10 },
];

export const SEC_LIMITS = {
  maxAssessments: 200,
  maxTasksPerAssessment: 10,
  maxTestsPerTask: 30,
  maxFilesPerTask: 40,
  maxFileBytes: 200000,
  maxTaskBytes: 2 * 1024 * 1024,
  maxInitialFilesPerAssessment: 60,
  maxAttempts: 20,
  maxDurationMinutes: 480,
  maxMarks: 1000,
  maxCommandOutputBytes: 200000,
  maxTerminalCommandsPerAttempt: 200,
  maxAiRequestsPerAttempt: 40,
  maxFindings: 25,
  maxFindingsFieldLength: 4000,
  maxWorkspaceLifetimeMinutes: 720,
};

export const SEC_DEFAULT_TEST_CONFIG = {
  buildCommand: 'node scripts/build.js',
  testCommand: 'node tests/visible.test.js',
  securityCheckCommand: 'node tests/security.visible.test.js',
  regressionCommand: 'node tests/regression.test.js',
  hiddenSecurityCommand: 'node tests/security.hidden.test.js',
  allowedCommands: ['node'],
};

export const SEC_EVALUATION_ENGINE_VERSION = 'sec-eval-v1';
export const SEC_WORKSPACE_PROVIDER = 'local-isolated';
export const SEC_DEFAULT_ATTEMPT_LIMIT = 5;
export const SEC_DEFAULT_DURATION = 45;
