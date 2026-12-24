import { DevOpsAssessment } from '../models/DevOpsAssessment';
import { DevOpsTask } from '../models/DevOpsTask';
import { DevOpsTestCase } from '../models/DevOpsTestCase';
import { DevOpsAttempt } from '../models/DevOpsAttempt';
import { DevOpsEnvironmentTemplate } from '../models/DevOpsEnvironmentTemplate';
import { DevOpsSubmission } from '../models/DevOpsSubmission';
import { DevOpsEvaluation } from '../models/DevOpsEvaluation';
import { DevOpsExecutionLog } from '../models/DevOpsExecutionLog';
import { WorkspaceMetadata } from '../../featureDeployment/models/WorkspaceMetadata';
import { DO_LIMITS, DO_WORKSPACE_PROVIDER, DO_AI_POLICY_LABELS } from '../constants';
import { createHttpError, round2, safeRelativePath } from './utils';
import * as workspace from '../../featureDeployment/services/workspace.service';
import * as execution from './execution.service';
import * as assessmentService from './assessment.service';
import * as evaluationService from './evaluation.service';
import * as aiAssistantService from './aiAssistant.service';
import { audit } from './audit.service';

const evaluationLocks = new Set<string>();
const ALLOWED_EXTERNAL = ['git', 'node', 'npm', 'bash', 'sh', 'python', 'python3'];

function timeRemaining(attempt: any): number {
  return Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
}

function allowedExternals(template: any): string[] {
  const configured = template?.startupConfiguration?.allowedCommands;
  const list = Array.isArray(configured) ? configured : (template?.installedTools || []);
  const out = list.map((s: string) => String(s).toLowerCase()).filter((s: string) => ALLOWED_EXTERNAL.includes(s));
  return out.length > 0 ? Array.from(new Set(out)) : ['git', 'node', 'npm'];
}

function mergeInitialFiles(templateFiles: any[], taskFiles: any[]): Array<{ path: string; content: string }> {
  const map = new Map<string, string>();
  for (const f of [...(templateFiles || []), ...(taskFiles || [])]) {
    if (!f?.path) continue;
    try { map.set(safeRelativePath(String(f.path)), String(f.content ?? '')); } catch { /* skip invalid seed paths */ }
  }
  return Array.from(map.entries()).map(([p, content]) => ({ path: p, content }));
}

function taskSecrets(snapshot: any): any[] {
  return snapshot?.evaluationSecrets?.tasks || [];
}

function taskMeta(snapshot: any, taskId: string): any {
  return (snapshot?.assessment?.tasks || []).find((t: any) => String(t.taskId) === String(taskId)) || null;
}

export function publicAttemptView(attempt: any): any {
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  return {
    id: String(attempt._id),
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    workspaceId: attempt.workspaceId,
    environmentStatus: attempt.environmentStatus,
    status: attempt.status,
    currentTask: attempt.currentTask,
    taskStatuses: attempt.taskStatuses || {},
    taskCount: (assessment.tasks || []).length,
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    endTime: attempt.endTime,
    expiresAt: attempt.expiresAt,
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: timeRemaining(attempt),
    timeLimitSeconds: (Number(assessment.durationMinutes) || 45) * 60,
    timeSpentSeconds: attempt.timeSpentSeconds || 0,
    maxMarks: assessment.totalMarks || attempt.maxMarks || 100,
    score: attempt.score,
    percentage: attempt.percentage,
    taskScores: attempt.taskScores || {},
    runCount: attempt.runCount || 0,
    commandCount: attempt.commandCount || 0,
    hintCount: attempt.hintCount || 0,
    terminalCwd: attempt.terminalCwd || '/',
    aiUsage: {
      count: attempt.aiUsage?.count || 0,
      limit: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      policy: assessment.aiAssistancePolicy?.mode || 'none',
      policyLabel: assessment.aiAssistancePolicy?.label || '',
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    instructionsAcceptedAt: attempt.instructionsAcceptedAt,
    assessment,
  };
}

function assertEditable(attempt: any): void {
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is no longer editable');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');
}

async function getOwnedAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await DevOpsAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  return attempt;
}

async function ensureWorkspace(attempt: any): Promise<void> {
  try {
    const files = await workspace.listWorkspaceFiles(attempt.workspaceId);
    if (Array.isArray(files)) {
      if (attempt.environmentStatus === 'PENDING') {
        attempt.environmentStatus = 'READY';
        await attempt.save();
      }
      return;
    }
  } catch {
    // workspace was cleaned or server restarted: rebuild it
  }
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  const sourceFiles = (attempt.files && attempt.files.length > 0)
    ? attempt.files.map((f: any) => ({ path: f.path, content: String(f.content ?? '') }))
    : mergeInitialFiles(env.initialFiles || [], []);
  await execution.destroyEnvironment(attempt.workspaceId).catch(() => undefined);
  await workspace.createWorkspace(attempt.workspaceId, sourceFiles);
  await execution.saveMeta(attempt.workspaceId, {
    permissions: {}, env: env.environmentVariables || {},
    docker: { images: [], containers: [], networks: ['bridge', 'host', 'none'] },
    k8s: { resources: [] },
  });
  attempt.environmentStatus = 'READY';
  await attempt.save();
  await WorkspaceMetadata.updateOne(
    { workspaceId: attempt.workspaceId },
    { $set: { status: 'ACTIVE', rootPath: workspace.workspaceDir(attempt.workspaceId), lastActivityAt: new Date() } },
    { upsert: true },
  ).catch(() => undefined);
}

async function cleanupExpiredAttempts(): Promise<void> {
  const expired = await DevOpsAttempt.find({ status: 'IN_PROGRESS', expiresAt: { $lt: new Date() } }).limit(20);
  for (const attempt of expired) {
    attempt.status = 'ABANDONED';
    attempt.environmentStatus = 'STOPPED';
    attempt.endTime = new Date();
    attempt.timeSpentSeconds = Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
    await attempt.save();
    await execution.destroyEnvironment(attempt.workspaceId).catch(() => undefined);
    await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'EXPIRED', cleanupStatus: 'completed' } }).catch(() => undefined);
  }
}

function buildEnvironmentSecrets(template: any): any {
  return {
    environmentType: template.environmentType,
    runtimeImageOrSimulator: template.runtimeImageOrSimulator,
    operatingSystem: template.operatingSystem,
    installedTools: template.installedTools || [],
    allowedCommands: allowedExternals(template),
    networkPolicy: template.networkPolicy || { mode: 'local-only', allowedHosts: ['127.0.0.1', 'localhost'] },
    resourceLimits: template.resourceLimits || {},
    environmentVariables: template.environmentVariables || {},
    simulatedCommands: ['docker', 'docker-compose', 'kubectl', 'curl (loopback only)'],
    initialFiles: template.initialFiles || [],
    templateName: template.name,
    templateVersion: template.version || 1,
  };
}

export async function startAttempt(userId: string, payload: any): Promise<any> {
  if (payload?.acceptInstructions !== true) throw createHttpError(400, 'You must read and accept the instructions before starting.');
  const assessmentId = String(payload?.assessmentId ?? '').trim();
  if (!assessmentId) throw createHttpError(400, 'assessmentId is required');
  const assessment: any = await DevOpsAssessment.findById(assessmentId).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const now = new Date();
  if (assessment.availability?.availableFrom && new Date(assessment.availability.availableFrom) > now) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availability?.availableUntil && new Date(assessment.availability.availableUntil) < now) throw createHttpError(403, 'Assessment is no longer available');
  const template: any = await DevOpsEnvironmentTemplate.findById(assessment.environmentTemplateId).lean();
  if (!template) throw createHttpError(400, 'Assessment environment template is unavailable');
  const tasks: any[] = await DevOpsTask.find({ assessmentId }).sort({ order: 1 }).lean();
  if (tasks.length === 0) throw createHttpError(400, 'Assessment has no configured tasks');
  const tests: any[] = await DevOpsTestCase.find({ assessmentId }).sort({ order: 1 }).lean();

  await cleanupExpiredAttempts();
  const existing = await DevOpsAttempt.findOne({ userId, assessmentId, status: 'IN_PROGRESS' }).sort({ createdAt: -1 });
  if (existing) {
    await ensureWorkspace(existing);
    return { attempt: publicAttemptView(existing.toObject()), resumed: true };
  }
  const count = await DevOpsAttempt.countDocuments({ userId, assessmentId, status: { $ne: 'ABANDONED' } });
  if (count >= (assessment.attemptLimit || 5)) throw createHttpError(403, 'Attempt limit reached for this assessment');

  const durationMinutes = Number(assessment.durationMinutes) || 45;
  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
  const sanitizedAssessment: any = assessmentService.sanitizeAssessmentForCandidate(assessment, tasks, tests);
  const initialFiles = mergeInitialFiles(template.initialFiles || [], tasks.flatMap((t: any) => t.initialFiles || []));
  const environment = buildEnvironmentSecrets(template);
  environment.initialFiles = initialFiles;

  const taskStatuses: Record<string, string> = {};
  for (const t of tasks) taskStatuses[String(t._id)] = 'IN_PROGRESS';

  const snapshot = {
    assessment: {
      ...sanitizedAssessment,
      aiFeedbackEnabled: assessment.evaluationConfiguration?.aiFeedbackEnabled !== false,
      passingPercentage: assessment.evaluationConfiguration?.passingPercentage ?? 40,
    },
    // Never returned to candidates. Used only by server-side evaluation.
    evaluationSecrets: {
      assessmentId: String(assessment._id),
      assessmentVersion: assessment.version || 1,
      environment,
      evaluationConfiguration: {
        criteria: assessment.evaluationConfiguration?.criteria || [],
        passingPercentage: assessment.evaluationConfiguration?.passingPercentage ?? 40,
        aiFeedbackEnabled: assessment.evaluationConfiguration?.aiFeedbackEnabled !== false,
      },
      tasks: tasks.map((task: any) => ({
        taskId: String(task._id),
        order: task.order,
        title: task.title,
        category: task.category,
        taskType: task.taskType,
        marks: task.marks,
        dependencies: task.dependencies || [],
        instructions: task.instructions || '',
        expectedStateConfiguration: task.expectedStateConfiguration || {},
        evaluationConfiguration: { ...(task.evaluationConfiguration || {}), ...(assessment.evaluationConfiguration || {}) },
        tests: tests.filter((t: any) => String(t.taskId) === String(task._id)).map((t: any) => ({
          testName: t.testName,
          testCategory: t.testCategory,
          visibility: t.visibility,
          marks: t.marks,
          evaluatorConfiguration: t.evaluatorConfiguration,
          expectedResult: t.expectedResult,
        })),
      })),
    },
  };

  const workspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(workspaceId, initialFiles);
  const meta = {
    permissions: {} as Record<string, string>,
    env: { ...(template.environmentVariables || {}) },
    docker: { images: [] as any[], containers: [] as any[], networks: ['bridge', 'host', 'none'] },
    k8s: { resources: [] as any[] },
  };
  await execution.saveMeta(workspaceId, meta);
  if (template.startupConfiguration?.initGit === true) {
    await execution.initializeGit(workspaceId).catch(() => undefined);
  }

  const doc = await DevOpsAttempt.create({
    userId, assessmentId, assessmentVersion: assessment.version || 1, attemptNumber: count + 1,
    workspaceId, environmentTemplateId: String(template._id), environmentStatus: 'READY',
    status: 'IN_PROGRESS', currentTask: String(tasks[0]._id), taskStatuses,
    files: initialFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })),
    terminalCwd: '/', history: [], startedAt: new Date(), lastSavedAt: new Date(), expiresAt,
    instructionsAcceptedAt: new Date(), maxMarks: assessment.totalMarks || 100, snapshot,
  });

  await WorkspaceMetadata.create({
    workspaceId, attemptId: String(doc._id), userId, provider: DO_WORKSPACE_PROVIDER, status: 'ACTIVE',
    rootPath: workspace.workspaceDir(workspaceId), limits: template.resourceLimits || {}, expiresAt,
    cleanupStatus: 'pending', lastActivityAt: new Date(),
  });

  await audit('attempt.start', userId, 'attempt', String(doc._id), { assessmentId, assessmentVersion: assessment.version || 1 });
  return { attempt: publicAttemptView(doc.toObject()), resumed: false };
}

export async function getAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const submissions = await DevOpsSubmission.find({ attemptId, userId }).select('_id submittedAt evaluationStatus score maxMarks percentage timeSpentSeconds').lean();
  const logs = await DevOpsExecutionLog.find({ attemptId }).sort({ timestamp: -1 }).limit(30).select('timestamp workingDirectory commandMetadata exitCode executionDuration outputPreview').lean();
  const snapshot = attempt.snapshot || {};
  const order = Number(taskMeta(snapshot, attempt.currentTask)?.order || 1);
  return {
    attempt: publicAttemptView(attempt.toObject()),
    currentTask: taskMeta(snapshot, attempt.currentTask) || (snapshot.assessment?.tasks || [])[0] || null,
    submissions,
    recentExecutions: logs,
    tasks: (snapshot.assessment?.tasks || []).map((t: any) => ({
      taskId: t.taskId, order: t.order, title: t.title, marks: t.marks, category: t.category, categoryLabel: t.categoryLabel,
      taskType: t.taskType, dependencies: t.dependencies || [], status: attempt.taskStatuses?.[String(t.taskId)] ?? 'IN_PROGRESS',
      hiddenTestCount: t.hiddenTestCount || 0, visibleTestCount: (t.visibleTests || []).length,
      isCurrent: String(t.taskId) === String(attempt.currentTask),
    })),
    meta: { currentOrder: order },
  };
}

// ----- Environment lifecycle -----

export async function startEnvironment(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  return {
    attemptId, workspaceId: attempt.workspaceId, status: attempt.environmentStatus || 'READY',
    environmentType: env.environmentType, operatingSystem: env.operatingSystem,
    installedTools: env.installedTools || [], allowedCommands: env.allowedCommands || [],
    networkPolicy: env.networkPolicy, simulatedCommands: env.simulatedCommands || [],
    cwd: attempt.terminalCwd || '/', serverTime: new Date().toISOString(), timeRemainingSeconds: timeRemaining(attempt),
  };
}

export async function getEnvironmentStatus(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  let fileCount = 0;
  let alive = false;
  if (attempt.status === 'IN_PROGRESS') {
    try {
      fileCount = (await workspace.listWorkspaceFiles(attempt.workspaceId)).length;
      alive = true;
    } catch { alive = false; }
  }
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  return {
    attemptId, workspaceId: attempt.workspaceId, status: attempt.status === 'IN_PROGRESS' ? (alive ? 'READY' : 'PENDING') : 'STOPPED',
    environmentStatus: attempt.environmentStatus, alive, fileCount, cwd: attempt.terminalCwd || '/',
    environmentType: env.environmentType, installedTools: env.installedTools || [],
    serverTime: new Date().toISOString(), timeRemainingSeconds: timeRemaining(attempt),
  };
}

// ----- Terminal -----

export async function terminalConnect(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not active');
  await ensureWorkspace(attempt);
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  return {
    sessionId: String(attempt._id), attemptId: String(attempt._id), workspaceId: attempt.workspaceId,
    connected: true, cwd: attempt.terminalCwd || '/', history: attempt.history || [],
    allowedCommands: env.allowedCommands || [], environmentType: env.environmentType,
    timeRemainingSeconds: timeRemaining(attempt), serverTime: new Date().toISOString(),
  };
}

export async function terminalExecute(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const command = String(payload?.command ?? '').trim();
  if (!command) throw createHttpError(400, 'command is required');
  if ((attempt.commandCount || 0) >= DO_LIMITS.maxCommandsPerAttempt) throw createHttpError(429, 'Command limit reached for this attempt');
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  const limits = env.resourceLimits || {};
  const timeoutMs = Math.max(1000, Math.min(30000, Number(payload?.timeoutMs) || Number(limits.commandTimeoutMs) || 15000));
  const cwd = String(attempt.terminalCwd || '/');
  const result = await execution.executeTerminal({
    workspaceId: attempt.workspaceId,
    command,
    cwd,
    allowedCommands: Array.isArray(env.allowedCommands) ? env.allowedCommands : [],
    timeoutMs,
    user: 'candidate',
  });
  attempt.commandCount = (attempt.commandCount || 0) + 1;
  attempt.terminalCwd = result.cwd;
  const history = [...(attempt.history || []), command];
  attempt.history = history.slice(-200);
  attempt.lastSavedAt = new Date();
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  await DevOpsExecutionLog.create({
    attemptId, userId, workingDirectory: cwd,
    commandMetadata: { command, simulated: result.simulated, cwd: result.cwd },
    exitCode: result.exitCode, executionDuration: result.durationMs,
    outputReference: `${attempt.workspaceId}:${Date.now()}`,
    outputPreview: `${result.stdout || ''}${result.stderr ? `\n[stderr] ${result.stderr}` : ''}`.slice(0, 1000),
  }).catch(() => undefined);
  return {
    ...result,
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: timeRemaining(attempt),
    commandCount: attempt.commandCount,
    note: result.simulated ? 'Some commands are simulated locally (Docker, Kubernetes, CI/CD). No host Docker socket or external network is used.' : undefined,
  };
}

// ----- Files -----

export async function listAttemptFiles(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status === 'IN_PROGRESS') await ensureWorkspace(attempt);
  const files = attempt.status === 'IN_PROGRESS' ? await workspace.listWorkspaceFiles(attempt.workspaceId) : (attempt.files || []).map((f: any) => f.path);
  return { files, cwd: attempt.terminalCwd || '/' };
}

export async function readAttemptFile(userId: string, attemptId: string, filePath: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const rel = safeRelativePath(filePath);
  const content = await workspace.readWorkspaceFile(attempt.workspaceId, rel);
  return { path: rel, content };
}

async function updateAttemptFiles(attempt: any, files: Array<{ path: string; content: string }>, deletedPaths: string[] = []): Promise<void> {
  const byPath = new Map<string, any>((attempt.files || []).map((f: any) => [f.path, f]));
  for (const f of files) byPath.set(f.path, { path: f.path, content: f.content, updatedAt: new Date() });
  for (const p of deletedPaths) byPath.delete(p);
  attempt.files = Array.from(byPath.values()) as any;
}

export async function saveAttempt(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const incoming = Array.isArray(payload?.files)
    ? payload.files
    : (payload?.path !== undefined ? [{ path: payload.path, content: payload.content }] : []);
  const safeFiles = incoming.map((f: any) => {
    let rel: string;
    try { rel = safeRelativePath(f?.path); } catch (err: any) { throw createHttpError(400, err?.message || 'Invalid file path'); }
    return { path: rel, content: String(f?.content ?? '') };
  });
  for (const f of safeFiles) await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
  const deletedPaths: string[] = [];
  for (const p of Array.isArray(payload?.deletedPaths) ? payload.deletedPaths : []) {
    try {
      const rel = safeRelativePath(String(p));
      await workspace.deleteWorkspaceFile(attempt.workspaceId, rel);
      deletedPaths.push(rel);
    } catch { /* already deleted */ }
  }
  if (safeFiles.length > 0 || deletedPaths.length > 0) await updateAttemptFiles(attempt, safeFiles, deletedPaths);
  attempt.lastSavedAt = new Date();
  if (payload?.timeSpentSeconds !== undefined) attempt.timeSpentSeconds = Math.max(0, Number(payload.timeSpentSeconds) || 0);
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return {
    savedAt: attempt.lastSavedAt.toISOString(), serverTime: new Date().toISOString(),
    timeRemainingSeconds: timeRemaining(attempt), files: safeFiles.map((f) => f.path), deletedPaths,
  };
}

export async function createAttemptFile(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const rel = safeRelativePath(String(payload?.path || ''));
  const content = String(payload?.content ?? '');
  await workspace.createWorkspaceFile(attempt.workspaceId, rel, content);
  await updateAttemptFiles(attempt, [{ path: rel, content }]);
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return { path: rel };
}

export async function createAttemptFolder(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const rel = safeRelativePath(String(payload?.path || ''));
  await workspace.createWorkspaceFolder(attempt.workspaceId, rel);
  return { path: rel };
}

export async function renameAttemptFile(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const fromPath = safeRelativePath(String(payload?.fromPath || ''));
  const toPath = safeRelativePath(String(payload?.toPath || ''));
  await workspace.renameWorkspaceFile(attempt.workspaceId, fromPath, toPath);
  const renamed: Array<{ path: string; content: string }> = [];
  const removed: string[] = [];
  for (const f of attempt.files || []) {
    if (f.path === fromPath) { renamed.push({ path: toPath, content: f.content }); removed.push(fromPath); }
    else if (f.path.startsWith(`${fromPath}/`)) { renamed.push({ path: `${toPath}${f.path.slice(fromPath.length)}`, content: f.content }); removed.push(f.path); }
  }
  await updateAttemptFiles(attempt, renamed, removed.length > 0 ? removed : [fromPath]);
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return { fromPath, toPath };
}

export async function deleteAttemptFile(userId: string, attemptId: string, filePath: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const rel = safeRelativePath(filePath);
  await workspace.deleteWorkspaceFile(attempt.workspaceId, rel);
  const removed = (attempt.files || []).map((f: any) => f.path).filter((p: string) => p === rel || p.startsWith(`${rel}/`));
  await updateAttemptFiles(attempt, [], removed);
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return { deleted: true, path: rel };
}

export async function resetEnvironment(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  if (attempt.snapshot?.assessment?.allowReset === false) throw createHttpError(403, 'Environment reset is not permitted for this assessment');
  const env = attempt.snapshot?.evaluationSecrets?.environment || {};
  const files: Array<{ path: string; content: string }> = env.initialFiles || [];
  await execution.destroyEnvironment(attempt.workspaceId).catch(() => undefined);
  await workspace.createWorkspace(attempt.workspaceId, files);
  await execution.saveMeta(attempt.workspaceId, {
    permissions: {}, env: env.environmentVariables || {},
    docker: { images: [], containers: [], networks: ['bridge', 'host', 'none'] }, k8s: { resources: [] },
  });
  attempt.files = files.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
  attempt.terminalCwd = '/';
  attempt.history = [];
  attempt.environmentStatus = 'READY';
  attempt.lastSavedAt = new Date();
  await attempt.save();
  await audit('environment.reset', userId, 'attempt', attemptId);
  return { reset: true, files: files.map((f) => f.path), cwd: '/', serverTime: new Date().toISOString() };
}

// ----- Tasks, hints -----

export async function getAttemptTasks(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const snapshot = attempt.snapshot || {};
  return {
    currentTask: attempt.currentTask,
    tasks: (snapshot.assessment?.tasks || []).map((t: any) => ({ ...t, status: attempt.taskStatuses?.[String(t.taskId)] ?? 'IN_PROGRESS' })),
  };
}

export async function checkTask(userId: string, attemptId: string, taskId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const secrets = taskSecrets(attempt.snapshot).find((t: any) => String(t.taskId) === String(taskId));
  if (!secrets) throw createHttpError(404, 'Task not found');
  const result = await evaluationService.runVisibleTaskCheck({ workspaceId: attempt.workspaceId, task: { ...secrets, _id: secrets.taskId }, tests: secrets.tests || [] });
  attempt.runCount = (attempt.runCount || 0) + 1;
  attempt.lastSavedAt = new Date();
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return { ...result, serverTime: new Date().toISOString(), timeRemainingSeconds: timeRemaining(attempt) };
}

export async function getHints(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const snapshot = attempt.snapshot || {};
  const tasks: any[] = snapshot.assessment?.tasks || [];
  const taskId = String(payload?.taskId || attempt.currentTask || '');
  const task = tasks.find((t: any) => String(t.taskId) === taskId) || tasks[0];
  if (!task) throw createHttpError(404, 'Task not found');
  const hints = task.hints || [];
  const requested = Math.max(1, Math.min(hints.length || 1, Number(payload?.count) || (Number(payload?.revealAll) ? hints.length : 1)));
  attempt.hintCount = (attempt.hintCount || 0) + 1;
  await attempt.save();
  const exposed = Number(payload?.revealAll) ? hints : hints.slice(0, requested);
  return {
    taskId: String(task.taskId), taskTitle: task.title,
    hints: exposed.map((text: string, i: number) => ({ index: i + 1, text })),
    totalAvailable: hints.length, revealed: exposed.length,
    note: exposed.length < hints.length ? 'Request another hint if you are still stuck.' : 'All hints for this task are revealed.',
  };
}

// ----- AI assistance -----

export async function requestAiAssistance(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  return aiAssistantService.requestAiAssistance({
    attempt: attempt.toObject(),
    payload,
    recordUsage: async (type: string) => {
      await DevOpsAttempt.updateOne(
        { _id: attemptId },
        {
          $inc: { 'aiUsage.count': 1 },
          $set: { 'aiUsage.lastUsedAt': new Date() },
          $push: { 'aiUsage.requests': { $each: [{ type, at: new Date() }], $slice: -100 } },
        },
      );
    },
  });
}

// ----- Submission and evaluation -----

function sanitizeEvaluationForCandidate(evaluation: any): any {
  if (!evaluation) return null;
  const hidden = evaluation.hiddenTestSummary || {};
  return {
    taskId: evaluation.taskId, taskOrder: evaluation.taskOrder, taskTitle: evaluation.taskTitle, category: evaluation.category,
    evaluationVersion: evaluation.evaluationVersion,
    visibleResults: evaluation.visibleResults || [],
    hiddenTestSummary: { total: hidden.total || 0, passed: hidden.passed || 0, failed: hidden.failed || 0, passRate: hidden.passRate || 0, results: hidden.results || [] },
    criterionScores: evaluation.criterionScores || [],
    totalScore: evaluation.totalScore, maxMarks: evaluation.maxMarks, percentage: evaluation.percentage, passed: evaluation.passed,
    feedback: evaluation.feedback, aiFeedback: evaluation.aiFeedback, evaluatedAt: evaluation.evaluatedAt,
  };
}

async function finalizeAttempt(attempt: any, submission: any): Promise<void> {
  const totalMarks = Number(attempt.maxMarks || attempt.snapshot?.assessment?.totalMarks || 100);
  const total: number = (Object.values(attempt.taskScores || {}) as any[]).reduce((s: number, entry: any) => s + Number(entry?.score || 0), 0);
  attempt.status = 'EVALUATED';
  attempt.submitted = true;
  attempt.submittedAt = attempt.submittedAt || new Date();
  attempt.endTime = new Date();
  attempt.score = round2(total);
  attempt.percentage = totalMarks > 0 ? Math.round((Number(attempt.score) / totalMarks) * 100) : 0;
  attempt.timeSpentSeconds = Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
  attempt.environmentStatus = 'STOPPED';
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'STOPPED', cleanupStatus: 'completed' } }).catch(() => undefined);
  await execution.destroyEnvironment(attempt.workspaceId).catch(() => undefined);
  void submission;
}

export async function submitAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status === 'EVALUATED') {
    await audit('submission.duplicate', userId, 'attempt', attemptId);
    return { attempt: publicAttemptView(attempt.toObject()), final: true, alreadyEvaluated: true, result: await getResult(userId, attemptId) };
  }
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt cannot be submitted');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');
  if (evaluationLocks.has(attemptId)) throw createHttpError(409, 'Submission is already being evaluated. Retry shortly.');
  evaluationLocks.add(attemptId);
  try {
    await ensureWorkspace(attempt);
    if (Array.isArray(payload?.files)) {
      for (const f of payload.files) {
        const rel = safeRelativePath(String(f?.path || ''));
        await workspace.writeWorkspaceFile(attempt.workspaceId, rel, String(f?.content ?? ''));
      }
    }
    const submittedFiles = await workspace.snapshotWorkspaceFiles(attempt.workspaceId);
    const meta = await execution.getMeta(attempt.workspaceId);
    const secretsList = taskSecrets(attempt.snapshot).slice().sort((a: any, b: any) => Number(a.order) - Number(b.order));
    const globalEvalCfg = attempt.snapshot?.evaluationSecrets?.evaluationConfiguration || {};
    const orderToTaskId = new Map<string, string>();
    for (const s of secretsList) orderToTaskId.set(String(s.order), String(s.taskId));

    const results: any[] = [];
    const taskScores: Record<string, any> = {};
    for (const secrets of secretsList) {
      const taskId = String(secrets.taskId);
      // Dependency gating: dependent task earns marks only when prerequisite passed.
      const deps: string[] = Array.isArray(secrets.dependencies) ? secrets.dependencies : [];
      const threshold = Number(secrets.evaluationConfiguration?.dependencyThreshold ?? 50);
      let blockedBy = '';
      for (const dep of deps) {
        const depId = orderToTaskId.get(String(dep)) || String(dep);
        const depScore = taskScores[depId]?.percentage;
        if (depScore === undefined || Number(depScore) < threshold) {
          blockedBy = depId;
          break;
        }
      }
      let evaluation: any;
      if (blockedBy) {
        evaluation = {
          evaluationVersion: 'devops-eval-v1', taskId, taskOrder: Number(secrets.order), taskTitle: secrets.title, category: secrets.category,
          visibleResults: [], hiddenTestSummary: { total: 0, passed: 0, failed: 0, passRate: 0, results: [] },
          criterionScores: [], totalScore: 0, maxMarks: Number(secrets.marks || 0), percentage: 0, passed: false,
          feedback: { summary: 'Prerequisite task not completed.', strengths: [], weaknesses: ['A prerequisite task did not meet the required threshold.'], improvementSuggestions: ['Complete the prerequisite task before this one.'], recommendedTopics: [secrets.category] },
          aiFeedback: { available: false, reason: 'Task gated by dependency' },
        };
      } else {
        evaluation = await evaluationService.evaluateTaskSubmission({
          attempt: attempt.toObject(),
          task: { _id: taskId, ...secrets },
          tests: secrets.tests || [],
          files: submittedFiles,
          evaluationConfiguration: { ...(secrets.evaluationConfiguration || {}), ...globalEvalCfg, criteria: globalEvalCfg.criteria || [] },
        });
      }
      const evalDoc: any = await DevOpsEvaluation.findOneAndUpdate(
        { attemptId, taskId },
        {
          $set: {
            attemptId, userId, assessmentId: attempt.assessmentId, taskId, taskOrder: Number(secrets.order),
            taskTitle: secrets.title || '', category: secrets.category || '',
            evaluationVersion: evaluation.evaluationVersion, checkResults: evaluation.checkResults || [],
            visibleResults: evaluation.visibleResults || [], hiddenTestSummary: evaluation.hiddenTestSummary || {},
            criterionScores: evaluation.criterionScores || [], totalScore: evaluation.totalScore || 0,
            maxMarks: evaluation.maxMarks || 0, percentage: evaluation.percentage || 0, passed: Boolean(evaluation.passed),
            feedback: evaluation.feedback || {}, aiFeedback: evaluation.aiFeedback || { available: false },
            evaluatedAt: new Date(),
          },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      );
      taskScores[taskId] = { score: evaluation.totalScore || 0, maxMarks: evaluation.maxMarks || Number(secrets.marks || 0), percentage: evaluation.percentage || 0, evaluationId: String(evalDoc._id) };
      const statuses: any = { ...(attempt.taskStatuses || {}) };
      statuses[taskId] = 'EVALUATED';
      attempt.taskStatuses = statuses;
      results.push({
        taskId, taskOrder: Number(secrets.order), taskTitle: secrets.title || '', category: secrets.category || '',
        status: blockedBy ? 'BLOCKED' : (evaluation.passed ? 'PASSED' : 'FAILED'), blockedBy: blockedBy || undefined,
        evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
      });
    }

    const legacyIds: string[] = secretsList.map((s: any) => String(s.taskId));
    attempt.currentTask = legacyIds[legacyIds.length - 1] || attempt.currentTask;
    attempt.taskScores = taskScores;
    attempt.files = submittedFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
    attempt.lastSavedAt = new Date();
    attempt.submittedAt = attempt.submittedAt || new Date();
    // Keep only two capped evaluations for configured criteria; agent-level summary stored on submission.
    const lastEval = results.length > 0 ? results[results.length - 1].evaluation : null;
    const totalScore = round2(Object.values(taskScores).reduce((s: number, e: any) => s + Number(e.score || 0), 0));
    const totalMarks = Number(attempt.maxMarks || 100);
    const submissionDoc: any = await DevOpsSubmission.findOneAndUpdate(
      { attemptId },
      {
        $setOnInsert: {
          attemptId, userId, assessmentId: attempt.assessmentId, submittedAt: new Date(),
          idempotencyKey: String(payload?.idempotencyKey || attemptId),
          timeSpentSeconds: Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)),
        },
        $set: {
          finalEnvironmentSnapshot: {
            workspaceId: attempt.workspaceId,
            files: submittedFiles.map((f) => ({ path: f.path, size: Buffer.byteLength(f.content, 'utf8') })),
            simulatedState: { docker: meta.docker, k8s: meta.k8s, permissions: meta.permissions },
            capturedAt: new Date().toISOString(),
          },
          taskResults: results.map((r) => ({
            taskId: r.taskId, taskOrder: r.taskOrder, taskTitle: r.taskTitle, category: r.category,
            status: r.status, blockedBy: r.blockedBy,
            score: r.evaluation?.totalScore ?? 0, maxMarks: r.evaluation?.maxMarks ?? 0,
            percentage: r.evaluation?.percentage ?? 0, passed: r.evaluation?.passed ?? false,
            hiddenTestSummary: r.evaluation?.hiddenTestSummary,
          })),
          evaluationStatus: 'COMPLETED',
          score: totalScore,
          maxMarks: totalMarks,
          percentage: totalMarks > 0 ? Math.round((totalScore / totalMarks) * 100) : 0,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    void lastEval;

    await attempt.save();
    await finalizeAttempt(attempt, submissionDoc);
    await audit('submission.complete', userId, 'attempt', attemptId, { score: totalScore, tasks: results.length });
    return {
      attempt: publicAttemptView(attempt.toObject()), final: true,
      evaluation: results[results.length - 1]?.evaluation || null,
      taskResults: results, result: await getResult(userId, attemptId),
    };
  } finally {
    evaluationLocks.delete(attemptId);
  }
}

export async function getResult(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const [evaluations, submission, logCount] = await Promise.all([
    DevOpsEvaluation.find({ attemptId, userId }).sort({ taskOrder: 1 }).lean(),
    DevOpsSubmission.findOne({ attemptId }).lean(),
    DevOpsExecutionLog.countDocuments({ attemptId }),
  ]);
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const evalByTask = new Map<string, any>((evaluations as any[]).map((e) => [String(e.taskId), e]));
  const tasks: any[] = (assessment.tasks || []).slice().sort((a: any, b: any) => Number(a.order) - Number(b.order));
  const taskResults = tasks.map((t: any) => {
    const ev = evalByTask.get(String(t.taskId));
    const sub = (submission?.taskResults || []).find((r: any) => String(r.taskId) === String(t.taskId));
    return {
      taskId: String(t.taskId), taskOrder: t.order, title: t.title, category: t.category, categoryLabel: t.categoryLabel, taskType: t.taskType,
      marks: ev?.maxMarks ?? t.marks ?? 0, score: ev?.totalScore ?? null, maxMarks: ev?.maxMarks ?? t.marks ?? 0,
      percentage: ev?.percentage ?? null, passed: ev?.passed ?? false, status: sub?.status || attempt.taskStatuses?.[String(t.taskId)] || 'IN_PROGRESS',
      blockedBy: sub?.blockedBy,
      evaluation: sanitizeEvaluationForCandidate(ev),
    };
  });

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const improvementSuggestions: string[] = [];
  const recommendedTopics: string[] = [];
  const categoryAgg: Record<string, { category: string; label: string; score: number; maxMarks: number; percentage: number; tasks: number }> = {};
  for (const tr of taskResults) {
    const ev: any = tr.evaluation;
    const cat = tr.category || 'general';
    if (!categoryAgg[cat]) categoryAgg[cat] = { category: cat, label: tr.categoryLabel || cat, score: 0, maxMarks: 0, percentage: 0, tasks: 0 };
    categoryAgg[cat].score += Number(ev?.totalScore || 0);
    categoryAgg[cat].maxMarks += Number(ev?.maxMarks || 0);
    categoryAgg[cat].tasks += 1;
    if (!ev) continue;
    strengths.push(...(ev.feedback?.strengths || []));
    weaknesses.push(...(ev.feedback?.weaknesses || []));
    improvementSuggestions.push(...(ev.feedback?.improvementSuggestions || []));
    recommendedTopics.push(...(ev.feedback?.recommendedTopics || []));
  }
  for (const c of Object.values(categoryAgg)) c.percentage = c.maxMarks > 0 ? Math.round((c.score / c.maxMarks) * 100) : 0;
  const lastEval: any = evaluations.length > 0 ? (evaluations as any[])[(evaluations as any[]).length - 1] : null;
  const maxMarks = Number(assessment.totalMarks ?? attempt.maxMarks ?? 100);
  const score = attempt.score ?? submission?.score ?? null;
  const percentage = attempt.percentage ?? submission?.percentage ?? null;
  return {
    attemptId: String(attempt._id), assessmentId: attempt.assessmentId,
    assessmentTitle: assessment.title || '', category: assessment.category || '', categoryLabel: assessment.categoryLabel || '',
    status: attempt.status, score, maxMarks, percentage,
    passed: percentage != null ? percentage >= Number(assessment.passingPercentage ?? 40) : null,
    timeTakenSeconds: attempt.timeSpentSeconds || 0, startedAt: attempt.startedAt, submittedAt: attempt.submittedAt, endTime: attempt.endTime,
    tasks: taskResults,
    categoryScores: Object.values(categoryAgg),
    summary: {
      totalTasks: taskResults.length,
      completedTasks: taskResults.filter((t) => t.status === 'PASSED').length,
      failedTasks: taskResults.filter((t) => t.status === 'FAILED' || t.status === 'BLOCKED').length,
      visibleTestsPassed: taskResults.reduce((s, t) => s + (t.evaluation?.visibleResults || []).filter((v: any) => v.passed).length, 0),
      visibleTestsTotal: taskResults.reduce((s, t) => s + (t.evaluation?.visibleResults || []).length, 0),
      hiddenTestsPassed: taskResults.reduce((s, t) => s + (t.evaluation?.hiddenTestSummary?.passed || 0), 0),
      hiddenTestsTotal: taskResults.reduce((s, t) => s + (t.evaluation?.hiddenTestSummary?.total || 0), 0),
      commandsExecuted: attempt.commandCount || 0,
      executionLogs: logCount,
      checkRuns: attempt.runCount || 0,
    },
    environment: {
      templateName: snapshot.evaluationSecrets?.environment?.templateName || '',
      environmentType: snapshot.evaluationSecrets?.environment?.environmentType || '',
      status: attempt.environmentStatus || 'STOPPED',
      simulatedCommands: snapshot.evaluationSecrets?.environment?.simulatedCommands || [],
    },
    aiUsage: {
      count: attempt.aiUsage?.count || 0, limit: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      policy: assessment.aiAssistancePolicy?.mode || 'none', policyLabel: assessment.aiAssistancePolicy?.label || DO_AI_POLICY_LABELS.none,
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    feedback: {
      strengths: Array.from(new Set(strengths)).slice(0, 15),
      weaknesses: Array.from(new Set(weaknesses)).slice(0, 15),
      improvementSuggestions: Array.from(new Set(improvementSuggestions)).slice(0, 15),
      recommendedTopics: Array.from(new Set(recommendedTopics)).slice(0, 12),
    },
    aiFeedback: lastEval?.aiFeedback || { available: false, reason: 'No evaluation yet' },
    submissionHistory: submission ? [{
      id: String(submission._id), submittedAt: submission.submittedAt, evaluationStatus: submission.evaluationStatus,
      score: submission.score, maxMarks: submission.maxMarks, percentage: submission.percentage,
      timeSpentSeconds: submission.timeSpentSeconds,
      files: submission.finalEnvironmentSnapshot?.files || [],
    }] : [],
    assessment: {
      title: assessment.title, category: assessment.category, categoryLabel: assessment.categoryLabel,
      difficulty: assessment.difficulty, totalMarks: assessment.totalMarks, durationMinutes: assessment.durationMinutes,
    },
  };
}

export async function getHistory(userId: string, limit = 30): Promise<any> {
  await cleanupExpiredAttempts().catch(() => undefined);
  const attempts = await DevOpsAttempt.find({ userId }).sort({ createdAt: -1 }).limit(Math.min(DO_LIMITS.maxHistory, Math.max(1, Number(limit) || 30))).lean();
  return {
    attempts: (attempts as any[]).map((a) => ({
      attemptId: String(a._id), assessmentId: a.assessmentId,
      title: a.snapshot?.assessment?.title || '', category: a.snapshot?.assessment?.category || '',
      categoryLabel: a.snapshot?.assessment?.categoryLabel || '', difficulty: a.snapshot?.assessment?.difficulty || '',
      status: a.status, startedAt: a.startedAt, submittedAt: a.submittedAt, endTime: a.endTime,
      score: a.score, maxMarks: a.snapshot?.assessment?.totalMarks || 100, percentage: a.percentage,
      timeSpentSeconds: a.timeSpentSeconds || 0,
    })),
    statistics: {
      totalAttempts: attempts.length,
      completedAttempts: (attempts as any[]).filter((a) => a.status === 'EVALUATED').length,
      bestPercentage: (attempts as any[]).filter((a) => typeof a.percentage === 'number').reduce<number | null>((max, a) => Math.max(max ?? 0, a.percentage), null),
    },
  };
}

// ----- Admin -----

export async function listAdminAttempts(params: any = {}): Promise<any> {
  const q: any = {};
  if (params.userId) q.userId = params.userId;
  if (params.assessmentId) q.assessmentId = params.assessmentId;
  if (params.status) q.status = params.status;
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
  const total = await DevOpsAttempt.countDocuments(q);
  const attempts = await DevOpsAttempt.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select('-snapshot.evaluationSecrets').lean();
  return {
    attempts: (attempts as any[]).map((a) => ({
      ...a,
      assessmentTitle: a.snapshot?.assessment?.title || a.assessmentId,
      category: a.snapshot?.assessment?.category || '',
      difficulty: a.snapshot?.assessment?.difficulty || '',
      snapshot: { assessment: a.snapshot?.assessment || null },
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getAdminAttempt(id: string): Promise<any> {
  const attempt = await DevOpsAttempt.findById(id).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const [evaluations, executions] = await Promise.all([
    DevOpsEvaluation.find({ attemptId: id }).sort({ taskOrder: 1 }).lean(),
    DevOpsExecutionLog.find({ attemptId: id }).sort({ timestamp: -1 }).limit(100).lean(),
  ]);
  const snapshot: any = (attempt as any).snapshot || {};
  const secrets = snapshot.evaluationSecrets?.tasks || [];
  return {
    attempt: { ...attempt, snapshot: { assessment: snapshot.assessment || null } },
    evaluations, executions,
    hiddenConfigurationSummary: secrets.map((s: any) => ({
      taskId: s.taskId, order: s.order, category: s.category,
      hiddenTests: (s.tests || []).filter((t: any) => t.visibility === 'hidden').map((t: any) => ({ testName: t.testName, testCategory: t.testCategory, expectedResult: t.expectedResult, marks: t.marks })),
    })),
  };
}

export async function getAdminAnalytics(): Promise<any> {
  const [attempts, evaluations, assessments, tasks, templates] = await Promise.all([
    DevOpsAttempt.find({}).select('userId assessmentId status score percentage timeSpentSeconds snapshot.assessment.title snapshot.assessment.category snapshot.assessment.difficulty createdAt endTime').lean(),
    DevOpsEvaluation.find({}).select('attemptId userId assessmentId taskId taskTitle taskOrder category checkResults visibleResults hiddenTestSummary totalScore maxMarks percentage passed').lean(),
    DevOpsAssessment.find({}).select('title category difficulty totalMarks status').lean(),
    DevOpsTask.find({}).select('assessmentId title category').lean(),
    DevOpsEnvironmentTemplate.countDocuments({}),
  ]);
  const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const completed = (attempts as any[]).filter((a) => a.status === 'EVALUATED');
  const scores = completed.map((a) => Number(a.score)).filter((n) => Number.isFinite(n));
  const durations = completed.map((a) => Number(a.timeSpentSeconds || 0)).filter((n) => Number.isFinite(n));
  const categoryStats: Record<string, { category: string; attempts: number; completed: number; percentages: number[] }> = {};
  for (const a of attempts as any[]) {
    const cat = a.snapshot?.assessment?.category || 'unknown';
    if (!categoryStats[cat]) categoryStats[cat] = { category: cat, attempts: 0, completed: 0, percentages: [] };
    categoryStats[cat].attempts += 1;
    if (a.status === 'EVALUATED') {
      categoryStats[cat].completed += 1;
      if (typeof a.percentage === 'number') categoryStats[cat].percentages.push(a.percentage);
    }
  }
  const taskStats: Record<string, { taskId: string; title: string; category: string; attempts: number; passed: number; avgPercentage: number[] }> = {};
  const failedChecks: Record<string, { check: string; taskTitle: string; category: string; failed: number }> = {};
  for (const ev of evaluations as any[]) {
    const key = String(ev.taskId);
    if (!taskStats[key]) taskStats[key] = { taskId: key, title: ev.taskTitle || '', category: ev.category || '', attempts: 0, passed: 0, avgPercentage: [] };
    taskStats[key].attempts += 1;
    if (ev.passed) taskStats[key].passed += 1;
    if (typeof ev.percentage === 'number') taskStats[key].avgPercentage.push(ev.percentage);
    for (const c of ev.checkResults || []) {
      if (c.passed) continue;
      const label = `${ev.taskTitle || ev.taskId || 'task'}::${c.id}`;
      if (!failedChecks[label]) failedChecks[label] = { check: String(c.id), taskTitle: ev.taskTitle || '', category: c.testCategory || '', failed: 0 };
      failedChecks[label].failed += 1;
    }
  }
  const byUser: Record<string, { userId: string; attempts: number; completed: number; bestScore: number | null; percentages: number[] }> = {};
  for (const a of attempts as any[]) {
    if (!byUser[a.userId]) byUser[a.userId] = { userId: a.userId, attempts: 0, completed: 0, bestScore: null, percentages: [] };
    byUser[a.userId].attempts += 1;
    if (a.status === 'EVALUATED') {
      byUser[a.userId].completed += 1;
      if (typeof a.score === 'number') byUser[a.userId].bestScore = Math.max(byUser[a.userId].bestScore ?? 0, a.score);
      if (typeof a.percentage === 'number') byUser[a.userId].percentages.push(a.percentage);
    }
  }
  return {
    totals: {
      totalParticipants: new Set((attempts as any[]).map((a) => a.userId)).size,
      participantsCompleted: new Set(completed.map((a) => a.userId)).size,
      totalAttempts: attempts.length,
      completedAttempts: completed.length,
      completionRate: attempts.length ? completed.length / attempts.length : null,
      averageScore: avg(scores),
      highestScore: scores.length ? Math.max(...scores) : null,
      averageCompletionTimeSeconds: avg(durations),
      publishedAssessments: (assessments as any[]).filter((a) => a.status === 'PUBLISHED').length,
      totalAssessments: assessments.length,
      totalTasks: tasks.length,
      environmentTemplates: templates,
    },
    categoryPerformance: Object.values(categoryStats).map((c) => ({
      category: c.category, attempts: c.attempts, completed: c.completed,
      averagePercentage: avg(c.percentages), bestPercentage: c.percentages.length ? Math.max(...c.percentages) : null,
    })),
    taskPerformance: Object.values(taskStats).map((t) => ({
      taskId: t.taskId, title: t.title, category: t.category, attempts: t.attempts, passed: t.passed,
      successRate: t.attempts ? t.passed / t.attempts : 0, averagePercentage: avg(t.avgPercentage),
    })).sort((a, b) => a.successRate - b.successRate),
    mostFailedTasks: Object.values(taskStats).map((t) => ({
      taskId: t.taskId, title: t.title, category: t.category, attempts: t.attempts, passed: t.passed,
      successRate: t.attempts ? t.passed / t.attempts : 0, averagePercentage: avg(t.avgPercentage),
    })).sort((a, b) => a.successRate - b.successRate),
    mostFailedChecks: Object.values(failedChecks).sort((a, b) => b.failed - a.failed).slice(0, 20),
    candidates: Object.values(byUser).map((u) => ({
      userId: u.userId, attempts: u.attempts, completed: u.completed, bestScore: u.bestScore, averagePercentage: avg(u.percentages),
    })),
    recentSubmissions: (completed as any[]).sort((a, b) => new Date(b.endTime || b.createdAt).getTime() - new Date(a.endTime || a.createdAt).getTime())
      .slice(0, 20).map((a) => ({
        attemptId: String(a._id), userId: a.userId, assessmentTitle: a.snapshot?.assessment?.title || '',
        category: a.snapshot?.assessment?.category || '', score: a.score, percentage: a.percentage,
        submittedAt: a.endTime, timeSpentSeconds: a.timeSpentSeconds,
      })),
  };
}
