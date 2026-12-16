import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';
import { FD_LIMITS } from '../constants';
import { createHttpError, isPathInside, safeRelativePath, truncate } from './utils';

const WORKSPACE_ROOT = path.join(os.tmpdir(), 'aether-fd-workspaces');

function workspaceDir(workspaceId: string): string {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(workspaceId)) throw createHttpError(400, 'Invalid workspace id');
  const dir = path.join(WORKSPACE_ROOT, workspaceId);
  if (!isPathInside(WORKSPACE_ROOT, dir)) throw createHttpError(400, 'Invalid workspace path');
  return dir;
}

export async function ensureWorkspaceRoot(): Promise<void> {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
}

export function newWorkspaceId(): string {
  return `ws-${randomUUID()}`;
}

export async function createWorkspace(workspaceId: string, files: Array<{ path: string; content: string }>): Promise<string> {
  const root = workspaceDir(workspaceId);
  await fs.mkdir(root, { recursive: true });
  for (const file of files || []) {
    const rel = safeRelativePath(file.path);
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (Buffer.byteLength(file.content || '', 'utf8') > FD_LIMITS.maxFileBytes) {
      throw createHttpError(413, `File ${rel} exceeds size limit`);
    }
    await fs.writeFile(full, file.content || '', 'utf8');
  }
  return root;
}

export async function destroyWorkspace(workspaceId: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  try {
    await fs.rm(root, { recursive: true, force: true });
  } catch {
    // ignore
  }
  stopPreview(workspaceId);
}

export async function listWorkspaceFiles(workspaceId: string): Promise<string[]> {
  const root = workspaceDir(workspaceId);
  const out: string[] = [];
  async function walk(dir: string, prefix: string) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel);
      else out.push(rel);
    }
  }
  await walk(root, '');
  return out.sort();
}

export async function readWorkspaceFile(workspaceId: string, filePath: string): Promise<string> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  return fs.readFile(full, 'utf8');
}

export async function writeWorkspaceFile(workspaceId: string, filePath: string, content: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  if (Buffer.byteLength(content || '', 'utf8') > FD_LIMITS.maxFileBytes) throw createHttpError(413, 'File too large');
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content || '', 'utf8');
}

export async function createWorkspaceFile(workspaceId: string, filePath: string, content = ''): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  try {
    await fs.access(full);
    throw createHttpError(409, 'File already exists');
  } catch (err: any) {
    if (err?.statusCode === 409) throw err;
  }
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
}

export async function deleteWorkspaceFile(workspaceId: string, filePath: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  await fs.rm(full, { recursive: true, force: true });
}

export async function renameWorkspaceFile(workspaceId: string, fromPath: string, toPath: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const fromRel = safeRelativePath(fromPath);
  const toRel = safeRelativePath(toPath);
  const fromFull = path.join(root, fromRel);
  const toFull = path.join(root, toRel);
  if (!isPathInside(root, fromFull) || !isPathInside(root, toFull)) throw createHttpError(403, 'Access denied');
  await fs.mkdir(path.dirname(toFull), { recursive: true });
  await fs.rename(fromFull, toFull);
}

export interface CommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

const runningPreviews = new Map<string, ChildProcess>();

export async function runWorkspaceCommand(
  workspaceId: string,
  command: string,
  args: string[] = [],
  options: { timeoutMs?: number; allowedCommands?: string[]; env?: NodeJS.ProcessEnv } = {},
): Promise<CommandResult> {
  const root = workspaceDir(workspaceId);
  const cmd = String(command || '').trim();
  if (!cmd) throw createHttpError(400, 'Command is required');
  const allowed = options.allowedCommands || [];
  if (allowed.length > 0 && !allowed.includes(cmd)) {
    throw createHttpError(403, `Command '${cmd}' is not allowed`);
  }
  const timeoutMs = Math.max(1000, Math.min(300000, Number(options.timeoutMs) || 120000));
  const start = Date.now();
  return new Promise<CommandResult>((resolve) => {
    const proc = spawn(cmd, args, {
      cwd: root,
      shell: false,
      windowsHide: true,
      env: { ...process.env, ...options.env, CI: 'true' },
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill(); } catch { /* ignore */ }
    }, timeoutMs);
    proc.stdout.on('data', (d) => { stdout += String(d); if (stdout.length > FD_LIMITS.maxCommandOutputBytes) stdout = stdout.slice(0, FD_LIMITS.maxCommandOutputBytes); });
    proc.stderr.on('data', (d) => { stderr += String(d); if (stderr.length > FD_LIMITS.maxCommandOutputBytes) stderr = stderr.slice(0, FD_LIMITS.maxCommandOutputBytes); });
    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve({ command: [cmd, ...args].join(' '), exitCode: null, stdout: truncate(stdout), stderr: truncate(err.message || stderr), durationMs: Date.now() - start, timedOut: false });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ command: [cmd, ...args].join(' '), exitCode: timedOut ? null : code, stdout: truncate(stdout), stderr: truncate(stderr), durationMs: Date.now() - start, timedOut });
    });
  });
}

export async function runWorkspaceShellString(
  workspaceId: string,
  commandString: string,
  allowedCommands: string[],
  timeoutMs = 120000,
): Promise<CommandResult> {
  const parts = commandString.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) throw createHttpError(400, 'Command is required');
  const [cmd, ...args] = parts;
  return runWorkspaceCommand(workspaceId, cmd, args, { timeoutMs, allowedCommands });
}

export function startPreview(workspaceId: string, commandString: string, allowedCommands: string[]): { started: boolean; message: string } {
  const parts = commandString.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { started: false, message: 'No preview command configured' };
  const [cmd, ...args] = parts;
  if (allowedCommands.length > 0 && !allowedCommands.includes(cmd)) {
    return { started: false, message: `Command '${cmd}' is not allowed` };
  }
  try {
    const root = workspaceDir(workspaceId);
    const proc = spawn(cmd, args, { cwd: root, shell: false, windowsHide: true, env: { ...process.env, CI: 'true' } });
    runningPreviews.set(workspaceId, proc);
    proc.on('exit', () => runningPreviews.delete(workspaceId));
    return { started: true, message: 'Preview process started' };
  } catch (err: any) {
    return { started: false, message: err?.message || 'Failed to start preview' };
  }
}

export function stopPreview(workspaceId: string): boolean {
  const proc = runningPreviews.get(workspaceId);
  if (!proc) return false;
  try { proc.kill(); } catch { /* ignore */ }
  runningPreviews.delete(workspaceId);
  return true;
}

export async function snapshotWorkspaceFiles(workspaceId: string): Promise<Array<{ path: string; content: string }>> {
  const files = await listWorkspaceFiles(workspaceId);
  const out: Array<{ path: string; content: string }> = [];
  for (const f of files) {
    try {
      const content = await readWorkspaceFile(workspaceId, f);
      out.push({ path: f, content });
    } catch {
      // skip binary/unreadable
    }
  }
  return out;
}
