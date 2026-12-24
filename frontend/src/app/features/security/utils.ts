// Reuse the shared Feature Deployment workspace UI helpers instead of
// duplicating file-tree, clock, command-output, and language helpers.
export {
  languageFor,
  formatClock,
  formatCommandOutput,
  buildFileTree,
  formatSaveLabel,
  getDirtyFiles,
} from '../feature-deployment/utils';

export const SEC_CATEGORIES: Array<[string, string]> = [
  ['sql-injection', 'SQL Injection'],
  ['xss', 'Cross-Site Scripting (XSS)'],
  ['broken-authentication', 'Broken Authentication'],
  ['broken-access-control', 'Broken Access Control'],
  ['insecure-file-upload', 'Insecure File Upload'],
  ['csrf', 'Cross-Site Request Forgery (CSRF)'],
  ['security-misconfiguration', 'Security Misconfiguration'],
  ['api-security', 'Insecure API Security'],
  ['sensitive-data-exposure', 'Sensitive Data Exposure'],
  ['dependency-security', 'Dependency and Package Security'],
];

export const SEC_TYPES: Array<[string, string]> = [
  ['vulnerable_code_repair', 'Vulnerable Code Repair'],
  ['vulnerability_identification', 'Vulnerability Identification'],
  ['full_project_security_repair', 'Full Project Security Repair'],
  ['security_configuration', 'Security Configuration'],
  ['scenario_analysis', 'Security Scenario Analysis'],
];

export const SEC_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'Node.js', 'SQL', 'Configuration'];
export const SEC_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

export const SEC_AI_POLICIES: Array<[string, string]> = [
  ['none', 'No AI assistance'],
  ['concepts', 'Conceptual hints only'],
  ['vulnerability_explanation', 'Vulnerability explanations'],
  ['code_review', 'Code review suggestions'],
  ['full', 'Full AI assistance'],
];

export const SEC_AI_LABELS: Record<string, string> = Object.fromEntries(SEC_AI_POLICIES);
export const SEC_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(SEC_CATEGORIES);
export const SEC_TYPE_LABELS: Record<string, string> = Object.fromEntries(SEC_TYPES);

export const SEC_AI_TYPES_BY_POLICY: Record<string, Array<[string, string]>> = {
  none: [],
  concepts: [['concept', 'Conceptual hint']],
  vulnerability_explanation: [['vulnerability_explanation', 'Explain the vulnerability'], ['concept', 'Conceptual hint'], ['error_explanation', 'Explain an error']],
  code_review: [['code_review', 'Review current code'], ['vulnerability_explanation', 'Explain the vulnerability'], ['error_explanation', 'Explain an error'], ['concept', 'Conceptual hint']],
  full: [['concept', 'Conceptual hint'], ['vulnerability_explanation', 'Explain the vulnerability'], ['error_explanation', 'Explain an error'], ['code_review', 'Review current code'], ['findings_review', 'Review my findings']],
};

export function categoryLabel(key: string): string {
  return SEC_CATEGORY_LABELS[key] || key || '—';
}

export function typeLabel(key: string): string {
  return SEC_TYPE_LABELS[key] || key || '—';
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
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`${label} is not valid JSON`);
  }
}

export function emptyFinding(): { vulnerabilityCategory: string; affectedFile: string; affectedLocation: string; rootCause: string; securityImpact: string; proposedRemediation: string } {
  return { vulnerabilityCategory: '', affectedFile: '', affectedLocation: '', rootCause: '', securityImpact: '', proposedRemediation: '' };
}
