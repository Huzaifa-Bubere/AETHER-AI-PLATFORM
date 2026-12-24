// Reuse the shared Feature Deployment workspace UI helpers.
export {
  languageFor,
  formatClock,
  formatCommandOutput,
  buildFileTree,
  formatSaveLabel,
  getDirtyFiles,
} from '../feature-deployment/utils';

export const DO_CATEGORIES: Array<[string, string]> = [
  ['linux', 'Linux Command Line'],
  ['git', 'Git and Version Control'],
  ['docker', 'Docker and Containerization'],
  ['docker-compose', 'Docker Compose'],
  ['cicd', 'CI/CD Pipelines'],
  ['kubernetes', 'Kubernetes Fundamentals'],
  ['networking', 'Networking and Troubleshooting'],
  ['shell-scripting', 'Shell Scripting'],
  ['deployment-monitoring', 'Deployment and Monitoring'],
  ['cloud-infrastructure', 'Cloud and Infrastructure Fundamentals'],
];

export const DO_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

export const DO_TECHNOLOGIES = [
  'Linux', 'Bash', 'Git', 'Docker', 'Docker Compose', 'YAML', 'GitHub Actions', 'Kubernetes',
  'Nginx', 'Node.js', 'Networking', 'Monitoring', 'CI/CD',
];

export const DO_AI_POLICIES: Array<[string, string]> = [
  ['none', 'No AI assistance'],
  ['concepts', 'Conceptual hints only'],
  ['error_explanation', 'Error explanations'],
  ['troubleshooting_guidance', 'Troubleshooting guidance'],
  ['full', 'Full AI assistance'],
];

export const DO_AI_TYPES_BY_POLICY: Record<string, Array<[string, string]>> = {
  none: [],
  concepts: [['concept', 'Conceptual hint']],
  error_explanation: [['concept', 'Conceptual hint'], ['error_explanation', 'Explain an error']],
  troubleshooting_guidance: [['concept', 'Conceptual hint'], ['error_explanation', 'Explain an error'], ['troubleshooting_guidance', 'Troubleshooting guidance'], ['config_explanation', 'Explain configuration']],
  full: [['concept', 'Conceptual hint'], ['error_explanation', 'Explain an error'], ['troubleshooting_guidance', 'Troubleshooting guidance'], ['config_explanation', 'Explain configuration'], ['feedback', 'General feedback']],
};

export const DO_TASK_TYPES: Array<[string, string]> = [
  ['command', 'Command-based task'],
  ['configuration', 'Configuration task'],
  ['troubleshooting', 'Troubleshooting task'],
  ['automation', 'Automation task'],
  ['deployment', 'Multi-step deployment task'],
];

export const DO_ENVIRONMENT_TYPES: Array<[string, string]> = [
  ['linux-sandbox', 'Linux Sandbox'],
  ['git-workspace', 'Git Workspace'],
  ['node-runtime', 'Node.js Runtime'],
  ['docker-simulator', 'Docker Simulator'],
  ['compose-simulator', 'Docker Compose Simulator'],
  ['cicd-simulator', 'CI/CD Simulator'],
  ['kubernetes-simulator', 'Kubernetes Simulator'],
  ['networking-local', 'Local Networking Sandbox'],
  ['shell-scripting', 'Shell Scripting Workspace'],
  ['deployment-local', 'Deployment and Monitoring Workspace'],
];

export const DO_TEST_VISIBILITIES = ['visible', 'hidden'];
export const DO_TEST_CATEGORIES = ['functional', 'state', 'regression', 'security'];

export const DO_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(DO_CATEGORIES);
export const DO_AI_LABELS: Record<string, string> = Object.fromEntries(DO_AI_POLICIES);
export const DO_ENV_LABELS: Record<string, string> = Object.fromEntries(DO_ENVIRONMENT_TYPES);
export const DO_TASK_TYPE_LABELS: Record<string, string> = Object.fromEntries(DO_TASK_TYPES);

export function categoryLabel(key: string): string {
  return DO_CATEGORY_LABELS[key] || key || '—';
}

export function taskTypeLabel(key: string): string {
  return DO_TASK_TYPE_LABELS[key] || key || '—';
}

export function envTypeLabel(key: string): string {
  return DO_ENV_LABELS[key] || key || '—';
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function parseLines(value: string): string[] {
  return String(value || '').split('\n').map((s) => s.trim()).filter(Boolean);
}

export function parseJsonField<T = any>(value: string, label: string, fallback: T): T {
  if (!value || !value.trim()) return fallback;
  try { return JSON.parse(value) as T; } catch { throw new Error(`${label} is not valid JSON`); }
}

export const SAMPLE_CHECK_TEMPLATES: Array<{ label: string; value: string }> = [
  { label: 'Path exists', value: JSON.stringify([{ type: 'path_exists', path: 'deployment', kind: 'dir' }], null, 2) },
  { label: 'File exists', value: JSON.stringify([{ type: 'file_exists', path: 'deployment/config.env' }], null, 2) },
  { label: 'File contains', value: JSON.stringify([{ type: 'file_contains', path: 'deployment/config.env', value: 'APP_ENV=production' }], null, 2) },
  { label: 'File not contains', value: JSON.stringify([{ type: 'file_not_contains', path: 'app.config.json', value: '5000' }], null, 2) },
  { label: 'File permissions', value: JSON.stringify([{ type: 'file_permissions', path: 'deployment/config.env', mode: '640' }], null, 2) },
  { label: 'Git branch', value: JSON.stringify([{ type: 'git_branch', branch: 'main' }], null, 2) },
  { label: 'Git commit message', value: JSON.stringify([{ type: 'git_commit', messageContains: 'config' }], null, 2) },
  { label: 'Git merged', value: JSON.stringify([{ type: 'git_merged', branch: 'feature/config', into: 'main' }], null, 2) },
  { label: 'Dockerfile valid', value: JSON.stringify([{ type: 'dockerfile_valid', path: 'Dockerfile', baseImage: 'node', exposePort: 3000 }], null, 2) },
  { label: 'Docker image built', value: JSON.stringify([{ type: 'docker_image', name: 'node-app', exposePort: 3000 }], null, 2) },
  { label: 'Docker container running', value: JSON.stringify([{ type: 'docker_container', name: 'node-app', port: '3000:3000', running: true }], null, 2) },
  { label: 'Compose service', value: JSON.stringify([{ type: 'compose_service', service: 'backend', port: 5000, healthcheck: true }], null, 2) },
  { label: 'CI workflow', value: JSON.stringify([{ type: 'ci_workflow', path: '.github/workflows/ci.yml', requires: ['actions/checkout', 'npm ci', 'npm test'] }], null, 2) },
  { label: 'Kubernetes resource', value: JSON.stringify([{ type: 'k8s_resource', kind: 'Deployment', name: 'web', replicas: 3, image: 'nginx:alpine' }], null, 2) },
  { label: 'Command check', value: JSON.stringify([{ type: 'command', command: 'bash -n scripts/deploy.sh', expectedExitCode: 0 }], null, 2) },
];
