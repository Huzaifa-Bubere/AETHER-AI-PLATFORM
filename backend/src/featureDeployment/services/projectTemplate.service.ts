import JSZip from 'jszip';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { FeatureDeploymentProjectTemplate } from '../models/FeatureDeploymentProjectTemplate';
import { FD_LIMITS } from '../constants';
import { createHttpError, safeRelativePath } from './utils';

function validateFiles(files: any[]): Array<{ path: string; content: string; isEntry?: boolean }> {
  if (!Array.isArray(files) || files.length === 0) throw createHttpError(400, 'At least one project file is required');
  if (files.length > FD_LIMITS.maxFilesPerTemplate) throw createHttpError(400, 'Too many template files');
  const out: Array<{ path: string; content: string; isEntry?: boolean }> = [];
  const seen = new Set<string>();
  let total = 0;
  for (const f of files) {
    let rel: string;
    try {
      rel = safeRelativePath(f?.path);
    } catch (err: any) {
      throw createHttpError(400, err?.message || 'Invalid file path');
    }
    if (seen.has(rel)) throw createHttpError(400, `Duplicate file path: ${rel}`);
    seen.add(rel);
    const content = String(f?.content ?? '');
    if (Buffer.byteLength(content, 'utf8') > FD_LIMITS.maxFileBytes) throw createHttpError(413, `File ${rel} is too large`);
    total += Buffer.byteLength(content, 'utf8');
    if (total > FD_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Template exceeds size limit');
    out.push({ path: rel, content, isEntry: Boolean(f?.isEntry) });
  }
  return out;
}

function parseList(value: any, fallback: string[] = []): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // treat as comma separated
    }
    return value.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return fallback;
}

/** Extract and validate a ZIP project archive. Never writes the archive to disk. */
export async function extractArchiveFiles(buffer: Buffer): Promise<Array<{ path: string; content: string }>> {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) throw createHttpError(400, 'Project archive is required');
  if (buffer.length > FD_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Archive exceeds size limit');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true, createFolders: false });
  } catch {
    throw createHttpError(400, 'Invalid ZIP archive');
  }
  const entries = Object.values(zip.files);
  if (entries.length > FD_LIMITS.maxFilesPerTemplate * 2) throw createHttpError(413, 'Archive contains too many entries');
  const files: Array<{ path: string; content: string }> = [];
  let totalBytes = 0;
  for (const entry of entries as any[]) {
    if (entry.dir) continue;
    const originalName = String(entry.unsafeOriginalName || entry.name || '').replace(/\\/g, '/');
    if (originalName.split('/').includes('..')) throw createHttpError(400, `Archive contains an unsafe path: ${originalName}`);
    const name = String(entry.name || '').replace(/\\/g, '/');
    if (name.startsWith('__MACOSX/') || name.endsWith('/.DS_Store') || name === '.DS_Store') continue;
    if (name.includes('\0') || originalName.includes('\0')) throw createHttpError(400, 'Invalid archive entry');
    // Reject symlinks and other special UNIX entries.
    const unixMode = Number(entry.unixPermissions || 0);
    if (unixMode && ((unixMode & 0o170000) === 0o120000)) {
      throw createHttpError(400, 'Symbolic links are not allowed in archives');
    }
    let rel: string;
    try {
      rel = safeRelativePath(name);
    } catch {
      throw createHttpError(400, `Archive contains an unsafe path: ${name}`);
    }
    if (rel === 'node_modules' || rel.startsWith('node_modules/') || rel === '.git' || rel.startsWith('.git/')) {
      throw createHttpError(400, 'Archive must not include node_modules or .git');
    }
    const contentBuffer = await entry.async('nodebuffer');
    const bytes = contentBuffer.length;
    if (bytes > FD_LIMITS.maxFileBytes) throw createHttpError(413, `Archive file ${rel} is too large`);
    totalBytes += bytes;
    if (totalBytes > FD_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Extracted archive exceeds size limit');
    // Reject binary files. Project templates are text source files.
    if (contentBuffer.includes(0)) throw createHttpError(400, `Binary file not allowed: ${rel}`);
    files.push({ path: rel, content: contentBuffer.toString('utf8') });
  }
  if (files.length === 0) throw createHttpError(400, 'Archive contains no project files');
  // Strip a single common top-level folder (for example, a GitHub ZIP export).
  const firstSegments = new Set(files.map((f) => f.path.split('/')[0]));
  if (firstSegments.size === 1) {
    const prefix = `${Array.from(firstSegments)[0]}/`;
    if (files.every((f) => f.path.startsWith(prefix))) {
      for (const f of files) f.path = f.path.slice(prefix.length);
    }
  }
  return validateFiles(files);
}

export async function createTemplateAdmin(payload: any, userId: string): Promise<any> {
  const files = validateFiles(payload?.files);
  const name = String(payload?.name || '').trim();
  if (!name) throw createHttpError(400, 'name is required');
  const doc = await FeatureDeploymentProjectTemplate.create({
    name,
    description: String(payload?.description || ''),
    technologyStack: parseList(payload?.technologyStack),
    files,
    runtime: String(payload?.runtime || 'node'),
    buildCommand: String(payload?.buildCommand || 'npm run build'),
    testCommand: String(payload?.testCommand || 'npm test'),
    previewCommand: String(payload?.previewCommand || 'npm run dev'),
    startCommand: String(payload?.startCommand || 'npm run dev'),
    allowedCommands: parseList(payload?.allowedCommands, ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd']),
    dependencyConfig: payload?.dependencyConfig || {},
    baselineTestResults: payload?.baselineTestResults || null,
    version: Number(payload?.version) > 0 ? Number(payload.version) : 1,
    status: payload?.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    createdBy: userId,
  });
  return doc.toObject();
}

export async function createTemplateFromArchiveAdmin(payload: any, buffer: Buffer, userId: string): Promise<any> {
  const files = await extractArchiveFiles(buffer);
  const metadata = typeof payload?.metadata === 'string' ? safeJson(payload.metadata) : (payload || {});
  return createTemplateAdmin({ ...metadata, files }, userId);
}

function safeJson(value: string): any {
  try { return JSON.parse(value); } catch { return {}; }
}

function gitExecutable(): string {
  if (process.platform === 'win32') {
    for (const candidate of ['C:/Program Files/Git/cmd/git.exe', 'C:/Program Files/Git/bin/git.exe']) {
      try { return require('fs').existsSync(candidate) ? candidate : 'git'; } catch { return 'git'; }
    }
  }
  return 'git';
}

export function runGit(args: string[], cwd: string, timeoutMs = 90000): Promise<{ exitCode: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = {};
    for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'PATHEXT']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    env.GIT_TERMINAL_PROMPT = '0';
    env.HOME = cwd;
    const proc = spawn(gitExecutable(), args, { cwd, shell: false, windowsHide: true, env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { try { proc.kill(); } catch { /* ignore */ } }, timeoutMs);
    proc.stdout?.on('data', (d) => { stdout = (stdout + String(d)).slice(0, 200000); });
    proc.stderr?.on('data', (d) => { stderr = (stderr + String(d)).slice(0, 200000); });
    proc.on('error', (err) => { clearTimeout(timer); resolve({ exitCode: null, stdout, stderr: err.message }); });
    proc.on('close', (code) => { clearTimeout(timer); resolve({ exitCode: code, stdout, stderr }); });
  });
}

/** Import a public HTTPS Git repository. Only allow-listed hosts are accepted. */
export async function importTemplateFromGitAdmin(payload: any, userId: string): Promise<any> {
  const repoUrl = String(payload?.repoUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(repoUrl);
  } catch {
    throw createHttpError(400, 'Invalid repository URL');
  }
  if (parsed.protocol !== 'https:') throw createHttpError(400, 'Only HTTPS repository URLs are allowed');
  if (parsed.username || parsed.password) throw createHttpError(400, 'Repository URL must not include credentials');
  const allowedHosts = (process.env.FD_GIT_ALLOWED_HOSTS || 'github.com')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
    throw createHttpError(400, `Git host is not approved: ${parsed.hostname}`);
  }
  const ref = String(payload?.ref || '').trim();
  if (ref && (!/^[a-zA-Z0-9._\/-]+$/.test(ref) || ref.startsWith('-'))) throw createHttpError(400, 'Invalid Git reference');
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-fd-git-'));
  try {
    const args = ['clone', '--depth', '1', '--single-branch', '--no-tags'];
    if (ref) args.push('--branch', ref);
    args.push(repoUrl, tempDir);
    const clone = await runGit(args, os.tmpdir());
    if (clone.exitCode !== 0) throw createHttpError(400, `Git clone failed: ${(clone.stderr || clone.stdout || '').slice(-500)}`);
    const files: Array<{ path: string; content: string }> = [];
    let total = 0;
    async function walk(dir: string, prefix: string) {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        const stat = await fs.lstat(full);
        if (stat.isSymbolicLink()) continue;
        if (stat.isDirectory()) await walk(full, rel);
        else if (stat.isFile()) {
          if (files.length >= FD_LIMITS.maxFilesPerTemplate) throw createHttpError(413, 'Repository has too many files');
          if (stat.size > FD_LIMITS.maxFileBytes) throw createHttpError(413, `Repository file ${rel} is too large`);
          total += stat.size;
          if (total > FD_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Repository exceeds size limit');
          const buf = await fs.readFile(full);
          if (buf.includes(0)) continue;
          files.push({ path: rel, content: buf.toString('utf8') });
        }
      }
    }
    await walk(tempDir, '');
    if (files.length === 0) throw createHttpError(400, 'Repository has no eligible source files');
    return createTemplateAdmin({ ...payload, repoUrl, ref, files }, userId);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function listTemplatesAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.search) q.name = { $regex: String(params.search), $options: 'i' };
  return FeatureDeploymentProjectTemplate.find(q).sort({ updatedAt: -1 }).lean();
}

export async function getTemplateAdmin(id: string): Promise<any> {
  const doc = await FeatureDeploymentProjectTemplate.findById(id).lean();
  if (!doc) throw createHttpError(404, 'Template not found');
  return doc;
}

export async function updateTemplateAdmin(id: string, payload: any, userId: string): Promise<any> {
  const existing = await FeatureDeploymentProjectTemplate.findById(id);
  if (!existing) throw createHttpError(404, 'Template not found');
  if (payload?.files) existing.files = validateFiles(payload.files) as any;
  if (payload?.name !== undefined) {
    const name = String(payload.name).trim();
    if (!name) throw createHttpError(400, 'name cannot be empty');
    existing.name = name;
  }
  if (payload?.description !== undefined) existing.description = String(payload.description);
  if (payload?.technologyStack !== undefined) existing.technologyStack = parseList(payload.technologyStack, existing.technologyStack);
  if (payload?.runtime !== undefined) existing.runtime = String(payload.runtime);
  if (payload?.buildCommand !== undefined) existing.buildCommand = String(payload.buildCommand);
  if (payload?.testCommand !== undefined) existing.testCommand = String(payload.testCommand);
  if (payload?.previewCommand !== undefined) existing.previewCommand = String(payload.previewCommand);
  if (payload?.startCommand !== undefined) existing.startCommand = String(payload.startCommand);
  if (payload?.allowedCommands !== undefined) existing.allowedCommands = parseList(payload.allowedCommands, existing.allowedCommands);
  if (payload?.dependencyConfig !== undefined) existing.dependencyConfig = payload.dependencyConfig;
  if (payload?.baselineTestResults !== undefined) existing.baselineTestResults = payload.baselineTestResults;
  if (payload?.version !== undefined) existing.version = Number(payload.version) || existing.version;
  if (payload?.status !== undefined) {
    if (payload.status === 'PUBLISHED' && !existing.baselineTestResults?.valid) {
      throw createHttpError(400, 'Run template validation before publishing');
    }
    existing.status = payload.status;
  }
  existing.createdBy = existing.createdBy || userId;
  await existing.save();
  return existing.toObject();
}

export async function deleteTemplateAdmin(id: string): Promise<any> {
  const res = await FeatureDeploymentProjectTemplate.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Template not found');
  return { deleted: true };
}

export async function validateTemplateAdmin(id: string): Promise<any> {
  const template = await getTemplateAdmin(id);
  const { createWorkspace, runWorkspaceShellString, destroyWorkspace, newWorkspaceId } = await import('./workspace.service');
  const workspaceId = newWorkspaceId();
  await createWorkspace(workspaceId, template.files.map((f: any) => ({ path: f.path, content: f.content })));
  const allowed = template.allowedCommands || [];
  try {
    const build = await runWorkspaceShellString(workspaceId, template.buildCommand, allowed, 180000);
    const test = await runWorkspaceShellString(workspaceId, template.testCommand, allowed, 180000);
    const ok = build.exitCode === 0 && test.exitCode === 0;
    const baselineTestResults = {
      valid: ok,
      checkedAt: new Date().toISOString(),
      buildExitCode: build.exitCode,
      testExitCode: test.exitCode,
      buildDurationMs: build.durationMs,
      testDurationMs: test.durationMs,
      testsPassed: test.exitCode === 0,
    };
    await FeatureDeploymentProjectTemplate.updateOne({ _id: id }, { $set: { baselineTestResults } });
    return { templateId: id, valid: ok, build, test, baselineTestResults };
  } finally {
    await destroyWorkspace(workspaceId);
  }
}

export async function publishTemplateAdmin(id: string, override = false): Promise<any> {
  const template = await getTemplateAdmin(id);
  let baseline = template.baselineTestResults;
  if (!baseline?.valid) {
    const validation = await validateTemplateAdmin(id);
    baseline = validation.baselineTestResults;
    if (!validation.valid && !override) {
      throw createHttpError(400, 'Baseline build or tests failed. Fix the template or use an explicit override.');
    }
  }
  const update: any = { status: 'PUBLISHED' };
  if (override) update['baselineTestResults.override'] = { at: new Date().toISOString(), explicit: true };
  await FeatureDeploymentProjectTemplate.updateOne({ _id: id }, { $set: update });
  return getTemplateAdmin(id);
}
