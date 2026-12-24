import { SecurityAssessment } from '../models/SecurityAssessment';
import { SecurityTask } from '../models/SecurityTask';
import { SecurityTestCase } from '../models/SecurityTestCase';
import { SecurityAttempt } from '../models/SecurityAttempt';
import { SecuritySubmission } from '../models/SecuritySubmission';
import { SecurityEvaluation } from '../models/SecurityEvaluation';
import { WorkspaceMetadata } from '../../featureDeployment/models/WorkspaceMetadata';
import { SEC_ASSESSMENT_TYPE_KEYS, SEC_EVALUATION_ENGINE_VERSION, SEC_LIMITS, SEC_WORKSPACE_PROVIDER } from '../constants';
import { createHttpError, normalizeFindings, round2, safeRelativePath } from './utils';
import * as workspace from '../../featureDeployment/services/workspace.service';
import * as assessmentService from './assessment.service';
import * as evaluationService from './evaluation.service';
import * as aiAssistantService from './aiAssistant.service';

const evaluationLocks = new Set<string>();

function timeRemaining(attempt: any): number {
  return Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
}

function currentOrder(attempt: any): number {
  return Number(attempt.currentTask || 1);
}

function taskMetaFromSnapshot(snapshot: any, order: number): any {
  return (snapshot?.assessment?.tasks || []).find((t: any) => Number(t.order) === order) || null;
}

function taskSecretsFromSnapshot(snapshot: any, order: number): any {
  return (snapshot?.evaluationSecrets?.tasks || []).find((t: any) => Number(t.order) === order) || null;
}

export function filesForTask(snapshot: any, order: number): Array<{ path: string; content: string }> {
  const secrets = taskSecretsFromSnapshot(snapshot, order) || {};
  const byPath = new Map<string, { path: string; content: string }>();
  for (const f of secrets.initialFiles || []) byPath.set(f.path, { path: f.path, content: String(f.content ?? '') });
  for (const tc of secrets.testCases || []) {
    if (tc.visibility === 'visible' && tc.testConfiguration?.path) {
      byPath.set(tc.testConfiguration.path, { path: tc.testConfiguration.path, content: String(tc.testConfiguration.content ?? '') });
    }
  }
  return Array.from(byPath.values());
}

export function publicAttemptView(attempt: any, extra: any = {}): any {
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const order = currentOrder(attempt);
  return {
    id: String(attempt._id),
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    workspaceId: attempt.workspaceId,
    status: attempt.status,
    currentTask: order,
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
    evaluationId: attempt.evaluationId,
    runCount: attempt.runCount || 0,
    commandCount: attempt.commandCount || 0,
    aiUsage: {
      count: attempt.aiUsage?.count || 0,
      limit: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    instructionsAcceptedAt: attempt.instructionsAcceptedAt,
    assessment,
    findings: attempt.findings || [],
    ...extra,
  };
}

function canEditAttempt(attempt: any): boolean {
  if (!attempt || attempt.status !== 'IN_PROGRESS') return false;
  const status = attempt.taskStatuses?.[String(currentOrder(attempt))] ?? attempt.taskStatuses?.[currentOrder(attempt)];
  if (status !== 'IN_PROGRESS') return false;
  return new Date(attempt.expiresAt).getTime() > Date.now();
}

function assertEditable(attempt: any): void {
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is no longer editable');
  const status = attempt.taskStatuses?.[String(currentOrder(attempt))] ?? attempt.taskStatuses?.[currentOrder(attempt)];
  if (status !== 'IN_PROGRESS') throw createHttpError(409, 'Current task is not editable');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');
}

async function getOwnedAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await SecurityAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  return attempt;
}

async function ensureWorkspace(attempt: any): Promise<void> {
  try {
    const files = await workspace.listWorkspaceFiles(attempt.workspaceId);
    if (Array.isArray(files)) return;
  } catch {
    // workspace directory was cleaned or the server restarted: rebuild it
  }
  const sourceFiles = (attempt.files && attempt.files.length > 0)
    ? attempt.files.map((f: any) => ({ path: f.path, content: String(f.content ?? '') }))
    : filesForTask(attempt.snapshot, currentOrder(attempt));
  try {
    await workspace.destroyWorkspace(attempt.workspaceId);
  } catch {
    // ignore
  }
  await workspace.createWorkspace(attempt.workspaceId, sourceFiles);
  await WorkspaceMetadata.updateOne(
    { workspaceId: attempt.workspaceId },
    { $set: { status: 'ACTIVE', rootPath: workspace.workspaceDir(attempt.workspaceId), lastActivityAt: new Date() } },
    { upsert: true },
  ).catch(() => undefined);
}

async function resetWorkspaceToTask(attempt: any, order: number): Promise<Array<{ path: string; content: string }>> {
  const files = filesForTask(attempt.snapshot, order);
  await workspace.destroyWorkspace(attempt.workspaceId).catch(() => undefined);
  await workspace.createWorkspace(attempt.workspaceId, files);
  attempt.files = files.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
  attempt.findings = [] as any;
  attempt.lastSavedAt = new Date();
  await WorkspaceMetadata.updateOne(
    { workspaceId: attempt.workspaceId },
    { $set: { status: 'ACTIVE', rootPath: workspace.workspaceDir(attempt.workspaceId), lastActivityAt: new Date() } },
    { upsert: true },
  ).catch(() => undefined);
  return files;
}

async function cleanupExpiredAttempts(): Promise<void> {
  const expired = await SecurityAttempt.find({ status: 'IN_PROGRESS', expiresAt: { $lt: new Date() } }).limit(20);
  for (const attempt of expired) {
    attempt.status = 'ABANDONED';
    attempt.endTime = new Date();
    attempt.timeSpentSeconds = Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
    await attempt.save();
    await workspace.destroyWorkspace(attempt.workspaceId).catch(() => undefined);
    await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'EXPIRED', cleanupStatus: 'completed' } }).catch(() => undefined);
  }
}

export async function startAttempt(userId: string, payload: any): Promise<any> {
  if (payload?.acceptInstructions !== true) throw createHttpError(400, 'You must read and accept the instructions before starting.');
  const assessmentId = String(payload?.assessmentId ?? '').trim();
  if (!assessmentId) throw createHttpError(400, 'assessmentId is required');
  const assessment: any = await SecurityAssessment.findById(assessmentId).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const now = new Date();
  if (assessment.availability?.availableFrom && new Date(assessment.availability.availableFrom) > now) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availability?.availableUntil && new Date(assessment.availability.availableUntil) < now) throw createHttpError(403, 'Assessment is no longer available');
  const tasks: any[] = await SecurityTask.find({ assessmentId }).sort({ order: 1 }).lean();
  if (tasks.length === 0) throw createHttpError(400, 'Assessment has no configured tasks');
  const tests: any[] = await SecurityTestCase.find({ assessmentId }).sort({ order: 1 }).lean();

  await cleanupExpiredAttempts();
  const existing = await SecurityAttempt.findOne({ userId, assessmentId, status: 'IN_PROGRESS' }).sort({ createdAt: -1 });
  if (existing) {
    await ensureWorkspace(existing);
    return { attempt: publicAttemptView(existing.toObject()), resumed: true };
  }
  const count = await SecurityAttempt.countDocuments({ userId, assessmentId, status: { $ne: 'ABANDONED' } });
  if (count >= (assessment.attemptLimit || 5)) throw createHttpError(403, 'Attempt limit reached for this assessment');

  const durationMinutes = Number(assessment.durationMinutes) || 45;
  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
  const sanitizedAssessment: any = assessmentService.sanitizeAssessmentForCandidate(assessment, tasks, tests);
  const taskStatuses: Record<string, 'IN_PROGRESS'> = {};
  for (const t of tasks) taskStatuses[String(t.order)] = t.order === tasks[0].order ? 'IN_PROGRESS' : ('LOCKED' as any);

  const snapshot = {
    assessment: {
      ...sanitizedAssessment,
      aiFeedbackEnabled: assessment.evaluationConfiguration?.aiFeedbackEnabled !== false,
    },
    // Never returned by publicAttemptView. Used only by the server-side evaluator.
    evaluationSecrets: {
      assessmentId: String(assessment._id),
      assessmentVersion: assessment.version || 1,
      tasks: tasks.map((task: any) => ({
        taskId: String(task._id),
        order: task.order,
        marks: task.marks,
        vulnerabilityCategory: task.vulnerabilityCategory,
        vulnerability: task.vulnerability,
        findingsRequired: task.findingsRequired === true,
        initialFiles: task.initialFiles || [],
        testConfiguration: task.testConfiguration || {},
        testCases: tests.filter((t: any) => String(t.taskId) === String(task._id)).map((t: any) => ({
          testName: t.testName,
          testCategory: t.testCategory,
          visibility: t.visibility,
          testConfiguration: t.testConfiguration,
          expectedResult: t.expectedResult,
          marks: t.marks,
        })),
        evaluationConfiguration: assessment.evaluationConfiguration || {},
      })),
    },
  };

  const workspaceId = workspace.newWorkspaceId();
  const firstFiles = filesForTask(snapshot, tasks[0].order);
  await workspace.createWorkspace(workspaceId, firstFiles);

  const doc = await SecurityAttempt.create({
    userId,
    assessmentId,
    assessmentVersion: assessment.version || 1,
    attemptNumber: count + 1,
    workspaceId,
    status: 'IN_PROGRESS',
    currentTask: tasks[0].order,
    taskStatuses,
    files: firstFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })),
    findings: [],
    startedAt: new Date(),
    lastSavedAt: new Date(),
    expiresAt,
    instructionsAcceptedAt: new Date(),
    maxMarks: assessment.totalMarks || 100,
    snapshot,
  });

  await WorkspaceMetadata.create({
    workspaceId,
    attemptId: String(doc._id),
    userId,
    provider: SEC_WORKSPACE_PROVIDER,
    status: 'ACTIVE',
    rootPath: workspace.workspaceDir(workspaceId),
    limits: {},
    expiresAt,
    cleanupStatus: 'pending',
    lastActivityAt: new Date(),
  });

  await assessmentService.audit('attempt.start', userId, 'attempt', String(doc._id), { assessmentId, assessmentVersion: assessment.version || 1 });
  return { attempt: publicAttemptView(doc.toObject()), resumed: false };
}

export async function getAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const submissions = await SecuritySubmission.find({ attemptId, userId })
    .sort({ taskOrder: 1 })
    .select('_id taskId taskOrder submittedAt evaluationStatus timeSpentSeconds fileChanges evaluationResult findings')
    .lean();
  const order = currentOrder(attempt);
  return {
    attempt: publicAttemptView(attempt.toObject()),
    currentTask: taskMetaFromSnapshot(attempt.snapshot, order),
    submissions: (submissions as any[]).map((s) => ({
      ...s,
      findings: undefined,
    })),
    tasks: (attempt.snapshot?.assessment?.tasks || []).map((t: any) => ({
      taskId: t.taskId,
      order: t.order,
      title: t.title,
      marks: t.marks,
      vulnerabilityCategory: t.vulnerabilityCategory,
      findingsRequired: t.findingsRequired,
      status: attempt.taskStatuses?.[String(t.order)] ?? 'LOCKED',
    })),
  };
}

export async function listAttemptFiles(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status === 'IN_PROGRESS') await ensureWorkspace(attempt);
  const files = await workspace.listWorkspaceFiles(attempt.workspaceId);
  return { files };
}

export async function readAttemptFile(userId: string, attemptId: string, filePath: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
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
    try {
      rel = safeRelativePath(f?.path);
    } catch (err: any) {
      throw createHttpError(400, err?.message || 'Invalid file path');
    }
    return { path: rel, content: String(f?.content ?? '') };
  });
  for (const f of safeFiles) await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
  const deletedPaths: string[] = [];
  for (const p of Array.isArray(payload?.deletedPaths) ? payload.deletedPaths : []) {
    try {
      const rel = safeRelativePath(String(p));
      await workspace.deleteWorkspaceFile(attempt.workspaceId, rel);
      deletedPaths.push(rel);
    } catch {
      // already deleted
    }
  }
  if (safeFiles.length > 0 || deletedPaths.length > 0) await updateAttemptFiles(attempt, safeFiles, deletedPaths);
  if (payload?.findings !== undefined) {
    attempt.findings = normalizeFindings(payload.findings) as any;
  }
  attempt.lastSavedAt = new Date();
  attempt.timeSpentSeconds = payload?.timeSpentSeconds !== undefined
    ? Math.max(0, Number(payload.timeSpentSeconds) || 0)
    : attempt.timeSpentSeconds;
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return {
    savedAt: attempt.lastSavedAt.toISOString(),
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: timeRemaining(attempt),
    files: safeFiles.map((f) => f.path),
    deletedPaths,
    findings: attempt.findings || [],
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
  await updateAttemptFiles(attempt, renamed, [...removed, ...(renamed.length === 0 ? [fromPath] : [])]);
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

export async function resetAttemptWorkspace(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  const files = await resetWorkspaceToTask(attempt, currentOrder(attempt));
  await attempt.save();
  return { reset: true, task: currentOrder(attempt), files: files.map((f) => f.path) };
}

/** Restore server copies of visible test files so local runs use the configured checks. */
async function restoreVisibleTests(attempt: any, filter?: (tc: any) => boolean): Promise<void> {
  const secrets = taskSecretsFromSnapshot(attempt.snapshot, currentOrder(attempt));
  for (const tc of secrets?.testCases || []) {
    if (tc.visibility !== 'visible') continue;
    if (filter && !filter(tc)) continue;
    if (!tc.testConfiguration?.path) continue;
    await workspace.writeWorkspaceFile(attempt.workspaceId, tc.testConfiguration.path, String(tc.testConfiguration.content ?? '')).catch(() => undefined);
  }
}

async function runShell(attempt: any, commandString: string, timeoutMs = 60000) {
  const secrets = taskSecretsFromSnapshot(attempt.snapshot, currentOrder(attempt)) || {};
  const cfg = secrets.testConfiguration || {};
  const allowed = Array.isArray(cfg.allowedCommands) && cfg.allowedCommands.length > 0 ? cfg.allowedCommands : ['node'];
  return workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, timeoutMs, 'disabled');
}

export async function runAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const secrets = taskSecretsFromSnapshot(attempt.snapshot, currentOrder(attempt)) || {};
  const cfg = secrets.testConfiguration || {};
  const target = String(payload?.target || 'build');
  const touch = () => WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  if (target === 'command') {
    const commandString = String(payload?.command || '').trim();
    if (!commandString) throw createHttpError(400, 'command is required');
    if ((attempt.commandCount || 0) >= SEC_LIMITS.maxTerminalCommandsPerAttempt) throw createHttpError(429, 'Command limit reached for this attempt');
    attempt.commandCount = (attempt.commandCount || 0) + 1;
    await attempt.save();
    const result = await runShell(attempt, commandString, Number(payload?.timeoutMs) || 60000);
    await touch();
    return { target: 'command', result };
  }
  if (target === 'test') {
    await restoreVisibleTests(attempt, (tc) => tc.testCategory === 'functional' || tc.testCategory === 'regression');
    const result = await runShell(attempt, String(cfg.testCommand || ''), 60000);
    attempt.runCount = (attempt.runCount || 0) + 1;
    await attempt.save();
    await touch();
    return { target: 'test', result, passed: result.exitCode === 0 };
  }
  if (target === 'security-check') {
    return securityCheckAttempt(userId, attemptId);
  }
  await restoreVisibleTests(attempt, (tc) => tc.testCategory === 'functional');
  const result = await runShell(attempt, String(cfg.buildCommand || ''), 60000);
  attempt.runCount = (attempt.runCount || 0) + 1;
  await attempt.save();
  await touch();
  return { target: target === 'run' ? 'run' : 'build', result };
}

/** Run the visible security checks in the candidate workspace. Hidden checks never run here. */
export async function securityCheckAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const secrets = taskSecretsFromSnapshot(attempt.snapshot, currentOrder(attempt)) || {};
  const cfg = secrets.testConfiguration || {};
  await restoreVisibleTests(attempt, (tc) => tc.testCategory === 'security');
  const result = await runShell(attempt, String(cfg.securityCheckCommand || ''), 60000);
  attempt.runCount = (attempt.runCount || 0) + 1;
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  const markers = evaluationService.parseMarkers(`${result.stdout || ''}\n${result.stderr || ''}`);
  const visibleMeta = (secrets.testCases || [])
    .filter((tc: any) => tc.testCategory === 'security' && tc.visibility === 'visible')
    .map((tc: any) => ({ testName: tc.testName, expectedResult: tc.expectedResult || '' }));
  const results = visibleMeta.map((m: any) => {
    const marker = markers.find((x) => x.id === m.testName);
    return {
      id: m.testName,
      title: m.expectedResult || m.testName,
      passed: marker ? marker.status === 'PASS' : result.exitCode === 0,
      status: marker ? marker.status : (result.exitCode === 0 ? 'PASS' : 'FAIL'),
    };
  });
  return {
    target: 'security-check',
    result,
    passed: result.exitCode === 0 && !markers.some((m) => m.status === 'FAIL'),
    markers: markers.map((m) => ({ id: m.id, status: m.status })),
    checks: results,
    note: 'These are the visible security checks. Hidden security checks run only during server-side evaluation.',
  };
}

function sanitizeEvaluationForCandidate(evaluation: any): any {
  if (!evaluation) return null;
  return {
    taskOrder: evaluation.taskOrder,
    taskId: evaluation.taskId,
    category: evaluation.category,
    evaluationVersion: evaluation.evaluationVersion,
    buildResults: evaluation.buildResults,
    functionalResults: {
      configured: evaluation.functionalResults?.configured,
      passed: evaluation.functionalResults?.passed,
      exitCode: evaluation.functionalResults?.exitCode,
      timedOut: evaluation.functionalResults?.timedOut,
      durationMs: evaluation.functionalResults?.durationMs,
      stdout: String(evaluation.functionalResults?.stdout || '').slice(0, 4000),
      stderr: String(evaluation.functionalResults?.stderr || '').slice(0, 4000),
    },
    regressionResults: {
      configured: evaluation.regressionResults?.configured,
      passed: evaluation.regressionResults?.passed,
      exitCode: evaluation.regressionResults?.exitCode,
      timedOut: evaluation.regressionResults?.timedOut,
      durationMs: evaluation.regressionResults?.durationMs,
      stdout: String(evaluation.regressionResults?.stdout || '').slice(0, 4000),
      stderr: String(evaluation.regressionResults?.stderr || '').slice(0, 4000),
    },
    hiddenTestSummary: evaluation.hiddenTestSummary,
    securityCheckResults: evaluation.securityCheckResults || [],
    findingsResult: {
      findings: (evaluation.findingsResult?.findings || []).map((f: any) => ({
        category: f.category,
        affectedFile: f.affectedFile,
        categoryMatched: f.categoryMatched,
        fileMatched: f.fileMatched,
        rootCauseMatched: f.rootCauseMatched,
        impactMatched: f.impactMatched,
        remediationMatched: f.remediationMatched,
      })),
      categoryMatched: evaluation.findingsResult?.categoryMatched,
      fileMatched: evaluation.findingsResult?.fileMatched,
      hasFindings: evaluation.findingsResult?.hasFindings,
      identificationRatio: evaluation.findingsResult?.identificationRatio,
      rootCauseRatio: evaluation.findingsResult?.rootCauseRatio,
      remediationKeywordRatio: evaluation.findingsResult?.remediationKeywordRatio,
    },
    criterionScores: evaluation.criterionScores || [],
    totalScore: evaluation.totalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    codeQuality: evaluation.codeQuality,
    fileChanges: evaluation.fileChanges,
    feedback: evaluation.feedback,
    aiFeedback: evaluation.aiFeedback,
    educationalExplanation: evaluation.educationalExplanation,
    evaluatedAt: evaluation.evaluatedAt,
  };
}

async function finalizeAttempt(attempt: any, evaluation: any): Promise<void> {
  const scores: Record<string, any> = { ...(attempt.taskScores || {}) };
  const total = Object.values(scores).reduce((s: number, entry: any) => s + Number(entry?.score || 0), 0);
  const totalMarks = Number(attempt.maxMarks || attempt.snapshot?.assessment?.totalMarks || 100);
  attempt.status = 'EVALUATED';
  attempt.submittedAt = attempt.submittedAt || new Date();
  attempt.endTime = new Date();
  attempt.score = round2(total);
  attempt.percentage = totalMarks > 0 ? Math.round((attempt.score / totalMarks) * 100) : 0;
  if (evaluation) attempt.evaluationId = String(evaluation._id || evaluation.attemptId || '');
  attempt.timeSpentSeconds = Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'STOPPED', cleanupStatus: 'completed' } }).catch(() => undefined);
  await workspace.destroyWorkspace(attempt.workspaceId).catch(() => undefined);
}

export async function submitTask(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status === 'EVALUATED') {
    await assessmentService.audit('submission.duplicate', userId, 'attempt', attemptId);
    return { attempt: publicAttemptView(attempt.toObject()), final: true, alreadyEvaluated: true, result: await getResult(userId, attemptId) };
  }
  const order = currentOrder(attempt);
  const status = attempt.taskStatuses?.[String(order)] ?? attempt.taskStatuses?.[order];
  if (status === 'EVALUATED' || status === 'SUBMITTED') {
    const existingEval: any = await SecurityEvaluation.findOne({ attemptId, taskOrder: order }).lean();
    if (existingEval) {
      return {
        attempt: publicAttemptView(attempt.toObject()),
        taskOrder: order,
        final: attempt.status === 'EVALUATED',
        alreadyEvaluated: true,
        evaluation: sanitizeEvaluationForCandidate(existingEval),
        result: attempt.status === 'EVALUATED' ? await getResult(userId, attemptId) : undefined,
      };
    }
    throw createHttpError(409, 'Task submission is already being evaluated. Retry shortly.');
  }
  if (status !== 'IN_PROGRESS') throw createHttpError(409, 'Current task cannot be submitted');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');

  const lockKey = `${attemptId}:${order}`;
  if (evaluationLocks.has(lockKey)) throw createHttpError(409, 'Submission is already being evaluated. Retry shortly.');
  evaluationLocks.add(lockKey);

  try {
    await ensureWorkspace(attempt);
    if (Array.isArray(payload?.files)) {
      for (const f of payload.files) {
        const rel = safeRelativePath(String(f?.path || ''));
        await workspace.writeWorkspaceFile(attempt.workspaceId, rel, String(f?.content ?? ''));
      }
    }
    const findings = payload?.findings !== undefined ? normalizeFindings(payload.findings) : normalizeFindings(attempt.findings || []);
    const submittedFiles = await workspace.snapshotWorkspaceFiles(attempt.workspaceId);
    const secrets = taskSecretsFromSnapshot(attempt.snapshot, order) || {};
    const baseline = secrets.initialFiles || [];
    const diff = evaluationService.diffSummary(baseline, submittedFiles);
    const taskMeta = taskMetaFromSnapshot(attempt.snapshot, order) || {};

    const statuses: any = { ...(attempt.taskStatuses || {}) };
    statuses[String(order)] = 'SUBMITTED';
    attempt.taskStatuses = statuses;
    attempt.files = submittedFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
    attempt.findings = findings as any;
    attempt.lastSavedAt = new Date();
    attempt.submittedAt = attempt.submittedAt || new Date();
    await attempt.save();

    const submissionDoc: any = await SecuritySubmission.findOneAndUpdate(
      { attemptId, taskOrder: order },
      {
        $setOnInsert: {
          attemptId,
          userId,
          assessmentId: attempt.assessmentId,
          taskId: String(taskMeta.taskId || secrets.taskId || ''),
          taskOrder: order,
          projectSnapshotReference: `${attempt.workspaceId}:task-${order}:${new Date().toISOString()}`,
          files: submittedFiles,
          findings,
          fileChanges: diff,
          submittedAt: new Date(),
          evaluationStatus: 'PENDING',
          idempotencyKey: String(payload?.idempotencyKey || `${attemptId}:${order}`),
          timeSpentSeconds: Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    const evaluationResult = await evaluationService.evaluateTaskSubmission({
      attempt: attempt.toObject(),
      taskOrder: order,
      files: submittedFiles,
      findings,
    });

    const evalDoc: any = await SecurityEvaluation.findOneAndUpdate(
      { attemptId, taskOrder: order },
      {
        $set: {
          attemptId,
          submissionId: String(submissionDoc._id),
          userId,
          assessmentId: attempt.assessmentId,
          taskId: String(taskMeta.taskId || secrets.taskId || ''),
          taskOrder: order,
          evaluationVersion: evaluationResult.evaluationVersion,
          findingsResult: evaluationResult.findingsResult,
          securityCheckResults: evaluationResult.securityCheckResults,
          functionalResults: evaluationResult.functionalResults,
          regressionResults: evaluationResult.regressionResults,
          criterionScores: evaluationResult.criterionScores,
          totalScore: evaluationResult.totalScore,
          maxMarks: evaluationResult.maxMarks,
          percentage: evaluationResult.percentage,
          passed: evaluationResult.passed,
          codeQuality: evaluationResult.codeQuality,
          feedback: evaluationResult.feedback,
          aiFeedback: evaluationResult.aiFeedback,
          evaluatedAt: new Date(),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    await SecuritySubmission.updateOne(
      { _id: submissionDoc._id },
      { $set: { evaluationStatus: 'COMPLETED', evaluationResult: { totalScore: evaluationResult.totalScore, maxMarks: evaluationResult.maxMarks, percentage: evaluationResult.percentage, passed: evaluationResult.passed } } },
    );

    const taskScores: any = { ...(attempt.taskScores || {}) };
    taskScores[String(order)] = {
      score: evaluationResult.totalScore,
      maxMarks: evaluationResult.maxMarks,
      percentage: evaluationResult.percentage,
      evaluationId: String(evalDoc._id),
    };
    attempt.taskScores = taskScores;
    statuses[String(order)] = 'EVALUATED';
    attempt.taskStatuses = statuses;

    const tasks: any[] = (attempt.snapshot?.assessment?.tasks || []).slice().sort((a: any, b: any) => Number(a.order) - Number(b.order));
    const next = tasks.find((t: any) => Number(t.order) > order);
    if (next) {
      attempt.currentTask = Number(next.order);
      statuses[String(next.order)] = 'IN_PROGRESS';
      attempt.taskStatuses = statuses;
      await resetWorkspaceToTask(attempt, Number(next.order));
      await attempt.save();
      await assessmentService.audit('submission.complete', userId, 'attempt', attemptId, { taskOrder: order, score: evaluationResult.totalScore });
      return {
        attempt: publicAttemptView(attempt.toObject()),
        taskOrder: order,
        final: false,
        nextTaskOrder: Number(next.order),
        evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
      };
    }

    await attempt.save();
    await finalizeAttempt(attempt, evalDoc);
    await assessmentService.audit('submission.complete', userId, 'attempt', attemptId, { taskOrder: order, score: evaluationResult.totalScore, final: true });
    return {
      attempt: publicAttemptView(attempt.toObject()),
      taskOrder: order,
      final: true,
      evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
      result: await getResult(userId, attemptId),
    };
  } finally {
    evaluationLocks.delete(lockKey);
  }
}

export async function requestAiAssistance(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  return aiAssistantService.requestAiAssistance({
    userId,
    attempt: attempt.toObject(),
    payload,
    recordUsage: async (type: string) => {
      await SecurityAttempt.updateOne(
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

export async function getResult(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const [submissions, evaluations] = await Promise.all([
    SecuritySubmission.find({ attemptId, userId }).sort({ taskOrder: 1 }).select('_id taskOrder taskId submittedAt evaluationStatus timeSpentSeconds fileChanges evaluationResult findings').lean(),
    SecurityEvaluation.find({ attemptId, userId }).sort({ taskOrder: 1 }).lean(),
  ]);
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const tasks: any[] = (assessment.tasks || []).slice().sort((a: any, b: any) => Number(a.order) - Number(b.order));
  const evalByOrder = new Map<number, any>((evaluations as any[]).map((e) => [Number(e.taskOrder), e]));

  const taskResults = tasks.map((t: any) => {
    const order = Number(t.order);
    const ev = evalByOrder.get(order);
    const scoreEntry = attempt.taskScores?.[String(order)] ?? attempt.taskScores?.[order];
    return {
      taskOrder: order,
      taskId: t.taskId,
      title: t.title,
      vulnerabilityCategory: t.vulnerabilityCategory,
      findingsRequired: t.findingsRequired,
      marks: scoreEntry?.maxMarks ?? t.marks ?? 0,
      score: scoreEntry?.score ?? (ev ? ev.totalScore : null),
      maxMarks: scoreEntry?.maxMarks ?? (ev ? ev.maxMarks : t.marks ?? 0),
      percentage: scoreEntry?.percentage ?? (ev ? ev.percentage : null),
      status: attempt.taskStatuses?.[String(order)] ?? 'IN_PROGRESS',
      evaluation: sanitizeEvaluationForCandidate(ev),
    };
  });

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const improvementSuggestions: string[] = [];
  const recommendedTopics: string[] = [];
  let checksTotal = 0;
  let checksPassed = 0;
  let categoriesIdentified = 0;
  let categoriesRemediated = 0;
  for (const tr of taskResults) {
    const ev: any = tr.evaluation;
    if (!ev) continue;
    const fb = ev.feedback || {};
    strengths.push(...(fb.strengths || []));
    weaknesses.push(...(fb.weaknesses || []));
    improvementSuggestions.push(...(fb.improvementSuggestions || []));
    recommendedTopics.push(...(fb.recommendedTopics || []));
    const checks = ev.securityCheckResults || [];
    checksTotal += checks.length;
    checksPassed += checks.filter((c: any) => c.passed).length;
    if (ev.findingsResult?.categoryMatched) categoriesIdentified += 1;
    if (checks.length > 0 && checks.every((c: any) => c.passed)) categoriesRemediated += 1;
  }
  const lastEval: any = evaluations.length > 0 ? (evaluations as any[])[(evaluations as any[]).length - 1] : null;

  return {
    attemptId: String(attempt._id),
    assessmentId: attempt.assessmentId,
    assessmentTitle: assessment.title || '',
    category: assessment.category || '',
    assessmentType: assessment.assessmentType || '',
    assessmentTypeLabel: assessment.assessmentTypeLabel || '',
    status: attempt.status,
    currentTask: currentOrder(attempt),
    taskStatuses: attempt.taskStatuses || {},
    score: attempt.score,
    maxMarks: assessment.totalMarks || attempt.maxMarks || 100,
    percentage: attempt.percentage,
    passed: attempt.percentage != null ? attempt.percentage >= Number(assessment.passingPercentage ?? 40) : null,
    timeTakenSeconds: attempt.timeSpentSeconds || 0,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    endTime: attempt.endTime,
    tasks: taskResults,
    summary: {
      vulnerabilitiesIdentified: categoriesIdentified,
      vulnerabilitiesRemediated: categoriesRemediated,
      securityChecksTotal: checksTotal,
      securityChecksPassed: checksPassed,
    },
    aiUsage: {
      count: attempt.aiUsage?.count || 0,
      limit: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      policy: assessment.aiAssistancePolicy?.mode || 'none',
      policyLabel: assessment.aiAssistancePolicy?.label || '',
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    feedback: {
      strengths: Array.from(new Set(strengths)).slice(0, 15),
      weaknesses: Array.from(new Set(weaknesses)).slice(0, 15),
      improvementSuggestions: Array.from(new Set(improvementSuggestions)).slice(0, 15),
      recommendedTopics: Array.from(new Set(recommendedTopics)).slice(0, 10),
    },
    aiFeedback: lastEval?.aiFeedback || { available: false, reason: 'No evaluation yet' },
    submissionHistory: (submissions as any[]).map((s) => ({
      id: String(s._id),
      taskOrder: s.taskOrder,
      taskId: s.taskId,
      submittedAt: s.submittedAt,
      evaluationStatus: s.evaluationStatus,
      score: s.evaluationResult?.totalScore ?? null,
      maxMarks: s.evaluationResult?.maxMarks ?? null,
      percentage: s.evaluationResult?.percentage ?? null,
      passed: s.evaluationResult?.passed ?? null,
      fileChanges: s.fileChanges,
      findingsCount: Array.isArray(s.findings) ? s.findings.length : 0,
    })),
    assessment: {
      title: assessment.title,
      category: assessment.category,
      categoryLabel: assessment.category,
      difficulty: assessment.difficulty,
      assessmentType: assessment.assessmentType,
      assessmentTypeLabel: assessment.assessmentTypeLabel,
      totalMarks: assessment.totalMarks,
      durationMinutes: assessment.durationMinutes,
    },
  };
}

export async function getHistory(userId: string, limit = 30): Promise<any> {
  await cleanupExpiredAttempts().catch(() => undefined);
  const attempts = await SecurityAttempt.find({ userId }).sort({ createdAt: -1 }).limit(Math.min(100, Math.max(1, Number(limit) || 30))).lean();
  return {
    attempts: (attempts as any[]).map((a) => ({
      attemptId: String(a._id),
      assessmentId: a.assessmentId,
      title: a.snapshot?.assessment?.title || '',
      category: a.snapshot?.assessment?.category || '',
      difficulty: a.snapshot?.assessment?.difficulty || '',
      assessmentTypeLabel: a.snapshot?.assessment?.assessmentTypeLabel || '',
      status: a.status,
      currentTask: a.currentTask || 1,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      endTime: a.endTime,
      score: a.score,
      maxMarks: a.snapshot?.assessment?.totalMarks || 100,
      percentage: a.percentage,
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
  const total = await SecurityAttempt.countDocuments(q);
  const attempts = await SecurityAttempt.find(q)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .select('-snapshot.evaluationSecrets')
    .lean();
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
  const attempt = await SecurityAttempt.findById(id).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const [evaluations, submissions] = await Promise.all([
    SecurityEvaluation.find({ attemptId: id }).sort({ taskOrder: 1 }).lean(),
    SecuritySubmission.find({ attemptId: id }).sort({ taskOrder: 1 }).select('_id taskId taskOrder submittedAt evaluationStatus fileChanges findings evaluationResult').lean(),
  ]);
  const snapshot: any = attempt.snapshot || {};
  const secrets: any[] = snapshot.evaluationSecrets?.tasks || [];
  return {
    attempt: { ...attempt, snapshot: { assessment: snapshot.assessment || null } },
    evaluations,
    submissions,
    hiddenConfigurationSummary: {
      tasks: secrets.map((s: any) => ({
        taskId: s.taskId,
        order: s.order,
        vulnerabilityCategory: s.vulnerabilityCategory,
        riskLevel: s.vulnerability?.riskLevel,
        rootCause: s.vulnerability?.rootCause,
        expectedRemediation: s.vulnerability?.expectedRemediation,
        affectedFiles: s.vulnerability?.affectedFiles || [],
        hiddenTests: (s.testCases || []).filter((t: any) => t.visibility === 'hidden').map((t: any) => ({ testName: t.testName, category: t.testCategory, expectedResult: t.expectedResult, marks: t.marks })),
      })),
    },
  };
}

export async function getAdminAnalytics(): Promise<any> {
  const [attempts, evaluations, assessments, tasks] = await Promise.all([
    SecurityAttempt.find({}).select('userId assessmentId status score percentage timeSpentSeconds currentTask snapshot.assessment.title snapshot.assessment.category snapshot.assessment.difficulty snapshot.assessment.supportedLanguages snapshot.assessment.assessmentType createdAt endTime').lean(),
    SecurityEvaluation.find({}).select('attemptId userId assessmentId taskOrder category securityCheckResults criterionScores totalScore maxMarks percentage passed codeQuality').lean(),
    SecurityAssessment.find({}).select('title category difficulty totalMarks status').lean(),
    SecurityTask.find({}).select('assessmentId programmingLanguage vulnerabilityCategory title').lean(),
  ]);
  const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const completed = (attempts as any[]).filter((a) => a.status === 'EVALUATED');
  const startedUsers = new Set((attempts as any[]).map((a) => a.userId));
  const completedUsers = new Set(completed.map((a) => a.userId));
  const scores = completed.map((a) => Number(a.score)).filter((n) => Number.isFinite(n));
  const durations = completed.map((a) => Number(a.timeSpentSeconds || 0)).filter((n) => Number.isFinite(n));

  const taskLanguage = new Map<string, string>((tasks as any[]).map((t) => [String(t._id), t.programmingLanguage || 'JavaScript']));
  const taskByAssessment = new Map<string, string>();
  for (const t of tasks as any[]) if (!taskByAssessment.has(String(t.assessmentId))) taskByAssessment.set(String(t.assessmentId), t.programmingLanguage || 'JavaScript');

  const categoryStats: Record<string, { category: string; attempts: number; completed: number; percentages: number[]; checkPassed: number; checkTotal: number }> = {};
  for (const a of attempts as any[]) {
    const cat = a.snapshot?.assessment?.category || 'unknown';
    if (!categoryStats[cat]) categoryStats[cat] = { category: cat, attempts: 0, completed: 0, percentages: [], checkPassed: 0, checkTotal: 0 };
    categoryStats[cat].attempts += 1;
    if (a.status === 'EVALUATED') {
      categoryStats[cat].completed += 1;
      if (typeof a.percentage === 'number') categoryStats[cat].percentages.push(a.percentage);
    }
  }
  for (const ev of evaluations as any[]) {
    const cat = ev.category || 'unknown';
    if (!categoryStats[cat]) categoryStats[cat] = { category: cat, attempts: 0, completed: 0, percentages: [], checkPassed: 0, checkTotal: 0 };
    for (const c of ev.securityCheckResults || []) {
      categoryStats[cat].checkTotal += 1;
      if (c.passed) categoryStats[cat].checkPassed += 1;
    }
  }

  const missedChecks: Record<string, { id: string; title: string; category: string; failed: number }> = {};
  const missedCriteria: Record<string, { key: string; label: string; failed: number; total: number }> = {};
  for (const ev of evaluations as any[]) {
    for (const c of ev.securityCheckResults || []) {
      if (c.passed) continue;
      const key = `${ev.category || 'unknown'}:${c.id}`;
      if (!missedChecks[key]) missedChecks[key] = { id: c.id, title: c.title || c.id, category: ev.category || 'unknown', failed: 0 };
      missedChecks[key].failed += 1;
    }
    for (const c of ev.criterionScores || []) {
      if (!missedCriteria[c.key]) missedCriteria[c.key] = { key: c.key, label: c.label || c.key, failed: 0, total: 0 };
      missedCriteria[c.key].total += 1;
      if (Number(c.ratio) < 0.5) missedCriteria[c.key].failed += 1;
    }
  }

  const byLanguage: Record<string, { language: string; attempts: number; completed: number; percentages: number[] }> = {};
  for (const a of attempts as any[]) {
    const language = (a.snapshot?.assessment?.supportedLanguages || [])[0] || taskByAssessment.get(a.assessmentId) || taskLanguage.get(a.assessmentId) || 'General';
    if (!byLanguage[language]) byLanguage[language] = { language, attempts: 0, completed: 0, percentages: [] };
    byLanguage[language].attempts += 1;
    if (a.status === 'EVALUATED') {
      byLanguage[language].completed += 1;
      if (typeof a.percentage === 'number') byLanguage[language].percentages.push(a.percentage);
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
      totalParticipants: startedUsers.size,
      participantsCompleted: completedUsers.size,
      totalAttempts: attempts.length,
      completedAttempts: completed.length,
      completionRate: attempts.length ? completed.length / attempts.length : null,
      averageScore: avg(scores),
      highestScore: scores.length ? Math.max(...scores) : null,
      lowestScore: scores.length ? Math.min(...scores) : null,
      averageCompletionTimeSeconds: avg(durations),
      publishedAssessments: (assessments as any[]).filter((a) => a.status === 'PUBLISHED').length,
      totalAssessments: assessments.length,
    },
    categoryPerformance: Object.values(categoryStats).map((c) => ({
      category: c.category,
      attempts: c.attempts,
      completed: c.completed,
      averagePercentage: avg(c.percentages),
      securityCheckPassRate: c.checkTotal > 0 ? c.checkPassed / c.checkTotal : null,
    })),
    mostMissedVulnerabilities: Object.values(missedChecks).sort((a, b) => b.failed - a.failed).slice(0, 15),
    commonSecurityMistakes: Object.values(missedCriteria).sort((a, b) => b.failed - a.failed).slice(0, 10).map((c) => ({
      criterion: c.key,
      label: c.label,
      failedEvaluations: c.failed,
      totalEvaluations: c.total,
    })),
    languagePerformance: Object.values(byLanguage).map((l) => ({
      language: l.language,
      attempts: l.attempts,
      completed: l.completed,
      averagePercentage: avg(l.percentages),
    })),
    userPerformance: Object.values(byUser).map((u) => ({
      userId: u.userId,
      attempts: u.attempts,
      completed: u.completed,
      bestScore: u.bestScore,
      averagePercentage: avg(u.percentages),
    })),
    attemptHistory: (attempts as any[])
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 50)
      .map((a) => ({
        attemptId: String(a._id),
        userId: a.userId,
        assessmentTitle: a.snapshot?.assessment?.title || a.assessmentId,
        category: a.snapshot?.assessment?.category || '',
        difficulty: a.snapshot?.assessment?.difficulty || '',
        status: a.status,
        score: a.score,
        percentage: a.percentage,
        startedAt: a.createdAt,
        endTime: a.endTime,
      })),
  };
}
