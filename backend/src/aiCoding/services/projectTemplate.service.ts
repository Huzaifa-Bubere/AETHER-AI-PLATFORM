import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { AICodingProjectTemplate } from '../models/AICodingProjectTemplate';
import { AC_LIMITS } from '../constants';
import { createHttpError, safeList, safeRelativePath, safeJson } from './utils';
import { extractArchiveFiles, runGit } from '../../featureDeployment/services/projectTemplate.service';
import * as workspace from '../../featureDeployment/services/workspace.service';

function validateFiles(files: any[]): Array<{ path: string; content: string; isEntry?: boolean }> {
  if (!Array.isArray(files) || files.length === 0) throw createHttpError(400, 'At least one project file is required');
  if (files.length > AC_LIMITS.maxFilesPerTemplate) throw createHttpError(400, 'Too many template files');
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
    if (Buffer.byteLength(content, 'utf8') > AC_LIMITS.maxFileBytes) throw createHttpError(413, `File ${rel} is too large`);
    total += Buffer.byteLength(content, 'utf8');
    if (total > AC_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Template exceeds size limit');
    out.push({ path: rel, content, isEntry: Boolean(f?.isEntry) });
  }
  return out;
}

function templateDocFields(payload: any): any {
  return {
    description: String(payload?.description ?? ''),
    technologyStack: safeList(payload?.technologyStack),
    runtime: String(payload?.runtime || 'node'),
    buildCommand: String(payload?.buildCommand || 'npm run build'),
    testCommand: String(payload?.testCommand || 'npm test'),
    previewCommand: String(payload?.previewCommand || 'npm run dev'),
    startCommand: String(payload?.startCommand || 'npm run dev'),
    startupCommands: safeList(payload?.startupCommands, safeList(payload?.startupCommandsJson)),
    buildCommands: safeList(payload?.buildCommands, safeList(payload?.buildCommandsJson)),
    testCommands: safeList(payload?.testCommands, safeList(payload?.testCommandsJson)),
    allowedCommands: safeList(payload?.allowedCommands, ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd']),
    dependencyConfiguration: safeJson(payload?.dependencyConfiguration ?? payload?.dependencyConfig, {}),
    environmentConfiguration: safeJson(payload?.environmentConfiguration ?? payload?.environmentConfig, {}),
    databaseRequirements: safeJson(payload?.databaseRequirements, {}),
    archiveRef: String(payload?.archiveRef || ''),
  };
}

export async function createTemplateAdmin(payload: any, userId: string): Promise<any> {
  const files = validateFiles(payload?.files);
  const name = String(payload?.name || '').trim();
  if (!name) throw createHttpError(400, 'name is required');
  const doc = await AICodingProjectTemplate.create({
    name,
    ...templateDocFields(payload),
    files,
    baselineTestResults: payload?.baselineTestResults || null,
    sourceOrigin: String(payload?.sourceOrigin || 'manual'),
    status: payload?.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    version: Number(payload?.version) > 0 ? Number(payload.version) : 1,
    createdBy: userId,
  });
  return doc.toObject();
}

export async function createTemplateFromArchiveAdmin(payload: any, buffer: Buffer, userId: string): Promise<any> {
  const files = await extractArchiveFiles(buffer);
  const metadata = typeof payload?.metadata === 'string' ? safeJson(payload.metadata, {}) : (payload || {});
  const name = String(metadata?.name || payload?.name || '').trim();
  if (!name) throw createHttpError(400, 'name is required');
  return createTemplateAdmin({ ...metadata, name, files, sourceOrigin: 'zip-upload' }, userId);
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
  const allowedHosts = (process.env.AG_GIT_ALLOWED_HOSTS || process.env.FD_GIT_ALLOWED_HOSTS || 'github.com')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
    throw createHttpError(400, `Git host is not approved: ${parsed.hostname}`);
  }
  const ref = String(payload?.ref || '').trim();
  if (ref && (!/^[a-zA-Z0-9._/-]+$/.test(ref) || ref.startsWith('-'))) throw createHttpError(400, 'Invalid Git reference');
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-ac-git-'));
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
          if (files.length >= AC_LIMITS.maxFilesPerTemplate) throw createHttpError(413, 'Repository has too many files');
          if (stat.size > AC_LIMITS.maxFileBytes) throw createHttpError(413, `Repository file ${rel} is too large`);
          total += stat.size;
          if (total > AC_LIMITS.maxTemplateBytes) throw createHttpError(413, 'Repository exceeds size limit');
          const buf = await fs.readFile(full);
          if (buf.includes(0)) continue;
          files.push({ path: rel, content: buf.toString('utf8') });
        }
      }
    }
    await walk(tempDir, '');
    if (files.length === 0) throw createHttpError(400, 'Repository has no eligible source files');
    const name = String(payload?.name || parsed.pathname.split('/').pop() || 'imported-project').trim();
    return createTemplateAdmin({ ...payload, name, files, sourceOrigin: `git:${repoUrl}` }, userId);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function listTemplatesAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.search) q.name = { $regex: String(params.search), $options: 'i' };
  return AICodingProjectTemplate.find(q).sort({ updatedAt: -1 }).lean();
}

export async function getTemplateAdmin(id: string): Promise<any> {
  const doc = await AICodingProjectTemplate.findById(id).lean();
  if (!doc) throw createHttpError(404, 'Template not found');
  return doc;
}

export async function updateTemplateAdmin(id: string, payload: any, userId: string): Promise<any> {
  const existing = await AICodingProjectTemplate.findById(id);
  if (!existing) throw createHttpError(404, 'Template not found');
  if (payload?.files) existing.files = validateFiles(payload.files) as any;
  if (payload?.name !== undefined) {
    const name = String(payload.name).trim();
    if (!name) throw createHttpError(400, 'name cannot be empty');
    existing.name = name;
  }
  const fields = templateDocFields({
    ...existing.toObject(),
    ...payload,
  });
  Object.assign(existing, fields);
  if (payload?.baselineTestResults !== undefined) existing.baselineTestResults = payload.baselineTestResults;
  if (payload?.version !== undefined) existing.version = Number(payload.version) || existing.version;
  if (payload?.status !== undefined) existing.status = payload.status;
  existing.createdBy = existing.createdBy || userId;
  await existing.save();
  return existing.toObject();
}

export async function deleteTemplateAdmin(id: string): Promise<any> {
  const res = await AICodingProjectTemplate.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Template not found');
  return { deleted: true };
}

/**
 * Run the template build and tests in an isolated workspace. AI Coding
 * templates intentionally contain defects, so a failing result is recorded
 * (informational) and never blocks publishing.
 */
export async function validateTemplateAdmin(id: string): Promise<any> {
  const template = await getTemplateAdmin(id);
  const workspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(workspaceId, template.files.map((f: any) => ({ path: f.path, content: f.content })));
  const allowed = template.allowedCommands || [];
  try {
    const build = await workspace.runWorkspaceShellString(workspaceId, template.buildCommand || 'npm run build', allowed, 180000);
    const test = await workspace.runWorkspaceShellString(workspaceId, template.testCommand || 'npm test', allowed, 180000);
    const baselineTestResults = {
      valid: true,
      buildPassed: build.exitCode === 0,
      testsPassed: test.exitCode === 0,
      checkedAt: new Date().toISOString(),
      buildExitCode: build.exitCode,
      testExitCode: test.exitCode,
      buildDurationMs: build.durationMs,
      testDurationMs: test.durationMs,
    };
    await AICodingProjectTemplate.updateOne({ _id: id }, { $set: { baselineTestResults } });
    return { templateId: id, valid: true, build, test, baselineTestResults };
  } finally {
    await workspace.destroyWorkspace(workspaceId);
  }
}

export async function publishTemplateAdmin(id: string): Promise<any> {
  const template = await AICodingProjectTemplate.findById(id);
  if (!template) throw createHttpError(404, 'Template not found');
  if (!template.files || template.files.length === 0) throw createHttpError(400, 'Template has no files');
  if (!template.baselineTestResults) {
    await validateTemplateAdmin(id);
  }
  await AICodingProjectTemplate.updateOne({ _id: id }, { $set: { status: 'PUBLISHED' } });
  return getTemplateAdmin(id);
}
