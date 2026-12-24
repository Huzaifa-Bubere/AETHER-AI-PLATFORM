import { promises as fs, existsSync } from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawn, ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { DO_LIMITS } from '../constants';
import { createHttpError, isPathInside, safeRelativePath, truncate } from './utils';

const META_ROOT = path.join(os.tmpdir(), 'aether-devops-meta');
const HOME_ROOT = path.join(os.tmpdir(), 'aether-devops-home');

/** Persistent per-workspace simulator state (kept outside the candidate workspace). */
interface WorkspaceMeta {
  permissions: Record<string, string>;
  env: Record<string, string>;
  docker: { images: Array<{ name: string; dockerfile: string; ports: number[] }>; containers: Array<any>; networks: string[] };
  k8s: { resources: Array<{ kind: string; name: string; namespace: string; replicas?: number; image?: string; port?: number; raw: string }> };
}

function emptyMeta(): WorkspaceMeta {
  return { permissions: {}, env: {}, docker: { images: [], containers: [], networks: ['bridge', 'host', 'none'] }, k8s: { resources: [] } };
}

async function metaFile(workspaceId: string): Promise<string> {
  await fs.mkdir(META_ROOT, { recursive: true });
  return path.join(META_ROOT, `${workspaceId}.json`);
}

export async function getMeta(workspaceId: string): Promise<WorkspaceMeta> {
  try {
    const raw = await fs.readFile(await metaFile(workspaceId), 'utf8');
    const parsed = JSON.parse(raw);
    return { ...emptyMeta(), ...parsed, docker: { ...emptyMeta().docker, ...(parsed.docker || {}) }, k8s: { ...emptyMeta().k8s, ...(parsed.k8s || {}) } };
  } catch {
    return emptyMeta();
  }
}

export async function saveMeta(workspaceId: string, meta: WorkspaceMeta): Promise<void> {
  await fs.writeFile(await metaFile(workspaceId), JSON.stringify(meta), 'utf8');
}

export async function copyMeta(sourceWorkspaceId: string, targetWorkspaceId: string): Promise<void> {
  const meta = await getMeta(sourceWorkspaceId);
  await saveMeta(targetWorkspaceId, meta);
}

export async function deleteMeta(workspaceId: string): Promise<void> {
  await fs.rm(await metaFile(workspaceId), { force: true }).catch(() => undefined);
}

export async function newWorkspaceWithFiles(files: Array<{ path: string; content: string }>, env: Record<string, string> = {}): Promise<string> {
  const workspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(workspaceId, files);
  const meta = emptyMeta();
  meta.env = { ...env };
  await saveMeta(workspaceId, meta);
  return workspaceId;
}

export async function destroyEnvironment(workspaceId: string): Promise<void> {
  await workspace.destroyWorkspace(workspaceId).catch(() => undefined);
  await deleteMeta(workspaceId);
  await fs.rm(path.join(HOME_ROOT, workspaceId), { recursive: true, force: true }).catch(() => undefined);
}

function workspaceRoot(workspaceId: string): string {
  return workspace.workspaceDir(workspaceId);
}

/** Convert a shell cwd (e.g. /deployment) + target into a safe absolute+relative pair. */
export function resolveShellPath(workspaceId: string, cwd: string, target: string): { rel: string; abs: string; pwd: string } {
  const root = workspaceRoot(workspaceId);
  let raw = String(target ?? '').trim();
  if (!raw || raw === '.') raw = '';
  if (raw === '~') raw = '/';
  if (raw.startsWith('~/')) raw = '/' + raw.slice(2);
  const normalizedCwd = String(cwd || '/').replace(/\\/g, '/');
  const joined = raw.startsWith('/') ? raw : `${normalizedCwd.replace(/\/$/, '')}/${raw}`;
  const posix = path.posix.normalize(joined || '/');
  if (!posix.startsWith('/')) throw createHttpError(400, 'Invalid path');
  const relRaw = posix.replace(/^\/+/, '');
  if (relRaw === '' || relRaw === '.') return { rel: '', abs: root, pwd: '/' };
  const rel = safeRelativePath(relRaw);
  const abs = path.join(root, rel);
  if (!isPathInside(root, abs)) throw createHttpError(403, 'Access denied');
  return { rel, abs, pwd: `/${rel}` };
}

function ensureInside(root: string, target: string): void {
  if (!isPathInside(root, target)) throw createHttpError(403, 'Access denied');
}

async function rejectSymlink(abs: string): Promise<void> {
  try {
    const st = await fs.lstat(abs);
    if (st.isSymbolicLink()) throw createHttpError(403, 'Symbolic links are not allowed');
  } catch (err: any) {
    if (err?.statusCode === 403) throw err;
  }
}

function sanitizeEnv(workspaceId: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const keys = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'COMSPEC', 'PATHEXT', 'WINDIR'];
  const env: NodeJS.ProcessEnv = {};
  for (const key of keys) if (process.env[key]) env[key] = process.env[key];
  const home = path.join(HOME_ROOT, workspaceId);
  env.HOME = home;
  env.USERPROFILE = home;
  env.TMP = home;
  env.TEMP = home;
  env.TMPDIR = home;
  env.NO_COLOR = '1';
  env.GIT_TERMINAL_PROMPT = '0';
  for (const [k, v] of Object.entries(extra)) if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) env[k] = String(v);
  return env;
}

function resolveExecutable(cmd: string): string {
  const lower = cmd.toLowerCase();
  if (lower === 'node') return process.execPath;
  if (process.platform === 'win32') {
    if (lower === 'npm' || lower === 'npx') {
      const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', `${lower}-cli.js`);
      if (existsSync(cli)) return cli;
    }
    if (lower === 'git') {
      for (const c of ['C:/Program Files/Git/cmd/git.exe', 'C:/Program Files/Git/bin/git.exe']) if (existsSync(c)) return c;
    }
    if (lower === 'bash' || lower === 'sh') {
      for (const c of ['C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe', 'C:/Windows/System32/bash.exe']) if (existsSync(c)) return c;
    }
  }
  return cmd;
}

function killTree(proc: ChildProcess): void {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32' && proc.pid) spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else proc.kill('SIGKILL');
  } catch { /* ignore */ }
}

function spawnCapture(opts: {
  workspaceId: string; cwd: string; file: string; args: string[]; timeoutMs: number; env: NodeJS.ProcessEnv; input?: string;
}): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let proc: ChildProcess;
    try {
      proc = spawn(opts.file, opts.args, { cwd: opts.cwd, shell: false, windowsHide: true, env: opts.env });
    } catch (err: any) {
      resolve({ exitCode: 127, stdout: '', stderr: err?.message || 'Failed to start command', timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode, stdout: truncate(stdout, DO_LIMITS.maxCommandOutputBytes), stderr: truncate(stderr, DO_LIMITS.maxCommandOutputBytes), timedOut });
    };
    const timer = setTimeout(() => { timedOut = true; killTree(proc); }, Math.max(1000, opts.timeoutMs));
    proc.stdout?.on('data', (d) => { if (stdout.length < DO_LIMITS.maxCommandOutputBytes) stdout += String(d); });
    proc.stderr?.on('data', (d) => { if (stderr.length < DO_LIMITS.maxCommandOutputBytes) stderr += String(d); });
    proc.on('error', (err) => { stderr += err.message; finish(127); });
    proc.on('close', (code) => finish(timedOut ? null : code));
    if (opts.input !== undefined) {
      proc.stdin?.write(opts.input);
      proc.stdin?.end();
    }
  });
}

// ---------------------------------------------------------------------------
// Command line parsing (quotes, pipes, &&, ;, >, >>)
// ---------------------------------------------------------------------------

function splitTopLevel(input: string, separators: string[]): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    const two = input.slice(i, i + 2);
    const matched = separators.find((sep) => (sep.length === 2 ? two === sep : ch === sep && two !== '&&' && input[i + 1] !== ch));
    if (matched) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      i += matched.length - 1;
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function tokenize(segment: string): { args: string[]; redirectOut?: string; append?: boolean } {
  const tokens: string[] = [];
  let cur = '';
  let quote: string | null = null;
  let hasToken = false;
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; hasToken = true; continue; }
    if (/\s/.test(ch)) {
      if (hasToken || cur) { tokens.push(cur); cur = ''; hasToken = false; }
      continue;
    }
    cur += ch;
    hasToken = true;
  }
  if (hasToken || cur) tokens.push(cur);
  let redirectOut: string | undefined;
  let append = false;
  const cleaned: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === '>' || t === '>>') {
      redirectOut = tokens[i + 1];
      append = t === '>>';
      i += 1;
      continue;
    }
    cleaned.push(t);
  }
  return { args: cleaned, redirectOut, append };
}

function expandVars(value: string, env: Record<string, string>): string {
  return String(value).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_m, a, b) => env[a || b] ?? '');
}

// ---------------------------------------------------------------------------
// Builtin command implementations (all scoped to the workspace root)
// ---------------------------------------------------------------------------

interface CmdContext {
  workspaceId: string;
  root: string;
  cwd: string;
  meta: WorkspaceMeta;
  allowedCommands: string[];
  timeoutMs: number;
  stdin: string;
  user: string;
}

interface CmdResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd?: string;
  simulated?: boolean;
}

function ok(stdout = ''): CmdResult { return { stdout, stderr: '', exitCode: 0 }; }
function fail(stderr: string, exitCode = 1): CmdResult { return { stdout: '', stderr, exitCode }; }

async function listDirDetailed(dirAbs: string): Promise<Array<{ name: string; dir: boolean; size: number }>> {
  const entries = await fs.readdir(dirAbs, { withFileTypes: true });
  const out: Array<{ name: string; dir: boolean; size: number }> = [];
  for (const e of entries) {
    if (e.isSymbolicLink()) continue;
    let size = 0;
    try { size = e.isFile() ? (await fs.stat(path.join(dirAbs, e.name))).size : 0; } catch { /* ignore */ }
    out.push({ name: e.name, dir: e.isDirectory(), size });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function walkRel(root: string, dirAbs: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await listDirDetailed(dirAbs)) {
    const p = prefix ? `${prefix}/${e.name}` : e.name;
    out.push(p + (e.dir ? '/' : ''));
    if (e.dir && out.length < 2000) out.push(...(await walkRel(root, path.join(dirAbs, e.name), p)));
  }
  return out;
}

function dirCandidates(finalMode: string): Array<'r' | 'w' | 'x'> {
  if (/^[0-7]{3,4}$/.test(finalMode)) {
    const digits = finalMode.slice(-3);
    const map = Number(digits[0]);
    const perms: Array<'r' | 'w' | 'x'> = [];
    if (map & 4) perms.push('r');
    if (map & 2) perms.push('w');
    if (map & 1) perms.push('x');
    return perms;
  }
  return ['r', 'w', 'x'];
}

function applyModeChange(oldMode: string, spec: string): string {
  let mode = /^[0-7]{3}$/.test(oldMode) ? oldMode : '644';
  if (/^[0-7]{3,4}$/.test(spec)) return spec.slice(-3);
  const m = /^([ugoa]*)([+-])([rwx]+)$/.exec(spec);
  if (!m) return mode;
  const who = m[1] || 'a';
  const op = m[2];
  const perm = m[3];
  const bit = (p: string) => (p === 'r' ? 4 : p === 'w' ? 2 : 1);
  let digits = mode.split('').map(Number);
  const targets = who.includes('a') ? [0, 1, 2] : [...(who.includes('u') ? [0] : []), ...(who.includes('g') ? [1] : []), ...(who.includes('o') ? [2] : [])];
  for (const p of perm) {
    for (const t of targets) {
      const b = bit(p);
      if (op === '+') digits[t] |= b;
      else digits[t] &= ~b;
      digits[t] &= 7;
    }
  }
  return digits.join('');
}

// ---------------------------------------------------------------------------
// Simulators: Docker, Docker Compose, Kubernetes, CI/CD
// ---------------------------------------------------------------------------

export function parseDockerfile(content: string): { from: string; expose: number[]; cmd: string; hasMultiStage: boolean } {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const fromMatches = lines.filter((l) => /^FROM\s+/i.test(l)).map((l) => l.replace(/^FROM\s+/i, '').split(/\s+/)[0]);
  const expose: number[] = [];
  for (const l of lines) {
    const m = /^EXPOSE\s+(.+)$/i.exec(l);
    if (m) for (const p of m[1].split(/\s+/)) { const n = Number.parseInt(p, 10); if (Number.isFinite(n)) expose.push(n); }
  }
  const cmdLine = lines.find((l) => /^CMD\s+/i.test(l)) || '';
  return { from: fromMatches[0] || '', expose, cmd: cmdLine, hasMultiStage: fromMatches.length > 1 };
}

export function parseSimpleYaml(text: string): any {
  // Minimal deterministic YAML subset parser adequate for Compose and Kubernetes manifests.
  const root: any = {};
  const stack: Array<{ indent: number; value: any }> = [{ indent: -1, value: root }];
  const lines = String(text || '').split(/\r?\n/);
  let pendingKey: { parent: any; key: string; indent: number } | null = null;
  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = rawLine.match(/^\s*/)![0].length;
    const line = rawLine.trim();
    if (line.startsWith('- ')) {
      const container = stack[stack.length - 1].value;
      const arrKey = pendingKey && pendingKey.indent === indent ? pendingKey.key : null;
      if (arrKey) {
        const parent = pendingKey!.parent;
        if (!Array.isArray(parent[arrKey])) parent[arrKey] = [];
        parent[arrKey].push(line.slice(2).trim());
        pendingKey = null;
      } else if (Array.isArray(container)) {
        container.push(line.slice(2).trim());
      }
      continue;
    }
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const rest = line.slice(idx + 1).trim();
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1].value;
    if (rest === '') {
      let next: any = {};
      // peek next meaningful line to determine list vs object is skipped; lists are corrected above.
      parent[key] = next;
      pendingKey = { parent, key, indent };
      stack.push({ indent, value: next });
      // convert parent[key] to array lazily when '-' encountered by reassigning reference trick below
      Object.defineProperty(next, '__key', { value: key, enumerable: false });
    } else {
      parent[key] = rest.replace(/^["']|["']$/g, '');
    }
  }
  return root;
}

function getYamlSection(text: string, key: string): any {
  const data = parseSimpleYaml(text);
  return data?.[key];
}

export async function executeTerminal(opts: {
  workspaceId: string;
  command: string;
  cwd?: string;
  allowedCommands?: string[];
  timeoutMs?: number;
  user?: string;
}): Promise<{ command: string; cwd: string; exitCode: number; stdout: string; stderr: string; durationMs: number; simulated: boolean }> {
  const start = Date.now();
  const workspaceId = opts.workspaceId;
  const root = workspaceRoot(workspaceId);
  const meta = await getMeta(workspaceId);
  const allowed = (opts.allowedCommands || []).map((c) => c.toLowerCase());
  const timeoutMs = Math.max(1000, Math.min(120000, Number(opts.timeoutMs) || 15000));
  const rawCommand = String(opts.command || '').trim();
  if (!rawCommand) throw createHttpError(400, 'command is required');
  if (rawCommand.length > 4000) throw createHttpError(413, 'Command is too long');
  if (rawCommand.includes('\0')) throw createHttpError(400, 'Invalid command');
  let cwd = String(opts.cwd || '/');
  let totalStdout = '';
  let totalStderr = '';
  let exitCode = 0;
  let simulated = false;
  const baseEnv: Record<string, string> = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: '/root',
    USER: opts.user || 'candidate',
    SHELL: '/bin/bash',
    PWD: cwd,
    ...meta.env,
  };

  const ctxBase = { workspaceId, root, allowedCommands: allowed, timeoutMs, user: opts.user || 'candidate' };

  const runSingle = async (args: string[], stdin: string, ctxCwd: { cwd: string }): Promise<CmdResult> => {
    const expanded = args.map((a) => expandVars(a, baseEnv));
    const cmd = expanded[0];
    if (!cmd) return ok('');
    const rest = expanded.slice(1);
    const ctx: CmdContext = { ...ctxBase, cwd: ctxCwd.cwd, meta, stdin };
    const isExternalAllowed = allowed.includes(cmd.toLowerCase());
    const runExternal = async (overrideFile?: string, overrideArgs?: string[], cwdAbsOverride?: string, workspaceScopedCommand = false): Promise<CmdResult> => {
      await fs.mkdir(path.join(HOME_ROOT, workspaceId), { recursive: true });
      const env = sanitizeEnv(workspaceId, { ...meta.env, ...(ctxCwd.cwd !== '/' ? { PWD: ctxCwd.cwd } : {}) });
      const cwdAbs = cwdAbsOverride || resolveShellPath(workspaceId, ctxCwd.cwd, '.').abs;
      let file = overrideFile || resolveExecutable(cmd);
      let execArgs = overrideArgs || rest;
      if (!overrideFile && (cmd.toLowerCase() === 'npm' || cmd.toLowerCase() === 'npx') && process.platform === 'win32') {
        file = process.execPath;
        execArgs = [resolveExecutable(cmd.toLowerCase()), ...rest];
      }
      void workspaceScopedCommand;
      const r = await spawnCapture({ workspaceId, cwd: cwdAbs, file, args: execArgs, timeoutMs, env, input: stdin });
      return { stdout: r.stdout, stderr: r.stderr, exitCode: r.exitCode === null ? (r.timedOut ? 124 : 1) : r.exitCode };
    };

    switch (cmd) {
      case 'help':
        return ok('AETHER DevOps virtual shell commands: pwd cd ls mkdir touch rm cp mv cat echo grep head tail wc chmod chown env export unset whoami uname df du ps kill which find sort uniq diff stat id hostname uptime tree clear\nExternal (allow-listed): git node npm bash sh\nSimulated locally: docker (and docker compose), kubectl, curl (loopback only)\n');
      case 'pwd':
        return ok(`${ctxCwd.cwd}\n`);
      case 'cd': {
        const target = rest[0] || '/';
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, target);
        try {
          const st = await fs.stat(resolved.abs);
          if (!st.isDirectory()) return fail(`cd: not a directory: ${target}`, 1);
        } catch { return fail(`cd: no such file or directory: ${target}`, 1); }
        ctxCwd.cwd = resolved.pwd;
        baseEnv.PWD = ctxCwd.cwd;
        return ok('');
      }
      case 'ls': {
        let long = false;
        let showAll = false;
        let target = '.';
        for (const a of rest) {
          if (a.startsWith('-')) { if (a.includes('l')) long = true; if (a.includes('a')) showAll = true; }
          else target = a;
        }
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, target);
        if (resolved.rel) {
          try {
            const st = await fs.stat(resolved.abs);
            if (!st.isDirectory()) return ok(`${path.posix.basename(resolved.pwd)}\n`);
          } catch { return fail(`ls: cannot access '${target}': No such file or directory`, 2); }
        }
        const entries = await listDirDetailed(resolved.abs);
        const visible = entries.filter((e) => showAll || !e.name.startsWith('.'));
        if (long) {
          return ok(visible.map((e) => {
            const mode = meta.permissions[`${resolved.rel}${resolved.rel ? '/' : ''}${e.name}`] || (e.dir ? '755' : '644');
            return `${e.dir ? 'd' : '-'}${mode} ${String(e.size).padStart(8)} ${e.name}${e.dir ? '/' : ''}`;
          }).join('\n') + (visible.length ? '\n' : ''));
        }
        return ok(visible.map((e) => `${e.name}${e.dir ? '/' : ''}`).join('  ') + (visible.length ? '\n' : ''));
      }
      case 'tree': {
        const target = rest[0] || '.';
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, target);
        const rels = await walkRel(root, resolved.abs);
        return ok(`${target}\n${rels.map((r) => `  ${r}`).join('\n')}${rels.length ? '\n' : ''}`);
      }
      case 'mkdir': {
        if (rest.length === 0) return fail('mkdir: missing operand', 1);
        for (const t of rest.filter((x) => !x.startsWith('-'))) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          if (!resolved.rel) return fail('mkdir: cannot create directory /', 1);
          await fs.mkdir(resolved.abs, { recursive: true });
        }
        return ok('');
      }
      case 'touch': {
        if (rest.length === 0) return fail('touch: missing file operand', 1);
        for (const t of rest) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          if (!resolved.rel) return fail('touch: invalid path', 1);
          await rejectSymlink(resolved.abs);
          await fs.mkdir(path.dirname(resolved.abs), { recursive: true });
          try { await fs.access(resolved.abs); } catch { await fs.writeFile(resolved.abs, '', 'utf8'); }
        }
        return ok('');
      }
      case 'rm': {
        const recursive = rest.some((a) => a === '-r' || a === '-rf' || a === '-fr' || a === '-R');
        const force = rest.some((a) => a.includes('f'));
        const targets = rest.filter((a) => !a.startsWith('-'));
        if (targets.length === 0) return fail('rm: missing operand', 1);
        for (const t of targets) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          if (!resolved.rel) return fail('rm: cannot remove root directory', 1);
          try {
            const st = await fs.lstat(resolved.abs);
            if (st.isDirectory() && !recursive) return fail(`rm: cannot remove '${t}': Is a directory`, 1);
            await fs.rm(resolved.abs, { recursive, force });
            delete meta.permissions[resolved.rel];
          } catch (err: any) {
            if (!force) return fail(`rm: cannot remove '${t}': ${err?.code === 'ENOENT' ? 'No such file or directory' : err?.message}`, 1);
          }
        }
        return ok('');
      }
      case 'cp':
      case 'mv': {
        const recursive = rest.some((a) => a === '-r' || a === '-R');
        const operands = rest.filter((a) => !a.startsWith('-'));
        if (operands.length < 2) return fail(`${cmd}: missing operand`, 1);
        const src = resolveShellPath(workspaceId, ctxCwd.cwd, operands[0]);
        const dst = resolveShellPath(workspaceId, ctxCwd.cwd, operands[1]);
        if (!src.rel || !dst.rel) return fail(`${cmd}: invalid path`, 1);
        try {
          const st = await fs.lstat(src.abs);
          if (st.isDirectory() && !recursive && cmd === 'cp') return fail(`cp: -r not specified; omitting directory '${operands[0]}'`, 1);
          await rejectSymlink(src.abs); await rejectSymlink(dst.abs);
          await fs.mkdir(path.dirname(dst.abs), { recursive: true });
          if (cmd === 'cp') await fs.cp(src.abs, dst.abs, { recursive: true, force: true });
          else await fs.rename(src.abs, dst.abs);
        } catch (err: any) {
          return fail(`${cmd}: ${err?.message || 'failed'}`, 1);
        }
        return ok('');
      }
      case 'cat': {
        if (rest.length === 0) return ok(stdin);
        let out = '';
        for (const t of rest) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          try { out += await fs.readFile(resolved.abs, 'utf8'); } catch { return fail(`cat: ${t}: No such file or directory`, 1); }
        }
        return ok(out);
      }
      case 'echo':
        return ok(`${rest.join(' ')}\n`);
      case 'grep': {
        const flags = rest.filter((a) => a.startsWith('-'));
        const operands = rest.filter((a) => !a.startsWith('-'));
        if (operands.length === 0) return fail('grep: missing pattern', 2);
        const pattern = operands[0];
        const files = operands.slice(1);
        const ignoreCase = flags.some((f) => f.includes('i'));
        const showLineNo = flags.some((f) => f.includes('n'));
        const invert = flags.some((f) => f.includes('v'));
        const regex = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, (m) => (m === '\\' ? m : m)), ignoreCase ? 'i' : '');
        const sources: Array<{ name: string; text: string }> = files.length === 0
          ? [{ name: '', text: stdin }]
          : await Promise.all(files.map(async (f) => {
              const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, f);
              return { name: f, text: await fs.readFile(resolved.abs, 'utf8') };
            }));
        const matched: string[] = [];
        for (const src of sources) {
          src.text.split(/\r?\n/).forEach((line, idx) => {
            const hit = regex.test(line);
            if (invert ? !hit : hit) matched.push(`${files.length > 1 ? `${src.name}:` : ''}${showLineNo ? `${idx + 1}:` : ''}${line}`);
          });
        }
        return matched.length > 0 ? ok(`${matched.join('\n')}\n`) : { stdout: '', stderr: '', exitCode: 1 };
      }
      case 'head':
      case 'tail': {
        let n = 10;
        const operands: string[] = [];
        for (let i = 0; i < rest.length; i += 1) {
          if (rest[i] === '-n') { n = Number(rest[++i]) || 10; continue; }
          if (/^-\d+$/.test(rest[i])) { n = Number(rest[i].slice(1)); continue; }
          operands.push(rest[i]);
        }
        const text = operands.length > 0
          ? await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, operands[0]).abs, 'utf8').catch(() => null)
          : stdin;
        if (text === null) return fail(`${cmd}: ${operands[0]}: No such file or directory`, 1);
        const lines = text.split(/\r?\n/);
        const slice = cmd === 'head' ? lines.slice(0, n) : lines.slice(-(n + 1));
        return ok(`${slice.join('\n')}\n`);
      }
      case 'wc': {
        const operands = rest.filter((a) => !a.startsWith('-'));
        const text = operands.length > 0
          ? await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, operands[0]).abs, 'utf8').catch(() => null)
          : stdin;
        if (text === null) return fail(`wc: ${operands[0]}: No such file or directory`, 1);
        const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
        return ok(`${lines} ${text.split(/\s+/).filter(Boolean).length} ${text.length}${operands[0] ? ` ${operands[0]}` : ''}\n`);
      }
      case 'sort': {
        const text = rest.length > 0 ? await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, rest[rest.length - 1]).abs, 'utf8').catch(() => null) : stdin;
        if (text === null) return fail('sort: file not found', 1);
        return ok(`${text.split(/\r?\n/).filter((x) => x.length > 0).sort().join('\n')}\n`);
      }
      case 'uniq': {
        const text = rest.length > 0 ? await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, rest[0]).abs, 'utf8').catch(() => null) : stdin;
        if (text === null) return fail('uniq: file not found', 1);
        const seen = new Set<string>();
        const lines = text.split(/\r?\n/).filter((x) => x.length > 0).filter((x) => (seen.has(x) ? false : (seen.add(x), true)));
        return ok(`${lines.join('\n')}\n`);
      }
      case 'chmod': {
        const operands = rest.filter((a) => !a.startsWith('-'));
        if (operands.length < 2) return fail('chmod: missing operand', 1);
        const spec = operands[0];
        for (const t of operands.slice(1)) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          if (!resolved.rel) return fail('chmod: invalid path', 1);
          try { await fs.access(resolved.abs); } catch { return fail(`chmod: cannot access '${t}': No such file or directory`, 1); }
          const oldMode = meta.permissions[resolved.rel] || '644';
          meta.permissions[resolved.rel] = applyModeChange(oldMode, spec);
        }
        return ok('');
      }
      case 'chown': {
        const operands = rest.filter((a) => !a.startsWith('-'));
        if (operands.length < 2) return fail('chown: missing operand', 1);
        for (const t of operands.slice(1)) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, t);
          try { await fs.access(resolved.abs); } catch { return fail(`chown: cannot access '${t}': No such file or directory`, 1); }
          meta.permissions[`${resolved.rel}@owner`] = operands[0];
        }
        return ok('');
      }
      case 'stat': {
        const target = rest.find((a) => !a.startsWith('-'));
        if (!target) return fail('stat: missing operand', 1);
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, target);
        try {
          const st = await fs.stat(resolved.abs);
          const mode = meta.permissions[resolved.rel] || (st.isDirectory() ? '755' : '644');
          const owner = meta.permissions[`${resolved.rel}@owner`] || `${opts.user || 'candidate'}:${opts.user || 'candidate'}`;
          return ok(`File: ${resolved.pwd}\nSize: ${st.size}\nType: ${st.isDirectory() ? 'directory' : 'regular file'}\nAccess: (0${mode}) ${mode === '755' ? '-rwxr-xr-x' : mode === '600' ? '-rw-------' : '-rw-r--r--'}\nOwner: ${owner}\n`);
        } catch { return fail(`stat: cannot stat '${target}': No such file or directory`, 1); }
      }
      case 'find': {
        const start = rest.find((a) => !a.startsWith('-') && a !== '.') || '.';
        const nameFlagIdx = rest.indexOf('-name');
        const namePattern = nameFlagIdx >= 0 ? rest[nameFlagIdx + 1] : null;
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, start);
        const rels = await walkRel(root, resolved.abs);
        const regex = namePattern ? new RegExp('^' + namePattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$') : null;
        const lines = [`${start}`];
        for (const r of rels) {
          const base = r.replace(/\/$/, '').split('/').pop() || '';
          if (regex && !regex.test(base)) continue;
          lines.push(`${start.replace(/\/$/, '')}/${r}`);
        }
        return ok(`${lines.join('\n')}\n`);
      }
      case 'diff': {
        const [a, b] = rest.filter((x) => !x.startsWith('-'));
        if (!a || !b) return fail('diff: missing operand', 1);
        const ta = await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, a).abs, 'utf8').catch(() => null);
        const tb = await fs.readFile(resolveShellPath(workspaceId, ctxCwd.cwd, b).abs, 'utf8').catch(() => null);
        if (ta === null || tb === null) return fail('diff: file not found', 2);
        return ta === tb ? ok('') : { stdout: `--- ${a}\n+++ ${b}\n-${ta.split('\n').join('\n-')}\n+${tb.split('\n').join('\n+')}\n`, stderr: '', exitCode: 1 };
      }
      case 'env':
        return ok(`${Object.entries(baseEnv).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
      case 'export': {
        for (const a of rest) {
          const eq = a.indexOf('=');
          if (eq > 0) {
            const k = a.slice(0, eq);
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) return fail(`export: '${k}': not a valid identifier`, 1);
            const v = a.slice(eq + 1);
            meta.env[k] = v;
            baseEnv[k] = v;
          }
        }
        await saveMeta(workspaceId, meta);
        return ok('');
      }
      case 'unset': {
        for (const k of rest) { delete meta.env[k]; delete baseEnv[k]; }
        await saveMeta(workspaceId, meta);
        return ok('');
      }
      case 'whoami': case 'id':
        return ok(`${opts.user || 'candidate'}\n`);
      case 'hostname':
        return ok('aether-devops-sandbox\n');
      case 'uname':
        return ok(rest.includes('-a') || rest.includes('-r') ? 'Linux aether-devops-sandbox 6.1.0-virtual #1 SMP isolated\n' : 'Linux\n');
      case 'uptime':
        return ok(' 00:00:01 up 1 min, 1 user, load average: 0.00, 0.00, 0.00\n');
      case 'df':
        return ok('Filesystem Size Used Avail Use% Mounted on\nvirtual-disk 50M 1M 49M 2% /workspace\n');
      case 'du': {
        const target = rest.find((a) => !a.startsWith('-')) || '.';
        const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, target);
        let total = 0;
        const count = async (dirAbs: string) => {
          for (const e of await listDirDetailed(dirAbs)) {
            if (e.dir) await count(path.join(dirAbs, e.name));
            else total += e.size;
          }
        };
        await count(resolved.abs);
        return ok(`${Math.max(1, Math.ceil(total / 1024))}\t${target}\n`);
      }
      case 'ps':
        return ok(`[devops-sim] PID COMMAND\n[devops-sim] 1 init\n[devops-sim] 120 node app.js\n[devops-sim] 240 sleep 60\n`);
      case 'kill': {
        const pid = rest.find((a) => !a.startsWith('-'));
        return pid ? ok('') : fail('kill: usage: kill PID', 1);
      }
      case 'which':
        return rest.length > 0 ? ok(`${rest[0]}\n`) : fail('which: missing command', 1);
      case 'clear':
        return ok('\x1b[2J\x1b[H');
      case 'docker': {
        if (!allowed.includes('docker') && allowed.length > 0 && !allowed.includes('simulator')) {
          // Simulators are permitted when the template lists them; default templates include docker.
        }
        return await runDocker(ctx, rest, cwdAbsOf(workspaceId, cwd));
      }
      case 'kubectl': {
        return await runKubectl(ctx, rest);
      }
      case 'curl': {
        return await runCurl(ctx, rest);
      }
      case 'git': {
        if (!isExternalAllowed) return fail('git: command is not allowed in this environment', 126);
        return runExternal();
      }
      case 'node': case 'npm': {
        if (!isExternalAllowed) return fail(`${cmd}: command is not allowed in this environment`, 126);
        return runExternal();
      }
      case 'bash': case 'sh': {
        if (!isExternalAllowed) return fail(`${cmd}: shell execution is not allowed in this environment`, 126);
        const script = rest.find((a) => !a.startsWith('-'));
        if (script) {
          const resolved = resolveShellPath(workspaceId, ctxCwd.cwd, script);
          const exists = await fs.access(resolved.abs).then(() => true).catch(() => false);
          if (!exists) return fail(`${cmd}: ${script}: No such file or directory`, 127);
          return runExternal(resolveExecutable(cmd), [resolved.abs, ...rest.filter((a) => a !== script && a.startsWith('-'))], undefined, true);
        }
        return fail(`${cmd}: interactive shell is not available; run a script file instead`, 1);
      }
      default:
        return fail(`${cmd}: command not found`, 127);
    }
  };

  const cwdAbsOf = (wid: string, shellCwd: string) => resolveShellPath(wid, shellCwd, '.').abs;

  // Split by ; then && and run pipelines.
  const commandSequences = splitTopLevel(rawCommand, [';']);
  for (const seqRaw of commandSequences) {
    const andParts = splitTopLevel(seqRaw, ['&&']);
    let seqFailed = false;
    for (const part of andParts) {
      if (seqFailed) break;
      const stages = splitTopLevel(part, ['|']);
      let stdin = '';
      let stageExit = 0;
      let stageSimulated = false;
      const cwdRef = { cwd };
      for (let si = 0; si < stages.length; si += 1) {
        const parsed = tokenize(stages[si]);
        if (parsed.args.length === 0) continue;
        let result: CmdResult;
        try {
          if (parsed.args[0] === 'export' || parsed.args[0] === 'unset') {
            const handled = await runSingle(parsed.args, stdin, cwdRef);
            result = handled;
          } else {
            result = await runSingle(parsed.args, stdin, cwdRef);
          }
        } catch (err: any) {
          result = fail(err?.message || 'command failed', 1);
        }
        stageExit = result.exitCode;
        stageSimulated = Boolean(result.simulated);
        cwd = cwdRef.cwd;
        const stdoutText = result.stdout || '';
        if (parsed.redirectOut) {
          const resolved = resolveShellPath(workspaceId, cwd, parsed.redirectOut);
          if (!resolved.rel) result.stderr += 'cannot redirect to /';
          else {
            await rejectSymlink(resolved.abs);
            await fs.mkdir(path.dirname(resolved.abs), { recursive: true });
            if (parsed.append) await fs.appendFile(resolved.abs, stdoutText, 'utf8');
            else await fs.writeFile(resolved.abs, stdoutText, 'utf8');
          }
          stdin = '';
        } else {
          stdin = stdoutText;
        }
        if (si === stages.length - 1) {
          if (parsed.redirectOut) totalStdout += '';
          else totalStdout += stdoutText;
          totalStderr += result.stderr || '';
          if (stageExit !== 0) exitCode = stageExit;
          if (stageSimulated) simulated = true;
        }
      }
      if (stageExit !== 0) seqFailed = true;
    }
  }
  await saveMeta(workspaceId, meta);
  return {
    command: rawCommand,
    cwd,
    exitCode,
    stdout: truncate(totalStdout, DO_LIMITS.maxCommandOutputBytes),
    stderr: truncate(totalStderr, DO_LIMITS.maxCommandOutputBytes),
    durationMs: Date.now() - start,
    simulated,
  };
}

async function runDocker(ctx: CmdContext, rawArgs: string[], rootAbs: string): Promise<CmdResult> {
  const meta = ctx.meta.docker;
  const sim = (stdout: string, exitCode = 0): CmdResult => ({ stdout, stderr: '', exitCode, simulated: true });
  const err = (msg: string): CmdResult => ({ stdout: '', stderr: `[devops-sim] ${msg}\n`, exitCode: 1, simulated: true });
  // Support `docker compose ...` / `docker-compose` basic configuration validation.
  if (rawArgs[0] === 'compose') {
    const sub = rawArgs[1] || '';
    if (sub === 'config' || sub === 'validate') {
      const file = rawArgs.find((a, i) => i > 1 && a.endsWith('.yml')) || 'docker-compose.yml';
      const resolved = resolveShellPath(ctx.workspaceId, ctx.cwd, file);
      const text = await fs.readFile(resolved.abs, 'utf8').catch(() => null);
      if (text === null) return err(`no configuration file provided: ${file} not found`);
      const services = extractComposeServices(text);
      if (Object.keys(services).length === 0) return err('compose file has no services');
      return sim(`[devops-sim] compose config OK: services=${Object.keys(services).join(', ')}\n`);
    }
    if (sub === 'up') {
      const file = rawArgs.find((a, i) => i > 1 && a.endsWith('.yml')) || 'docker-compose.yml';
      const resolved = resolveShellPath(ctx.workspaceId, ctx.cwd, file);
      const text = await fs.readFile(resolved.abs, 'utf8').catch(() => null);
      if (text === null) return err(`no configuration file provided: ${file} not found`);
      const services = extractComposeServices(text);
      const names = Object.keys(services);
      if (names.length === 0) return err('compose file has no services');
      return sim(names.map((n) => `[devops-sim] Container ${n}-1 Started`).join('\n') + '\n');
    }
    if (sub === 'ps') {
      return sim('NAME IMAGE STATUS PORTS\n' + (meta.containers.map((c) => `${c.name} ${c.image} Up (simulated) ${c.ports.map((p: any) => `${p.host}->${p.container}`).join(',')}`).join('\n') || '(no running compose services)') + '\n');
    }
    if (sub === 'down') {
      meta.containers = [];
      return sim('[devops-sim] compose down complete\n');
    }
    return sim(`[devops-sim] docker compose ${sub || 'help'}\n`);
  }
  const sub = rawArgs[0] || '';
  if (!sub || sub === '--version' || sub === 'version') return sim('[devops-sim] Docker Engine simulator (isolated; host socket is not exposed)\n');
  if (sub === 'build') {
    let tag = '';
    let dockerfile = 'Dockerfile';
    let contextDir = '.';
    for (let i = 1; i < rawArgs.length; i += 1) {
      if (rawArgs[i] === '-t' || rawArgs[i] === '--tag') { tag = rawArgs[++i] || ''; continue; }
      if (rawArgs[i] === '-f' || rawArgs[i] === '--file') { dockerfile = rawArgs[++i] || 'Dockerfile'; continue; }
      if (!rawArgs[i].startsWith('-') && (!tag || rawArgs[i] !== tag)) contextDir = rawArgs[i];
    }
    const ctxResolved = resolveShellPath(ctx.workspaceId, ctx.cwd, contextDir);
    const dfResolved = resolveShellPath(ctx.workspaceId, ctxResolved.pwd, dockerfile);
    const content = await fs.readFile(dfResolved.abs, 'utf8').catch(() => null);
    if (content === null) return err(`unable to prepare context: Dockerfile not found at ${dfResolved.pwd}`);
    const parsedDf = parseDockerfile(content);
    if (!parsedDf.from) return err('Dockerfile parse error: FROM instruction is required');
    const imageName = tag || `sha256:${randomUUID().slice(0, 12)}`;
    const existingIdx = meta.images.findIndex((i) => i.name === imageName);
    const entry = { name: imageName, dockerfile: dfResolved.pwd, ports: parsedDf.expose };
    if (existingIdx >= 0) meta.images[existingIdx] = entry; else meta.images.push(entry);
    return sim(`[devops-sim] Step 1/3 : FROM ${parsedDf.from}\n[devops-sim] Step 2/3 : COPY . .\n[devops-sim] Step 3/3 : ${parsedDf.cmd || 'CMD (none)'}\n[devops-sim] Successfully built ${imageName}\n[devops-sim] Successfully tagged ${imageName}\n`);
  }
  if (sub === 'images' || (sub === 'image' && (rawArgs[1] === 'ls' || rawArgs[1] === 'list'))) {
    if (meta.images.length === 0) return sim('REPOSITORY TAG IMAGE ID CREATED SIZE\n');
    return sim('REPOSITORY TAG IMAGE ID CREATED SIZE\n' + meta.images.map((i) => `${i.name} latest ${i.name.slice(0, 12)} 1 minute ago 10MB (simulated)`).join('\n') + '\n');
  }
  if (sub === 'run') {
    let name = '';
    let image = '';
    let detached = false;
    const ports: Array<{ host: number; container: number }> = [];
    const envs: Record<string, string> = {};
    for (let i = 1; i < rawArgs.length; i += 1) {
      const a = rawArgs[i];
      if (a === '--name') { name = rawArgs[++i] || ''; continue; }
      if (a === '-d' || a === '--detach') { detached = true; continue; }
      if (a === '-p' || a === '--publish') {
        const spec = rawArgs[++i] || '';
        const [h, c] = spec.split(':').map((n) => Number.parseInt(n, 10));
        if (Number.isFinite(h) && Number.isFinite(c)) ports.push({ host: h, container: c });
        continue;
      }
      if (a === '-e' || a === '--env') {
        const spec = rawArgs[++i] || '';
        const eq = spec.indexOf('=');
        if (eq > 0) envs[spec.slice(0, eq)] = spec.slice(eq + 1);
        continue;
      }
      if (a === '-v' || a === '--volume') { rawArgs[++i]; continue; }
      if (!a.startsWith('-') && !image) image = a;
    }
    if (!image) return err('docker run: image is required');
    const imageEntry = meta.images.find((i) => i.name === image || i.name.split(':')[0] === image.split(':')[0]);
    if (!imageEntry) return err(`Unable to find image '${image}' locally. Build it first with docker build`);
    for (const p of ports) {
      if (imageEntry.ports.length > 0 && !imageEntry.ports.includes(p.container)) {
        return err(`port ${p.container} is not exposed by image ${image}. EXPOSE ${p.container} in the Dockerfile or map an exposed port (${imageEntry.ports.join(', ')})`);
      }
    }
    const containerName = name || `${image.split(':')[0].replace(/[^a-zA-Z0-9_.-]/g, '')}-${randomUUID().slice(0, 6)}`;
    if (meta.containers.some((c) => c.name === containerName)) return err(`Conflict: container name '/${containerName}' is already in use`);
    const container = {
      id: randomUUID().slice(0, 12), name: containerName, image, ports, env: envs, status: 'running', logs: [`[devops-sim] ${image} listening on ${imageEntry.ports.map((p) => `:${p}`).join(' ') || 'default port'}`],
    };
    meta.containers.push(container);
    if (detached) return sim(`${container.id}\n`);
    return sim(`[devops-sim] starting container ${containerName}\n${container.logs.join('\n')}\n[devops-sim] (attached mode not supported for long-running apps; use -d)\n`);
  }
  if (sub === 'ps') {
    return sim('CONTAINER ID NAME IMAGE STATUS PORTS\n' + meta.containers.map((c) => `${c.id} ${c.name} ${c.image} ${c.status} (simulated) ${c.ports.map((p: any) => `${p.host}->${p.container}`).join(', ')}`).join('\n') + (meta.containers.length ? '\n' : ''));
  }
  if (sub === 'stop' || sub === 'rm' || sub === 'kill') {
    const target = rawArgs.slice(1).find((a) => !a.startsWith('-'));
    if (!target) return err(`docker ${sub}: container name is required`);
    const idx = meta.containers.findIndex((c) => c.name === target || c.id === target);
    if (idx < 0) return err(`No such container: ${target}`);
    if (sub === 'stop') { meta.containers[idx].status = 'exited'; return sim(`${target}\n`); }
    meta.containers.splice(idx, 1);
    return sim(`${target}\n`);
  }
  if (sub === 'logs') {
    const target = rawArgs.slice(1).find((a) => !a.startsWith('-'));
    const c = meta.containers.find((x) => x.name === target || x.id === target);
    if (!c) return err(`No such container: ${target || ''}`);
    return sim(`${(c.logs || []).join('\n')}\n`);
  }
  if (sub === 'inspect') {
    const target = rawArgs.slice(1).find((a) => !a.startsWith('-'));
    const c = meta.containers.find((x) => x.name === target || x.id === target);
    if (!c) return err(`Error: No such object: ${target || ''}`);
    return sim(JSON.stringify([c], null, 2) + '\n');
  }
  if (sub === 'rmi') {
    const target = rawArgs.slice(1).find((a) => !a.startsWith('-'));
    const idx = meta.images.findIndex((i) => i.name === target);
    if (idx < 0) return err(`No such image: ${target || ''}`);
    meta.images.splice(idx, 1);
    return sim(`Untagged: ${target}\n`);
  }
  if (sub === 'network') {
    const action = rawArgs[1] || '';
    if (action === 'create') {
      const name = rawArgs[2];
      if (!name) return err('network name required');
      if (!meta.networks.includes(name)) meta.networks.push(name);
      return sim(randomUUID().slice(0, 12) + '\n');
    }
    return sim(meta.networks.join('\n') + '\n');
  }
  return sim(`[devops-sim] docker ${rawArgs.join(' ')} (simulated)\n`);
}

export function extractComposeServices(text: string): Record<string, any> {
  // Deterministic indentation-based scan of the `services:` block. It extracts
  // direct service keys, nested maps (environment, healthcheck), and list
  // blocks (ports, depends_on, volumes).
  const result: Record<string, any> = {};
  const rawLines = String(text || '').split(/\r?\n/);
  const parsed = rawLines.map((raw, idx) => ({ idx, indent: (raw.match(/^\s*/) || [''])[0].length, text: raw.trim(), raw }))
    .filter((l) => l.text && !l.text.startsWith('#'));
  const nextMeaningful = (i: number) => {
    const curIndent = parsed[i].indent;
    for (let j = i + 1; j < parsed.length; j += 1) {
      if (parsed[j].indent <= curIndent) return null;
      return parsed[j];
    }
    return null;
  };
  let inServices = false;
  let serviceIndent = -1;
  let current: string | null = null;
  let blockKey = '';
  let blockIndent = -1;
  for (let i = 0; i < parsed.length; i += 1) {
    const { indent, text: line } = parsed[i];
    if (indent === 0) {
      inServices = line === 'services:';
      current = null; blockKey = ''; blockIndent = -1;
      continue;
    }
    if (!inServices) continue;
    if (serviceIndent < 0) serviceIndent = indent;
    if (indent === serviceIndent && line.endsWith(':')) {
      current = line.slice(0, -1).trim();
      result[current] = {};
      blockKey = ''; blockIndent = -1;
      continue;
    }
    if (!current) continue;
    const svc = result[current];
    // Nested content inside a key block (environment, healthcheck, depends_on map, etc.)
    if (blockKey && indent > blockIndent) {
      const block = svc[blockKey];
      if (Array.isArray(block)) {
        if (line.startsWith('- ')) block.push(line.slice(2).trim());
        continue;
      }
      if (block && typeof block === 'object') {
        if (line.startsWith('- ')) {
          const item = line.slice(2).trim();
          if (item.includes('=')) {
            const eq = item.indexOf('=');
            block[item.slice(0, eq).trim()] = item.slice(eq + 1).trim();
          } else {
            block[item] = true;
          }
          continue;
        }
        const idx = line.indexOf(':');
        if (idx > 0) {
          const k = line.slice(0, idx).trim();
          const v = line.slice(idx + 1).trim();
          block[k] = v || true;
        }
        continue;
      }
    }
    // List item for the most recent array-valued key of the service.
    if (line.startsWith('- ') && indent > serviceIndent) {
      const keys = Object.keys(svc);
      for (let k = keys.length - 1; k >= 0; k -= 1) {
        if (Array.isArray(svc[keys[k]])) { svc[keys[k]].push(line.slice(2).trim()); break; }
      }
      continue;
    }
    if (indent > serviceIndent) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      if (value) {
        svc[key] = value;
        blockKey = ''; blockIndent = -1;
      } else {
        const next = nextMeaningful(i);
        svc[key] = next && next.text.startsWith('- ') ? [] : {};
        blockKey = key;
        blockIndent = indent;
      }
    }
  }
  return result;
}

async function runKubectl(ctx: CmdContext, rawArgs: string[]): Promise<CmdResult> {
  const sim = (stdout: string, exitCode = 0): CmdResult => ({ stdout, stderr: '', exitCode, simulated: true });
  const err = (msg: string): CmdResult => ({ stdout: '', stderr: `[devops-sim] ${msg}\n`, exitCode: 1, simulated: true });
  const resources = ctx.meta.k8s.resources;
  const sub = rawArgs[0] || '';
  if (!sub || sub === 'help' || sub === 'version' || sub === '--help') return sim('[devops-sim] kubectl simulator (local deterministic, no cluster required)\n');
  if (sub === 'config') return sim('aether-devops-local\n');
  if (sub === 'expose') {
    const name = rawArgs[rawArgs.indexOf('deployment') + 1];
    const portArg = rawArgs.find((a) => a.startsWith('--port='));
    const typeArg = rawArgs.find((a) => a.startsWith('--type='));
    if (!name || !portArg) return err('usage: kubectl expose deployment NAME --port=PORT');
    upsertResource(resources, { kind: 'Service', name, namespace: 'default', port: Number(portArg.split('=')[1]), raw: rawArgs.join(' '), type: typeArg?.split('=')[1] || 'ClusterIP' } as any);
    return sim(`service/${name} exposed
`);
  }
  if (sub === 'apply' || sub === 'create') {
    const fileIdx = rawArgs.indexOf('-f');
    const file = fileIdx >= 0 ? rawArgs[fileIdx + 1] : '';
    if (!file) {
      // Support `kubectl create deployment name --image=...` and `kubectl expose deployment name --port= --type=`
      if (sub === 'create' && rawArgs[1] === 'deployment') {
        const name = rawArgs[2];
        const imageArg = rawArgs.find((a) => a.startsWith('--image='));
        const replicasArg = rawArgs.find((a) => a.startsWith('--replicas='));
        if (!name || !imageArg) return err('usage: kubectl create deployment NAME --image=IMAGE [--replicas=N]');
        upsertResource(resources, { kind: 'Deployment', name, namespace: 'default', replicas: Number(replicasArg?.split('=')[1]) || 1, image: imageArg.split('=')[1], raw: rawArgs.join(' ') });
        return sim(`deployment.apps/${name} created\n`);
      }
      return err('error: must specify a manifest with -f or a supported create subcommand');
    }
    const resolved = resolveShellPath(ctx.workspaceId, ctx.cwd, file);
    const text = await fs.readFile(resolved.abs, 'utf8').catch(() => null);
    if (text === null) return err(`the path "${file}" does not exist`);
    let count = 0;
    for (const doc of String(text).split(/^---\s*$/m)) {
      if (!doc.trim()) continue;
      const kindMatch = /^kind:\s*([A-Za-z]+)\s*$/m.exec(doc);
      const nameMatch = /^\s+name:\s*([A-Za-z0-9._-]+)\s*$/m.exec(doc) || /^name:\s*([A-Za-z0-9._-]+)\s*$/m.exec(doc);
      const apiMatch = /^apiVersion:\s*([A-Za-z0-9./-]+)\s*$/m.exec(doc);
      if (!kindMatch || !nameMatch) return err(`error: unable to recognize manifest in ${file}: kind and metadata.name are required`);
      if (!apiMatch) return err(`error: apiVersion is required in ${file}`);
      const namespace = /^metadata:[\s\S]*?^\s+namespace:\s*([A-Za-z0-9-]+)/m.exec(doc)?.[1] || 'default';
      const replicasMatch = /^\s+replicas:\s*(\d+)/m.exec(doc);
      const imageMatch = /^\s+image:\s*([^\s]+)/m.exec(doc);
      const portMatch = /^\s+port:\s*(\d+)/m.exec(doc) || /containerPort:\s*(\d+)/.exec(doc);
      upsertResource(resources, {
        kind: kindMatch[1], name: nameMatch[1], namespace,
        replicas: replicasMatch ? Number(replicasMatch[1]) : undefined,
        image: imageMatch ? imageMatch[1] : undefined,
        port: portMatch ? Number(portMatch[1]) : undefined,
        raw: doc,
      });
      count += 1;
    }
    return sim(`[devops-sim] applied ${count || 'manifest'} resource(s)\n`);
  }
  if (sub === 'get') {
    const kindRaw = rawArgs[1] || '';
    const kind = normalizeKind(kindRaw);
    const name = rawArgs[2] && !rawArgs[2].startsWith('-') ? rawArgs[2] : '';
    const nsIdx = rawArgs.indexOf('-n');
    const namespace = nsIdx >= 0 ? rawArgs[nsIdx + 1] : '';
    const matched = resources.filter((r) => (kind === 'all' || normalizeKind(r.kind) === kind || r.kind === kindRaw) && (!name || r.name === name) && (!namespace || r.namespace === namespace));
    if (kindRaw && matched.length === 0 && name) return err(`Error from server (NotFound): ${kindRaw} "${name}" not found`);
    const header = 'NAME READY STATUS RESTARTS AGE';
    const rows = matched.map((r) => `${r.name} ${r.kind === 'Deployment' ? `${r.replicas ?? 1}/${r.replicas ?? 1}` : '1/1'} Running 0 1m (simulated)`);
    return sim([header, ...rows].join('\n') + '\n');
  }
  if (sub === 'describe') {
    const kindRaw = normalizeKind(rawArgs[1] || '');
    const name = rawArgs[2];
    const r = resources.find((x) => normalizeKind(x.kind) === kindRaw && x.name === name);
    if (!r) return err(`Error from server (NotFound): ${name || ''} not found`);
    return sim(`Name: ${r.name}\nKind: ${r.kind}\nNamespace: ${r.namespace}\nReplicas: ${r.replicas ?? ''}\nImage: ${r.image ?? ''}\nPort: ${r.port ?? ''}\n[devops-sim] status: Running\n`);
  }
  if (sub === 'scale') {
    const parts = rawArgs.slice(1);
    const replicasIdx = parts.indexOf('--replicas');
    const replicas = replicasIdx >= 0 ? Number(parts[replicasIdx + 1] || parts.find((p) => p.startsWith('--replicas='))?.split('=')[1]) : NaN;
    const resourceIdx = parts.indexOf('deployment');
    const name = resourceIdx >= 0 ? parts[resourceIdx + 1] : parts.find((p) => !p.startsWith('-'));
    const r = resources.find((x) => x.kind === 'Deployment' && x.name === name);
    if (!r) return err(`deployment.apps "${name || ''}" not found`);
    if (!Number.isFinite(replicas) || replicas < 0) return err('invalid --replicas value');
    r.replicas = replicas;
    return sim(`deployment.apps/${r.name} scaled to ${replicas}\n`);
  }
  if (sub === 'delete') {
    const kindRaw = normalizeKind(rawArgs[1] || '');
    const name = rawArgs[2];
    const before = resources.length;
    ctx.meta.k8s.resources = resources.filter((r) => !(normalizeKind(r.kind) === kindRaw && r.name === name));
    return sim(before === ctx.meta.k8s.resources.length ? `Error: resource ${name || ''} not found\n` : `resource "${name}" deleted\n`, before === ctx.meta.k8s.resources.length ? 1 : 0);
  }
  if (sub === 'run') {
    const name = rawArgs[1];
    const image = rawArgs.find((a) => a.startsWith('--image='))?.split('=')[1];
    if (!name || !image) return err('usage: kubectl run NAME --image=IMAGE');
    upsertResource(resources, { kind: 'Pod', name, namespace: 'default', image, raw: rawArgs.join(' ') });
    return sim(`pod/${name} created\n`);
  }
  return sim(`[devops-sim] kubectl ${rawArgs.join(' ')} (simulated)\n`);
}

function normalizeKind(kind: string): string {
  const k = String(kind || '').toLowerCase();
  if (['pod', 'pods', 'po'].includes(k)) return 'Pod';
  if (['deployment', 'deployments', 'deploy'].includes(k)) return 'Deployment';
  if (['service', 'services', 'svc'].includes(k)) return 'Service';
  if (['configmap', 'configmaps', 'cm'].includes(k)) return 'ConfigMap';
  if (['secret', 'secrets'].includes(k)) return 'Secret';
  if (['namespace', 'namespaces', 'ns'].includes(k)) return 'Namespace';
  return kind;
}

function upsertResource(resources: any[], res: any): void {
  const idx = resources.findIndex((r) => r.kind === res.kind && r.name === res.name && r.namespace === (res.namespace || 'default'));
  if (idx >= 0) resources[idx] = { ...resources[idx], ...res };
  else resources.push({ ...res, namespace: res.namespace || 'default' });
}

function runCurl(ctx: CmdContext, rawArgs: string[]): Promise<CmdResult> {
  return new Promise((resolve) => {
    const sim = (stdout: string, exitCode = 0): CmdResult => ({ stdout: `[devops-sim] ${stdout}`, stderr: '', exitCode, simulated: true });
    const failSim = (msg: string): CmdResult => ({ stdout: '', stderr: `[devops-sim] ${msg}\n`, exitCode: 7, simulated: true });
    const urlArg = rawArgs.find((a) => /^https?:\/\//i.test(a));
    if (!urlArg) { resolve(failSim('curl: no URL specified')); return; }
    let url: URL;
    try { url = new URL(urlArg); } catch { resolve(failSim('curl: malformed URL')); return; }
    const host = url.hostname.toLowerCase();
    if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
      resolve(failSim(`curl: network access to ${url.hostname} is blocked by the assessment network policy (local loopback only)`));
      return;
    }
    const req = http.get({ host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname, port: Number(url.port) || 80, path: `${url.pathname}${url.search}`, timeout: 2500 }, (res) => {
      let body = '';
      res.on('data', (d) => { if (body.length < 20000) body += String(d); });
      res.on('end', () => {
        res.on('error', () => resolve(failSim('curl: transfer failed')));
        resolve({
          stdout: rawArgs.includes('-I') || rawArgs.includes('--head') ? `HTTP/1.1 ${res.statusCode}\n` : body,
          stderr: '',
          exitCode: 0,
          simulated: true,
        });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(failSim('curl: connection timed out')); });
    req.on('error', (err: any) => resolve(failSim(`curl: (7) Failed to connect to ${url.hostname} port ${url.port || 80}: ${err?.code || err?.message || 'refused'}`)));
  });
}

/** Initialize a real git repository inside the isolated workspace (used by the git practice template). */
export async function initializeGit(workspaceId: string): Promise<void> {
  const root = workspaceRoot(workspaceId);
  await fs.mkdir(path.join(HOME_ROOT, workspaceId), { recursive: true });
  const env = sanitizeEnv(workspaceId, { GIT_AUTHOR_NAME: 'Candidate', GIT_AUTHOR_EMAIL: 'candidate@aether.local', GIT_COMMITTER_NAME: 'Candidate', GIT_COMMITTER_EMAIL: 'candidate@aether.local' });
  const git = resolveExecutable('git');
  const run = async (args: string[]) => spawnCapture({ workspaceId, cwd: root, file: git, args, timeoutMs: 15000, env });
  await run(['init', '-b', 'main']);
  await run(['config', 'user.name', 'Candidate']);
  await run(['config', 'user.email', 'candidate@aether.local']);
  await run(['add', '-A']);
  await run(['commit', '-m', 'Initial commit']);
}
