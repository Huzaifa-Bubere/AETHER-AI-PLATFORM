import { DevOpsEnvironmentTemplate } from '../models/DevOpsEnvironmentTemplate';
import { DO_ENVIRONMENT_TYPES, DO_LIMITS } from '../constants';
import { audit } from './audit.service';
import { createHttpError, clamp, normalizeFiles, safeJson, safeList } from './utils';

const TYPE_KEYS = DO_ENVIRONMENT_TYPES as unknown as string[];

function normalizeEnvVars(input: any, existing: any = {}): Record<string, string> {
  const src = input && typeof input === 'object' ? input : existing || {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(src)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw createHttpError(400, `Invalid environment variable name: ${k}`);
    out[k] = String(v ?? '').slice(0, 2000);
  }
  return out;
}

function normalizeTemplatePayload(payload: any, userId: string, existing?: any): any {
  const ex = existing || {};
  const name = String(payload?.name ?? ex.name ?? '').trim();
  if (!name) throw createHttpError(400, 'Environment template name is required');
  const environmentType = String(payload?.environmentType ?? ex.environmentType ?? 'linux-sandbox');
  if (!TYPE_KEYS.includes(environmentType)) throw createHttpError(400, `Invalid environment type: ${environmentType}`);
  const initialFiles = payload?.initialFiles !== undefined
    ? normalizeFiles(payload.initialFiles, 'Initial file', DO_LIMITS.maxFilesPerTask)
    : normalizeFiles(ex.initialFiles || [], 'Initial file', DO_LIMITS.maxFilesPerTask);
  const envVars = normalizeEnvVars(payload?.environmentVariables !== undefined ? payload.environmentVariables : ex.environmentVariables, ex.environmentVariables);
  const limitsInput = safeJson(payload?.resourceLimits, ex.resourceLimits || {});
  const networkInput = safeJson(payload?.networkPolicy, ex.networkPolicy || {});
  return {
    name: name.slice(0, 120),
    description: String(payload?.description ?? ex.description ?? '').slice(0, 4000),
    environmentType,
    runtimeImageOrSimulator: String(payload?.runtimeImageOrSimulator ?? ex.runtimeImageOrSimulator ?? 'virtual-shell').slice(0, 200),
    operatingSystem: String(payload?.operatingSystem ?? ex.operatingSystem ?? 'Linux (virtual shell)').slice(0, 200),
    installedTools: safeList(payload?.installedTools ?? ex.installedTools, []).slice(0, 50),
    startupConfiguration: safeJson(payload?.startupConfiguration, ex.startupConfiguration || {}),
    initialFiles,
    environmentVariables: envVars,
    resourceLimits: {
      cpuLimit: clamp(Number(limitsInput?.cpuLimit ?? 1) || 1, 0.1, 16),
      memoryLimitMb: clamp(Number(limitsInput?.memoryLimitMb ?? 512) || 512, 64, 8192),
      diskLimitMb: clamp(Number(limitsInput?.diskLimitMb ?? 50) || 50, 1, 1024),
      processLimit: clamp(Number(limitsInput?.processLimit ?? 32) || 32, 1, 512),
      commandTimeoutMs: clamp(Number(limitsInput?.commandTimeoutMs ?? 15000) || 15000, 1000, 120000),
    },
    networkPolicy: {
      mode: String(networkInput?.mode ?? 'local-only') === 'disabled' ? 'disabled' : 'local-only',
      allowedHosts: safeList(networkInput?.allowedHosts, ['127.0.0.1', 'localhost']).slice(0, 20),
    },
    cleanupPolicy: {
      destroyOnSubmit: safeJson(payload?.cleanupPolicy, ex.cleanupPolicy || {}).destroyOnSubmit !== false,
      ttlMinutes: clamp(Number(safeJson(payload?.cleanupPolicy, ex.cleanupPolicy || {}).ttlMinutes ?? 120) || 120, 5, 720),
    },
    createdBy: ex.createdBy || userId,
    updatedBy: userId,
  };
}

export async function listEnvironmentTemplates(): Promise<any[]> {
  return DevOpsEnvironmentTemplate.find({}).sort({ updatedAt: -1 }).lean();
}

export async function getEnvironmentTemplate(id: string): Promise<any> {
  const doc = await DevOpsEnvironmentTemplate.findById(id).lean();
  if (!doc) throw createHttpError(404, 'Environment template not found');
  return doc;
}

export async function createEnvironmentTemplate(payload: any, userId: string): Promise<any> {
  const count = await DevOpsEnvironmentTemplate.countDocuments({});
  if (count >= DO_LIMITS.maxTemplates) throw createHttpError(400, 'Environment template limit reached');
  const data = normalizeTemplatePayload(payload, userId);
  const dup = await DevOpsEnvironmentTemplate.findOne({ name: data.name }).lean();
  if (dup) throw createHttpError(409, 'An environment template with this name already exists');
  const doc: any = await DevOpsEnvironmentTemplate.create({ ...data, version: 1 });
  await audit('environment.create', userId, 'environment', String(doc._id), { name: data.name });
  return doc.toObject();
}

export async function updateEnvironmentTemplate(id: string, payload: any, userId: string): Promise<any> {
  const existing = await DevOpsEnvironmentTemplate.findById(id);
  if (!existing) throw createHttpError(404, 'Environment template not found');
  const data = normalizeTemplatePayload(payload, userId, existing.toObject());
  Object.assign(existing, data, { version: (existing.version || 1) + 1 });
  await existing.save();
  await audit('environment.update', userId, 'environment', id, { version: existing.version });
  return existing.toObject();
}

export async function deleteEnvironmentTemplate(id: string, userId: string): Promise<any> {
  const { DevOpsAssessment } = await import('../models/DevOpsAssessment');
  const inUse = await DevOpsAssessment.countDocuments({ environmentTemplateId: id, status: { $ne: 'ARCHIVED' } });
  if (inUse > 0) throw createHttpError(409, 'Environment template is in use by an assessment');
  const res = await DevOpsEnvironmentTemplate.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Environment template not found');
  await audit('environment.delete', userId, 'environment', id);
  return { deleted: true };
}

/** Find or create the default template for an environment type (used by seed). */
export async function upsertTemplateByName(payload: any, userId: string): Promise<any> {
  const existing = await DevOpsEnvironmentTemplate.findOne({ name: payload.name });
  if (existing) return updateEnvironmentTemplate(String(existing._id), payload, userId);
  return createEnvironmentTemplate(payload, userId);
}
