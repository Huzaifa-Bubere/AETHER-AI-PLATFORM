import { promises as fs, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { spawn, ChildProcess } from 'child_process';
import { randomUUID, randomBytes } from 'crypto';
import { FD_LIMITS } from '../constants';
import { createHttpError, isPathInside, safeRelativePath, truncate, splitCommand } from './utils';

const WORKSPACE_ROOT = process.env.FD_WORKSPACE_ROOT
  ? path.resolve(process.env.FD_WORKSPACE_ROOT)
  : path.join(os.tmpdir(), 'aether-fd-workspaces');
const RUNTIME_ROOT = path.join(os.tmpdir(), 'aether-fd-runtime');

interface PreviewSession {
  proc: ChildProcess;
  port: number;
  token: string;
  startedAt: number;
  logs: string[];
  workspaceId: string;
}

const runningPreviews = new Map<string, PreviewSession>();
const previewsByToken = new Map<string, PreviewSession>();
const runningCommands = new Map<string, Set<ChildProcess>>();

export function workspaceDir(workspaceId: string): string {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(workspaceId)) throw createHttpError(400, 'Invalid workspace id');
  const dir = path.join(WORKSPACE_ROOT, workspaceId);
  if (!isPathInside(WORKSPACE_ROOT, dir)) throw createHttpError(400, 'Invalid workspace path');
  return dir;
}

/** Local process execution is for development and tests only. */
export function isLocalExecutionAllowed(): boolean {
  if (process.env.FD_EXECUTION_PROVIDER === 'docker') return false;
  if (process.env.NODE_ENV !== 'production') return true;
  return process.env.ALLOW_UNSAFE_LOCAL_CODE_EXECUTION === 'true';
}

function assertLocalExecutionAllowed(): void {
  if (!isLocalExecutionAllowed()) {
    throw createHttpError(503, 'Isolated execution provider is not enabled. Configure FD_EXECUTION_PROVIDER=docker.');
  }
}

export async function ensureWorkspaceRoot(): Promise<void> {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  await fs.mkdir(RUNTIME_ROOT, { recursive: true });
}

export function newWorkspaceId(): string {
  return `ws-${randomUUID()}`;
}

function runtimeDirs(workspaceId: string): { home: string; tmp: string } {
  const base = path.join(RUNTIME_ROOT, workspaceId);
  return { home: path.join(base, 'home'), tmp: path.join(base, 'tmp') };
}

/** Build an allow-listed environment. Backend secrets are never inherited. */
function safeEnv(workspaceId: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const keys = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'COMSPEC', 'PATHEXT', 'WINDIR'];
  const env: NodeJS.ProcessEnv = {};
  for (const key of keys) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const dirs = runtimeDirs(workspaceId);
  env.HOME = dirs.home;
  env.USERPROFILE = dirs.home;
  env.TMP = dirs.tmp;
  env.TEMP = dirs.tmp;
  env.TMPDIR = dirs.tmp;
  env.CI = 'true';
  env.NO_COLOR = '1';
  env.NPM_CONFIG_UPDATE_NOTIFIER = 'false';
  env.NPM_CONFIG_FUND = 'false';
  env.NPM_CONFIG_AUDIT = 'false';
  env.GIT_TERMINAL_PROMPT = '0';
  for (const [key, value] of Object.entries(extra)) {
    if (/^[A-Z0-9_]+$/.test(key)) env[key] = String(value);
  }
  return env;
}

async function prepareRuntimeDirs(workspaceId: string): Promise<void> {
  const dirs = runtimeDirs(workspaceId);
  await fs.mkdir(dirs.home, { recursive: true });
  await fs.mkdir(dirs.tmp, { recursive: true });
}

async function ensureInsideRoot(root: string, full: string): Promise<void> {
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  try {
    const realRoot = await fs.realpath(root);
    const realTarget = await fs.realpath(full);
    if (!isPathInside(realRoot, realTarget)) throw createHttpError(403, 'Access denied');
  } catch (err: any) {
    if (err?.statusCode === 403) throw err;
  }
}

export async function createWorkspace(workspaceId: string, files: Array<{ path: string; content: string }>): Promise<string> {
  const root = workspaceDir(workspaceId);
  await fs.mkdir(root, { recursive: true });
  await prepareRuntimeDirs(workspaceId);
  if (!Array.isArray(files)) return root;
  if (files.length > FD_LIMITS.maxFilesPerTemplate) throw createHttpError(413, 'Too many files');
  let total = 0;
  for (const file of files) {
    const rel = safeRelativePath(file.path);
    const content = String(file.content ?? '');
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > FD_LIMITS.maxFileBytes) throw createHttpError(413, `File ${rel} exceeds size limit`);
    total += bytes;
    if (total > FD_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Workspace exceeds size limit');
    const full = path.join(root, rel);
    if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return root;
}

function killProcessTree(proc: ChildProcess): void {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      proc.kill('SIGKILL');
    }
  } catch {
    // process already ended
  }
}

export async function destroyWorkspace(workspaceId: string): Promise<void> {
  stopPreview(workspaceId);
  const running = runningCommands.get(workspaceId);
  if (running) {
    for (const proc of running) killProcessTree(proc);
    runningCommands.delete(workspaceId);
  }
  try {
    const root = workspaceDir(workspaceId);
    await fs.rm(root, { recursive: true, force: true });
  } catch {
    // ignore
  }
  try {
    await fs.rm(path.join(RUNTIME_ROOT, workspaceId), { recursive: true, force: true });
  } catch {
    // ignore
  }
}

export async function listWorkspaceFiles(workspaceId: string): Promise<string[]> {
  const root = workspaceDir(workspaceId);
  const out: string[] = [];
  async function walk(dir: string, prefix: string, count: { n: number }) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      if (entry.isSymbolicLink()) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel, count);
      else {
        count.n += 1;
        if (count.n > 5000) throw createHttpError(413, 'Workspace has too many files');
        out.push(rel);
      }
    }
  }
  await walk(root, '', { n: 0 });
  return out.sort();
}

export async function readWorkspaceFile(workspaceId: string, filePath: string): Promise<string> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  await ensureInsideRoot(root, full);
  const stat = await fs.lstat(full);
  if (stat.isSymbolicLink() || !stat.isFile()) throw createHttpError(400, 'Not a regular file');
  return fs.readFile(full, 'utf8');
}

export async function writeWorkspaceFile(workspaceId: string, filePath: string, content: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  if (Buffer.byteLength(content || '', 'utf8') > FD_LIMITS.maxFileBytes) throw createHttpError(413, 'File too large');
  await fs.mkdir(path.dirname(full), { recursive: true });
  await ensureInsideRoot(root, path.dirname(full));
  try {
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) throw createHttpError(403, 'Symbolic links are not allowed');
  } catch (err: any) {
    if (err?.statusCode === 403) throw err;
  }
  await fs.writeFile(full, content || '', 'utf8');
}

export async function createWorkspaceFile(workspaceId: string, filePath: string, content = ''): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  if (Buffer.byteLength(content || '', 'utf8') > FD_LIMITS.maxFileBytes) throw createHttpError(413, 'File too large');
  try {
    await fs.access(full);
    throw createHttpError(409, 'File already exists');
  } catch (err: any) {
    if (err?.statusCode === 409) throw err;
  }
  const files = await listWorkspaceFiles(workspaceId);
  if (files.length >= FD_LIMITS.maxFilesPerTemplate * 5) throw createHttpError(413, 'Too many workspace files');
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
}

export async function deleteWorkspaceFile(workspaceId: string, filePath: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(filePath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  await ensureInsideRoot(root, full);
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

export async function createWorkspaceFolder(workspaceId: string, folderPath: string): Promise<void> {
  const root = workspaceDir(workspaceId);
  const rel = safeRelativePath(folderPath);
  const full = path.join(root, rel);
  if (!isPathInside(root, full)) throw createHttpError(403, 'Access denied');
  await fs.mkdir(full, { recursive: true });
}

export interface CommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

function resolveExecutable(command: string): { file: string; args: string[] } {
  const cmd = String(command || '').trim();
  const lower = cmd.toLowerCase();
  if (process.platform === 'win32') {
    if (lower === 'npm' || lower === 'npx') {
      const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', `${lower}-cli.js`);
      if (existsSync(cli)) return { file: process.execPath, args: [cli] };
    }
    if (lower === 'node') return { file: process.execPath, args: [] };
    if (lower === 'git') {
      for (const candidate of ['C:/Program Files/Git/cmd/git.exe', 'C:/Program Files/Git/bin/git.exe']) {
        if (existsSync(candidate)) return { file: candidate, args: [] };
      }
    }
  }
  if (lower === 'node') return { file: process.execPath, args: [] };
  return { file: cmd, args: [] };
}

function validateCommandInput(command: string, args: string[]): void {
  if (!/^[a-zA-Z0-9._-]+$/.test(command)) throw createHttpError(400, 'Invalid command name');
  for (const arg of args) {
    if (!/^[a-zA-Z0-9_@%+=:,./\\~-]+$/.test(String(arg))) {
      throw createHttpError(400, 'Command argument contains unsupported characters');
    }
  }
}

export async function runWorkspaceCommand(
  workspaceId: string,
  command: string,
  args: string[] = [],
  options: { timeoutMs?: number; allowedCommands?: string[]; installPolicy?: string } = {},
): Promise<CommandResult> {
  assertLocalExecutionAllowed();
  const root = workspaceDir(workspaceId);
  const cmd = String(command || '').trim();
  if (!cmd) throw createHttpError(400, 'Command is required');
  const allowed = options.allowedCommands || [];
  if (allowed.length > 0 && !allowed.includes(cmd)) {
    throw createHttpError(403, `Command '${cmd}' is not allowed`);
  }
  let safeArgs = Array.isArray(args) ? args.map(String) : [];
  validateCommandInput(cmd, safeArgs);
  if (cmd === 'npm' && (safeArgs[0] === 'install' || safeArgs[0] === 'ci')) {
    if (options.installPolicy === 'disabled') {
      throw createHttpError(403, 'Dependency installation is disabled for this template');
    }
    // Approved install strategy: do not run dependency lifecycle scripts unless
    // the admin explicitly sets installPolicy to "open".
    if (options.installPolicy !== 'open' && !safeArgs.includes('--ignore-scripts')) {
      safeArgs = [...safeArgs, '--ignore-scripts'];
    }
  }
  await prepareRuntimeDirs(workspaceId);
  const timeoutMs = Math.max(1000, Math.min(300000, Number(options.timeoutMs) || 120000));
  const start = Date.now();
  const resolved = resolveExecutable(cmd);
  return new Promise<CommandResult>((resolve) => {
    let proc: ChildProcess;
    try {
      proc = spawn(resolved.file, [...resolved.args, ...safeArgs], {
        cwd: root,
        shell: false,
        windowsHide: true,
        env: safeEnv(workspaceId),
      });
    } catch (err: any) {
      resolve({ command: [cmd, ...safeArgs].join(' '), exitCode: null, stdout: '', stderr: truncate(err?.message || 'Failed to start command'), durationMs: Date.now() - start, timedOut: false });
      return;
    }
    const set = runningCommands.get(workspaceId) || new Set<ChildProcess>();
    set.add(proc);
    runningCommands.set(workspaceId, set);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const finish = (result: CommandResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      set.delete(proc);
      resolve(result);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(proc);
    }, timeoutMs);
    proc.stdout?.on('data', (d) => {
      stdout += String(d);
      if (stdout.length > FD_LIMITS.maxCommandOutputBytes) stdout = stdout.slice(0, FD_LIMITS.maxCommandOutputBytes);
    });
    proc.stderr?.on('data', (d) => {
      stderr += String(d);
      if (stderr.length > FD_LIMITS.maxCommandOutputBytes) stderr = stderr.slice(0, FD_LIMITS.maxCommandOutputBytes);
    });
    proc.on('error', (err) => {
      finish({ command: [cmd, ...safeArgs].join(' '), exitCode: null, stdout: truncate(stdout), stderr: truncate(err.message || stderr), durationMs: Date.now() - start, timedOut: false });
    });
    proc.on('close', (code) => {
      finish({ command: [cmd, ...safeArgs].join(' '), exitCode: timedOut ? null : code, stdout: truncate(stdout), stderr: truncate(stderr), durationMs: Date.now() - start, timedOut });
    });
  });
}

export function parseWorkspaceCommand(commandString: string): { command: string; args: string[] } {
  const parts = splitCommand(commandString);
  if (parts.length === 0) throw createHttpError(400, 'Command is required');
  const [command, ...args] = parts;
  validateCommandInput(command, args);
  return { command, args };
}

export async function runWorkspaceShellString(
  workspaceId: string,
  commandString: string,
  allowedCommands: string[],
  timeoutMs = 120000,
  installPolicy?: string,
): Promise<CommandResult> {
  const { command, args } = parseWorkspaceCommand(commandString);
  return runWorkspaceCommand(workspaceId, command, args, { timeoutMs, allowedCommands, installPolicy });
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function waitForPort(port: number, proc: ChildProcess, timeoutMs = 12000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      resolve(ok);
    };
    const attempt = () => {
      if (done) return;
      if (proc.exitCode !== null) return finish(false);
      const socket = net.connect({ host: '127.0.0.1', port });
      socket.once('connect', () => { socket.destroy(); finish(true); });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() >= deadline) finish(false);
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

export async function startPreview(
  workspaceId: string,
  commandString: string,
  allowedCommands: string[],
  installPolicy?: string,
): Promise<{ started: boolean; message: string; token?: string; previewPath?: string; port?: number }> {
  assertLocalExecutionAllowed();
  stopPreview(workspaceId);
  let parsed: { command: string; args: string[] };
  try {
    parsed = parseWorkspaceCommand(commandString);
  } catch (err: any) {
    return { started: false, message: err?.message || 'No preview command configured' };
  }
  if (allowedCommands.length > 0 && !allowedCommands.includes(parsed.command)) {
    return { started: false, message: `Command '${parsed.command}' is not allowed` };
  }
  try {
    const root = workspaceDir(workspaceId);
    await prepareRuntimeDirs(workspaceId);
    const port = await getFreePort();
    const resolved = resolveExecutable(parsed.command);
    const proc = spawn(resolved.file, [...resolved.args, ...parsed.args], {
      cwd: root,
      shell: false,
      windowsHide: true,
      env: safeEnv(workspaceId, { PORT: String(port), HOST: '127.0.0.1' }),
    });
    const session: PreviewSession = {
      proc,
      port,
      token: randomBytes(24).toString('hex'),
      startedAt: Date.now(),
      logs: [],
      workspaceId,
    };
    const pushLog = (text: string) => {
      session.logs.push(text);
      if (session.logs.length > 500) session.logs.splice(0, session.logs.length - 500);
      if (session.logs.join('').length > FD_LIMITS.maxCommandOutputBytes) {
        session.logs.splice(0, Math.max(1, Math.floor(session.logs.length / 4)));
      }
    };
    proc.stdout?.on('data', (d) => pushLog(String(d)));
    proc.stderr?.on('data', (d) => pushLog(String(d)));
    proc.on('exit', () => {
      if (runningPreviews.get(workspaceId) === session) runningPreviews.delete(workspaceId);
      previewsByToken.delete(session.token);
    });
    proc.on('error', (err) => pushLog(`Preview error: ${err.message}\n`));
    runningPreviews.set(workspaceId, session);
    previewsByToken.set(session.token, session);
    const ready = await waitForPort(port, proc);
    if (!ready) {
      const logs = session.logs.join('').slice(0, 4000);
      if (proc.exitCode === null) killProcessTree(proc);
      runningPreviews.delete(workspaceId);
      previewsByToken.delete(session.token);
      return { started: false, message: `Preview did not become ready. ${logs}` };
    }
    return {
      started: true,
      message: 'Preview started',
      token: session.token,
      previewPath: `/feature-deployment/preview/${session.token}/`,
      port,
    };
  } catch (err: any) {
    return { started: false, message: err?.message || 'Failed to start preview' };
  }
}

export function stopPreview(workspaceId: string): boolean {
  const session = runningPreviews.get(workspaceId);
  if (!session) return false;
  killProcessTree(session.proc);
  runningPreviews.delete(workspaceId);
  previewsByToken.delete(session.token);
  return true;
}

export function getPreviewByToken(token: string): PreviewSession | undefined {
  return previewsByToken.get(String(token || ''));
}

export function getPreviewForWorkspace(workspaceId: string): PreviewSession | undefined {
  return runningPreviews.get(workspaceId);
}

export function getPreviewLogs(workspaceId: string): string {
  return runningPreviews.get(workspaceId)?.logs.join('') || '';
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
