/** AETHER DevOps Round constants. */

export const DO_DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
export type DoDifficulty = (typeof DO_DIFFICULTIES)[number];

export const DO_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const DO_ATTEMPT_STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'] as const;
export const DO_TASK_STATUSES = ['LOCKED', 'IN_PROGRESS', 'SUBMITTED', 'EVALUATED'] as const;
export const DO_TASK_TYPES = ['command', 'configuration', 'troubleshooting', 'automation', 'deployment'] as const;
export const DO_TASK_TYPE_LABELS: Record<string, string> = {
  command: 'Command-based task',
  configuration: 'Configuration task',
  troubleshooting: 'Troubleshooting task',
  automation: 'Automation task',
  deployment: 'Multi-step deployment task',
};

export const DO_CATEGORIES = [
  'linux',
  'git',
  'docker',
  'docker-compose',
  'cicd',
  'kubernetes',
  'networking',
  'shell-scripting',
  'deployment-monitoring',
  'cloud-infrastructure',
] as const;
export const DO_CATEGORY_LABELS: Record<string, string> = {
  linux: 'Linux Command Line',
  git: 'Git and Version Control',
  docker: 'Docker and Containerization',
  'docker-compose': 'Docker Compose',
  cicd: 'CI/CD Pipelines',
  kubernetes: 'Kubernetes Fundamentals',
  networking: 'Networking and Troubleshooting',
  'shell-scripting': 'Shell Scripting',
  'deployment-monitoring': 'Deployment and Monitoring',
  'cloud-infrastructure': 'Cloud and Infrastructure Fundamentals',
};

export const DO_ENVIRONMENT_TYPES = [
  'linux-sandbox',
  'git-workspace',
  'node-runtime',
  'docker-simulator',
  'compose-simulator',
  'cicd-simulator',
  'kubernetes-simulator',
  'networking-local',
  'shell-scripting',
  'deployment-local',
] as const;
export const DO_ENVIRONMENT_TYPE_LABELS: Record<string, string> = {
  'linux-sandbox': 'Linux workspace (isolated filesystem + virtual shell)',
  'git-workspace': 'Git practice workspace (real git repository)',
  'node-runtime': 'Node.js deployment runtime',
  'docker-simulator': 'Docker simulator (deterministic, no host Docker socket)',
  'compose-simulator': 'Docker Compose simulator',
  'cicd-simulator': 'Local CI/CD pipeline simulator',
  'kubernetes-simulator': 'Kubernetes manifest simulator',
  'networking-local': 'Local networking sandbox (loopback only)',
  'shell-scripting': 'Shell scripting workspace',
  'deployment-local': 'Local deployment and monitoring workspace',
};

export const DO_AI_POLICIES = ['none', 'concepts', 'error_explanation', 'troubleshooting_guidance', 'full'] as const;
export const DO_AI_POLICY_LABELS: Record<string, string> = {
  none: 'No AI assistance',
  concepts: 'Conceptual hints only',
  error_explanation: 'Error explanations',
  troubleshooting_guidance: 'Troubleshooting guidance',
  full: 'Full AI assistance',
};
export const DO_AI_ASSIST_TYPES = ['concept', 'error_explanation', 'troubleshooting_guidance', 'config_explanation', 'feedback'] as const;
export const DO_ALLOWED_AI_TYPES: Record<string, string[]> = {
  none: [],
  concepts: ['concept'],
  error_explanation: ['concept', 'error_explanation'],
  troubleshooting_guidance: ['concept', 'error_explanation', 'troubleshooting_guidance', 'config_explanation'],
  full: [...DO_AI_ASSIST_TYPES],
};

export const DO_TEST_VISIBILITIES = ['visible', 'hidden'] as const;
export const DO_TEST_CATEGORIES = ['functional', 'state', 'regression', 'security'] as const;

export const DO_AI_POLICY_KEYS = DO_AI_POLICIES as unknown as string[];
export const DO_CATEGORY_KEYS = DO_CATEGORIES as unknown as string[];
export const DO_TECHNOLOGIES = [
  'Linux',
  'Bash',
  'Git',
  'Docker',
  'Docker Compose',
  'YAML',
  'GitHub Actions',
  'Kubernetes',
  'Nginx',
  'Node.js',
  'Networking',
  'Monitoring',
  'CI/CD',
] as const;

export const DO_WORKSPACE_PROVIDER = 'local-isolated';
export const DO_EVALUATION_ENGINE_VERSION = 'devops-eval-v1';

export const DO_DEFAULT_TEST_CONFIG = {
  allowedCommands: ['git', 'node', 'npm', 'bash', 'sh'],
  terminalTimeoutMs: 15000,
  shellEnabled: false,
};

export const DO_DEFAULT_CRITERIA = [
  { key: 'taskCompletion', label: 'Task completion', weight: 70 },
  { key: 'stateCorrectness', label: 'Environment state correctness', weight: 20 },
  { key: 'bestPractices', label: 'Configuration quality and best practices', weight: 10 },
];

export const DO_LIMITS = {
  maxAssessments: 200,
  maxTemplates: 100,
  maxTasksPerAssessment: 10,
  maxTestsPerTask: 30,
  maxFilesPerTask: 60,
  maxFileBytes: 200000,
  maxTaskBytes: 2 * 1024 * 1024,
  maxAttempts: 20,
  maxDurationMinutes: 480,
  maxMarks: 1000,
  maxCommandOutputBytes: 120000,
  maxCommandsPerAttempt: 300,
  maxAiRequestsPerAttempt: 40,
  maxHintsPerTask: 20,
  maxHistory: 100,
};

/** Safe terminal commands for the isolated virtual shell. */
export const DO_SHELL_BUILTINS = [
  'pwd', 'cd', 'ls', 'mkdir', 'touch', 'rm', 'cp', 'mv', 'cat', 'echo', 'grep', 'head', 'tail', 'wc',
  'chmod', 'chown', 'env', 'export', 'unset', 'whoami', 'uname', 'df', 'du', 'ps', 'kill', 'which',
  'find', 'sort', 'uniq', 'diff', 'stat', 'id', 'hostname', 'uptime', 'help', 'clear', 'tree',
] as const;

export const DO_SIMULATED_COMMANDS = ['docker', 'kubectl', 'curl'] as const;

export function doCategoryLabel(key: string): string {
  return DO_CATEGORY_LABELS[key] || key || 'DevOps';
}

export function doEnvTypeLabel(key: string): string {
  return DO_ENVIRONMENT_TYPE_LABELS[key] || key || 'Environment';
}
