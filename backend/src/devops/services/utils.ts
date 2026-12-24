import { DO_LIMITS } from '../constants';
import { safeRelativePath, createHttpError } from '../../featureDeployment/services/utils';
// Reuse the shared Feature Deployment path/command safety helpers.
export {
  safeRelativePath,
  isPathInside,
  createHttpError,
  splitCommand,
  normalizeOutput,
  truncate,
} from '../../featureDeployment/services/utils';

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export function safeList(value: any, fallback: string[] = []): string[] {
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // comma separated
    }
    return value.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return fallback;
}

export function safeJson(value: any, fallback: any = {}): any {
  if (value && typeof value === 'object') return value;
  if (typeof value === 'string' && value.trim()) {
    try { return JSON.parse(value); } catch { return fallback; }
  }
  return fallback;
}

export function toArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

export interface SafeFile { path: string; content: string; }

export function normalizeFiles(input: any, label = 'File', maxFiles = DO_LIMITS.maxFilesPerTask): SafeFile[] {
  const list = toArray(input);
  if (list.length > maxFiles) throw createHttpError(400, `Too many ${label.toLowerCase()}s`);
  const seen = new Set<string>();
  let total = 0;
  return list.map((f: any) => {
    let rel: string;
    try {
      rel = safeRelativePath(f?.path);
    } catch (err: any) {
      throw createHttpError(400, `${label}: ${err?.message || 'invalid path'}`);
    }
    if (seen.has(rel)) throw createHttpError(400, `Duplicate file path: ${rel}`);
    seen.add(rel);
    const content = String(f?.content ?? '');
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > DO_LIMITS.maxFileBytes) throw createHttpError(413, `${label} ${rel} is too large`);
    total += bytes;
    if (total > DO_LIMITS.maxTaskBytes) throw createHttpError(413, 'Files exceed size limit');
    return { path: rel, content };
  });
}

/** Parse PASS <id> / FAIL <id> markers from evaluator output. */
export function parseMarkers(output: string): Array<{ status: 'PASS' | 'FAIL'; id: string; message: string }> {
  const markers: Array<{ status: 'PASS' | 'FAIL'; id: string; message: string }> = [];
  const regex = /^\s*(PASS|FAIL)\s+([a-zA-Z0-9_-]+)(?:\s*[-:]\s*(.*))?$/gm;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(String(output || ''))) !== null) {
    markers.push({ status: m[1] as 'PASS' | 'FAIL', id: m[2], message: (m[3] || '').trim() });
  }
  return markers;
}
