import { SEC_LIMITS } from '../constants';
import { safeRelativePath, createHttpError } from '../../featureDeployment/services/utils';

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

export function toArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

export interface SafeFile {
  path: string;
  content: string;
}

/** Validate a list of project files (safe relative paths + size limits). */
export function normalizeFiles(input: any, label = 'File', maxFiles = SEC_LIMITS.maxFilesPerTask): SafeFile[] {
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
    if (bytes > SEC_LIMITS.maxFileBytes) throw createHttpError(413, `${label} ${rel} is too large`);
    total += bytes;
    if (total > SEC_LIMITS.maxTaskBytes) throw createHttpError(413, 'Project files exceed size limit');
    return { path: rel, content };
  });
}

export function normalizeFindings(input: any): any[] {
  const list = toArray(input);
  return list.slice(0, SEC_LIMITS.maxFindings).map((f: any, i: number) => {
    const field = (name: string) => String(f?.[name] ?? '').slice(0, SEC_LIMITS.maxFindingsFieldLength);
    return {
      vulnerabilityCategory: field('vulnerabilityCategory'),
      affectedFile: field('affectedFile').replace(/\\/g, '/'),
      affectedLocation: field('affectedLocation'),
      rootCause: field('rootCause'),
      securityImpact: field('securityImpact'),
      proposedRemediation: field('proposedRemediation'),
    };
  });
}

/** Lowercase alphanumeric words used for deterministic keyword matching. */
export function normalizeText(value: string): string {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Share of expected keyword phrases that appear in the candidate text. */
export function keywordMatchRatio(text: string, keywords: string[] = []): number {
  const expected = keywords.map((k) => normalizeText(k)).filter(Boolean);
  if (expected.length === 0) return 0;
  const haystack = ` ${normalizeText(text)} `;
  let matched = 0;
  for (const phrase of expected) {
    if (haystack.includes(` ${phrase} `) || haystack.includes(phrase)) matched += 1;
  }
  return matched / expected.length;
}
