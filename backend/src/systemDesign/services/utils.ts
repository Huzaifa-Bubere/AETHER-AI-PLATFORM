export class SdHttpError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function slugify(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function stringArray(value: unknown, maxItems = 30, maxLen = 500): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(v => typeof v === 'string')
    .map(v => (v as string).trim())
    .filter(Boolean)
    .map(v => v.slice(0, maxLen))
    .slice(0, maxItems);
}
