import path from 'path';
import { FD_LIMITS } from '../constants';

export function truncate(value: string, max = FD_LIMITS.maxCommandOutputBytes): string {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  return text.slice(0, max) + `\n... [truncated ${text.length - max} chars]`;
}

export function safeRelativePath(input: string): string {
  const raw = String(input ?? '').replace(/\\/g, '/');
  if (!raw || raw.includes('\0')) throw new Error('Invalid file path');
  const normalized = path.posix.normalize(raw).replace(/^\/+/, '');
  if (!normalized || normalized === '.' || normalized.startsWith('..') || normalized.includes('../')) {
    throw new Error('Path traversal is not allowed');
  }
  // block absolute windows drive paths
  if (/^[a-zA-Z]:/.test(normalized)) throw new Error('Invalid file path');
  return normalized;
}

export function isPathInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function nowPlusMinutes(minutes: number): Date {
  return new Date(Date.now() + Math.max(1, minutes) * 60 * 1000);
}

export function createHttpError(statusCode: number, message: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.status = statusCode;
  return err;
}

export function splitCommand(command: string): string[] {
  // Simple whitespace split. No shell parsing; callers must not pass shell metacharacters.
  return String(command || '').trim().split(/\s+/).filter(Boolean);
}

export function normalizeOutput(value: string): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}
