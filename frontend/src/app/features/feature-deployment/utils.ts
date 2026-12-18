import type { FdCommandResult } from './types';

const LANGUAGE_BY_EXT: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', json: 'json', md: 'markdown',
  css: 'css', scss: 'scss', html: 'html', py: 'python', java: 'java',
  cpp: 'cpp', c: 'c', go: 'go', rs: 'rust', sql: 'sql', yml: 'yaml', yaml: 'yaml', sh: 'shell',
};

export function languageFor(filePath: string): string {
  const ext = String(filePath || '').split('.').pop()?.toLowerCase() || '';
  return LANGUAGE_BY_EXT[ext] || 'plaintext';
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatCommandOutput(result: FdCommandResult | null | undefined): string {
  if (!result) return '';
  const head = `$ ${result.command || ''}\n`;
  const timed = result.timedOut ? '\n[timed out]\n' : '';
  return `${head}${result.stdout || ''}${result.stderr ? `\n${result.stderr}` : ''}${timed}`.trim();
}

export function buildFileTree(files: string[]): Record<string, any> {
  const root: Record<string, any> = {};
  for (const file of files || []) {
    const parts = String(file).split('/').filter(Boolean);
    let cur = root;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (i === parts.length - 1) cur[part] = String(file);
      else {
        if (typeof cur[part] !== 'object') cur[part] = {};
        cur = cur[part];
      }
    }
  }
  return root;
}

export function computeBestScores(history: any): Record<string, { best: number; attempts: number; completed: number }> {
  const map: Record<string, { best: number; attempts: number; completed: number }> = {};
  for (const a of history?.attempts || []) {
    const item = (map[a.assessmentId] = map[a.assessmentId] || { best: 0, attempts: 0, completed: 0 });
    item.attempts += 1;
    if (a.status === 'EVALUATED') {
      item.completed += 1;
      if (typeof a.percentage === 'number') item.best = Math.max(item.best, a.percentage);
    }
  }
  return map;
}

export function getDirtyFiles<T extends { content: string; savedContent: string }>(files: T[]): T[] {
  return (files || []).filter((f) => f.content !== f.savedContent);
}

export function formatSaveLabel(status: 'saved' | 'dirty' | 'saving' | 'error', dirtyCount: number, lastSavedAt = ''): string {
  if (status === 'saving') return 'Saving...';
  if (status === 'dirty') return `Unsaved (${dirtyCount})`;
  if (status === 'error') return 'Save failed';
  return lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved';
}
