// Reuse the shared Feature Deployment workspace UI helpers instead of
// duplicating file-tree, clock, command-output, and score helpers.
export {
  languageFor,
  formatClock,
  formatCommandOutput,
  buildFileTree,
  computeBestScores,
  formatSaveLabel,
  getDirtyFiles,
} from '../feature-deployment/utils';

export function stageLabel(stageNumber: number, stageType?: string): string {
  if (stageType === 'feature' || stageNumber === 2) return 'Stage 2 · Feature Implementation';
  return 'Stage 1 · Project Repair';
}

export function shortStageLabel(stageNumber: number): string {
  return stageNumber === 2 ? 'Stage 2: Feature' : 'Stage 1: Repair';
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

export function stageStatusLabel(status: string): string {
  const map: Record<string, string> = {
    LOCKED: 'Locked',
    AWAITING_APPROVAL: 'Awaiting approval',
    IN_PROGRESS: 'In progress',
    SUBMITTED: 'Submitted',
    EVALUATED: 'Evaluated',
  };
  return map[status] || status || '—';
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
