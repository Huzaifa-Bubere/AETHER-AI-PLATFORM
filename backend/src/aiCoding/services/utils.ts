import { AC_LIMITS } from '../constants';

// Reuse the shared path/command safety helpers from the Feature Deployment
// workspace instead of creating a second implementation.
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

/** Normalize a weight map so the values are non-negative and sum to 1. */
export function normalizeWeights(input: any, fallback: Record<string, number>): Record<string, number> {
  const source = input && typeof input === 'object' ? input : {};
  const positiveSourceKeys = Object.keys(source).filter((key) => Number.isFinite(Number(source[key])) && Number(source[key]) > 0);
  // When the caller supplies valid weights, use exactly those keys. Otherwise
  // fall back to the default distribution.
  const keys = positiveSourceKeys.length > 0 ? Object.keys(source) : Object.keys(fallback);
  const cleaned: Record<string, number> = {};
  let total = 0;
  for (const key of keys) {
    const raw = positiveSourceKeys.length > 0 ? Number(source[key]) : Number(fallback[key] ?? 0);
    const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
    cleaned[key] = value;
    total += value;
  }
  if (total <= 0) {
    const fallbackTotal = Object.values(fallback).reduce((s, v) => s + Number(v || 0), 0) || 1;
    const out: Record<string, number> = {};
    for (const key of Object.keys(fallback)) out[key] = round4(Number(fallback[key] || 0) / fallbackTotal);
    return out;
  }
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(cleaned)) out[key] = round4(value / total);
  return out;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function safeList(value: any, fallback: string[] = []): string[] {
  if (Array.isArray(value)) return value.map(String).filter((v) => v.trim().length > 0);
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

export function assertWithinLimits(files: Array<{ path: string; content: string }>): void {
  if (!Array.isArray(files)) throw makeError(400, 'files must be an array');
  if (files.length > AC_LIMITS.maxFilesPerTemplate) throw makeError(400, 'Too many files');
  let total = 0;
  for (const file of files) {
    total += Buffer.byteLength(String(file.content ?? ''), 'utf8');
    if (total > AC_LIMITS.maxTemplateBytes) throw makeError(413, 'Project exceeds size limit');
  }
}

function makeError(statusCode: number, message: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.status = statusCode;
  return err;
}
