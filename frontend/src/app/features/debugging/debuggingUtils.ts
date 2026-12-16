import type {
  DebuggingDifficulty,
  DebuggingLanguageTemplate,
  RunTestResult,
} from './types';

/** Pure, DOM-free helpers shared by the Debugging Round pages and unit tests. */

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Remaining time derived from server-provided remaining seconds plus elapsed local time. */
export function remainingFromServer(
  serverTime: string,
  timeRemainingSeconds: number,
  localFetchedAt: number,
  now = Date.now(),
): number {
  const serverMs = Date.parse(serverTime);
  const offset = Number.isFinite(serverMs) ? localFetchedAt - serverMs : 0;
  const elapsedSinceFetch = Math.max(0, Math.floor((now - localFetchedAt) / 1000));
  const remainingAtServer = Math.max(0, Math.floor(Number(timeRemainingSeconds) || 0));
  return Math.max(0, remainingAtServer - elapsedSinceFetch + Math.floor(offset / 1000) * 0);
}

export function templateForLanguage(
  templates: DebuggingLanguageTemplate[],
  language: string,
): DebuggingLanguageTemplate | null {
  if (!Array.isArray(templates)) return null;
  return templates.find(t => t.language === language) || templates[0] || null;
}

export function entryContent(template: DebuggingLanguageTemplate | null): string {
  if (!template) return '';
  const files = template.files || [];
  const entry = files.find(f => f.name === template.entryPoint)
    || files.find(f => f.isEntry)
    || files[0];
  return entry?.content ?? '';
}

/** Start a language switch: reuse a saved draft, otherwise load the buggy template. */
export function resolveLanguageSwitch(
  templates: DebuggingLanguageTemplate[],
  drafts: Array<{ language: string; sourceCode: string; files: Array<{ name: string; content: string }> }>,
  language: string,
): { files: Array<{ name: string; content: string }>; sourceCode: string } {
  const draft = (drafts || []).find(d => d.language === language);
  if (draft) {
    return {
      files: (draft.files || []).map(f => ({ name: f.name, content: f.content })),
      sourceCode: draft.sourceCode || '',
    };
  }
  const template = templateForLanguage(templates, language);
  const files = (template?.files || []).map(f => ({ name: f.name, content: f.content }));
  return { files, sourceCode: entryContent(template) };
}

export function testsPassedSummary(results: RunTestResult[]): { passed: number; total: number } {
  const list = results || [];
  return { passed: list.filter(r => r.passed).length, total: list.length };
}

export function groupLabel(group: string): string {
  switch (group) {
    case 'edge': return 'Edge case';
    case 'boundary': return 'Boundary';
    case 'performance': return 'Performance';
    case 'custom': return 'Custom';
    default: return 'Normal';
  }
}

export function difficultyClass(difficulty: DebuggingDifficulty | string): string {
  switch (difficulty) {
    case 'Easy': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Medium': return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Hard': return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Expert': return 'bg-rose-50 text-rose-700 border-rose-200';
    default: return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'passed': return 'Passed';
    case 'failed': return 'Wrong output';
    case 'compile_error': return 'Compilation error';
    case 'runtime_error': return 'Runtime error';
    case 'timeout': return 'Time limit exceeded';
    case 'memory_limit': return 'Memory limit exceeded';
    case 'provider_error': return 'Execution service unavailable';
    default: return status || 'Unknown';
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function languageNameFromKey(key: string): string {
  switch (key) {
    case 'python': return 'Python';
    case 'javascript': return 'JavaScript';
    case 'typescript': return 'TypeScript';
    case 'java': return 'Java';
    case 'cpp': return 'C++';
    case 'c': return 'C';
    case 'sql': return 'SQL';
    default: return key || 'Unknown';
  }
}
