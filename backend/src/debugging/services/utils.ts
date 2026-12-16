export class DebuggingHttpError extends Error {
  status: number;
  statusCode: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.statusCode = status;
  }
}

export function isValidObjectId(value: unknown): boolean {
  return typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value);
}

export function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(n) || 0));
}

export function byteLength(value: unknown): number {
  return Buffer.byteLength(String(value ?? ''), 'utf8');
}

export function truncate(value: unknown, maxBytes = 65536): string {
  const text = String(value ?? '');
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  return Buffer.from(text, 'utf8').subarray(0, maxBytes).toString('utf8');
}

/**
 * Output comparison contract shared with the existing coding module:
 * JSON-normalized, whitespace-insensitive, case-insensitive, Python literals mapped.
 */
export function normalizeOutput(value: string): string {
  const trimmed = String(value ?? '').trim();
  if (trimmed === '') return '';
  try {
    return JSON.stringify(JSON.parse(trimmed)).replace(/\s+/g, '').toLowerCase();
  } catch {
    const lower = trimmed.toLowerCase();
    if (lower === 'true') return 'true';
    if (lower === 'false') return 'false';
    if (lower === 'none' || lower === 'null') return 'null';
    return trimmed.replace(/\s+/g, '').toLowerCase();
  }
}

export function pickString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function toStringArray(value: unknown, max = 100): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(v => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .slice(0, max);
}

export function escapeRegex(value: string): string {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80);
}
