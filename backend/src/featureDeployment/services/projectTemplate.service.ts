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
    const rel = safeRelativePath(f?.path);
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

export async function createTemplateAdmin(payload: any, userId: string): Promise<any> {
  const files = validateFiles(payload?.files);
  const doc = await FeatureDeploymentProjectTemplate.create({
    name: String(payload?.name || '').trim(),
    description: String(payload?.description || ''),
    technologyStack: Array.isArray(payload?.technologyStack) ? payload.technologyStack.map(String) : [],
    files,
    runtime: String(payload?.runtime || 'node'),
    buildCommand: String(payload?.buildCommand || 'npm run build'),
    testCommand: String(payload?.testCommand || 'npm test'),
    previewCommand: String(payload?.previewCommand || 'npm run dev'),
    startCommand: String(payload?.startCommand || 'npm run dev'),
    allowedCommands: Array.isArray(payload?.allowedCommands) ? payload.allowedCommands.map(String) : ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
    dependencyConfig: payload?.dependencyConfig || {},
    baselineTestResults: payload?.baselineTestResults || null,
    version: Number(payload?.version) > 0 ? Number(payload.version) : 1,
    status: payload?.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    createdBy: userId,
  });
  return doc.toObject();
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
  if (payload?.name !== undefined) existing.name = String(payload.name).trim();
  if (payload?.description !== undefined) existing.description = String(payload.description);
  if (payload?.technologyStack !== undefined) existing.technologyStack = Array.isArray(payload.technologyStack) ? payload.technologyStack.map(String) : existing.technologyStack;
  if (payload?.runtime !== undefined) existing.runtime = String(payload.runtime);
  if (payload?.buildCommand !== undefined) existing.buildCommand = String(payload.buildCommand);
  if (payload?.testCommand !== undefined) existing.testCommand = String(payload.testCommand);
  if (payload?.previewCommand !== undefined) existing.previewCommand = String(payload.previewCommand);
  if (payload?.startCommand !== undefined) existing.startCommand = String(payload.startCommand);
  if (payload?.allowedCommands !== undefined) existing.allowedCommands = Array.isArray(payload.allowedCommands) ? payload.allowedCommands.map(String) : existing.allowedCommands;
  if (payload?.dependencyConfig !== undefined) existing.dependencyConfig = payload.dependencyConfig;
  if (payload?.baselineTestResults !== undefined) existing.baselineTestResults = payload.baselineTestResults;
  if (payload?.version !== undefined) existing.version = Number(payload.version) || existing.version;
  if (payload?.status !== undefined) existing.status = payload.status;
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
  const { createWorkspace, runWorkspaceCommand, destroyWorkspace, newWorkspaceId } = await import('./workspace.service');
  const workspaceId = newWorkspaceId();
  const root = await createWorkspace(workspaceId, template.files.map((f: any) => ({ path: f.path, content: f.content })));
  const allowed = template.allowedCommands || [];
  const build = await runWorkspaceCommand(workspaceId, template.buildCommand.split(/\s+/)[0], template.buildCommand.split(/\s+/).slice(1), { allowedCommands: allowed, timeoutMs: 180000 });
  const test = await runWorkspaceCommand(workspaceId, template.testCommand.split(/\s+/)[0], template.testCommand.split(/\s+/).slice(1), { allowedCommands: allowed, timeoutMs: 180000 });
  await destroyWorkspace(workspaceId);
  const ok = build.exitCode === 0 && test.exitCode === 0;
  return { templateId: id, valid: ok, build, test, workspacePath: root };
}
