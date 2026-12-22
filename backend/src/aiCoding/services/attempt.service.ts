import { AICodingAssessment } from '../models/AICodingAssessment';
import { AICodingStage } from '../models/AICodingStage';
import { AICodingProjectTemplate } from '../models/AICodingProjectTemplate';
import { AICodingAttempt } from '../models/AICodingAttempt';
import { AICodingSubmission } from '../models/AICodingSubmission';
import { AICodingEvaluation } from '../models/AICodingEvaluation';
import { WorkspaceMetadata } from '../../featureDeployment/models/WorkspaceMetadata';
import { AC_DEFAULT_TEST_CONFIG, AC_LIMITS, AC_WORKSPACE_PROVIDER } from '../constants';
import { createHttpError, safeRelativePath, safeJson } from './utils';
import * as workspace from '../../featureDeployment/services/workspace.service';
import * as assessmentService from './assessment.service';
import * as evaluationService from './evaluation.service';
import * as aiAssistantService from './aiAssistant.service';

const evaluationLocks = new Set<string>();

function combinedHiddenTests(stage: any): Array<{ path: string; content: string }> {
  const byPath = new Map<string, { path: string; content: string }>();
  for (const t of stage.hiddenTests || []) byPath.set(t.path, { path: t.path, content: String(t.content ?? '') });
  for (const defect of stage.defects || []) {
    for (const t of defect.hiddenTests || []) byPath.set(t.path, { path: t.path, content: String(t.content ?? '') });
  }
  return Array.from(byPath.values());
}

function stageSecrets(stage: any, stageType: 'repair' | 'feature', testConfig: any, template: any): any {
  const stageTest = testConfig?.[stageType === 'repair' ? 'stage1' : 'stage2'] || {};
  return {
    marks: stage.marks,
    buildCommand: String(stageTest.buildCommand || testConfig?.buildCommand || template.buildCommand || 'npm run build'),
    testCommand: String(stageTest.testCommand || testConfig?.testCommand || template.testCommand || 'npm test'),
    hiddenTestCommand: String(stageTest.hiddenTestCommand || testConfig?.hiddenTestCommand || AC_DEFAULT_TEST_CONFIG.hiddenTestCommand),
    regressionTestCommand: String(stageTest.regressionTestCommand || testConfig?.regressionTestCommand || template.testCommand || 'npm test'),
    hiddenTests: combinedHiddenTests(stage),
    regressionTests: (stage.regressionTests || []).map((t: any) => ({ path: t.path, content: String(t.content ?? '') })),
    defects: stageType === 'repair'
      ? (stage.defects || []).map((d: any) => ({
          defectId: d.defectId,
          title: d.title,
          description: d.description,
          category: d.category,
          difficulty: d.difficulty,
          affectedFiles: d.affectedFiles || [],
          hiddenTestIds: d.hiddenTestIds || [d.defectId],
          marks: d.marks,
          requiredRegressionChecks: d.requiredRegressionChecks || [],
        }))
      : [],
    requirements: stageType === 'feature'
      ? (stage.requirements || []).map((r: any) => ({
          requirementId: r.requirementId,
          title: r.title,
          description: r.description,
          category: r.category,
          mandatory: r.mandatory !== false,
          weight: r.weight,
          validationCriteria: r.validationCriteria,
          testIds: r.testIds || [r.requirementId],
        }))
      : [],
    evaluationConfiguration: {
      criteria: stage.evaluationConfiguration?.criteria || [],
      weights: stage.evaluationConfiguration?.weights || {},
      passingPercentage: stage.evaluationConfiguration?.passingPercentage ?? 40,
      aiFeedbackEnabled: stage.evaluationConfiguration?.aiFeedbackEnabled !== false,
    },
  };
}

function timeRemaining(attempt: any): number {
  return Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
}

function stageTimeLimit(attempt: any, stageNumber = attempt.currentStage): number {
  const stage = (attempt.snapshot?.assessment?.stages || []).find((s: any) => (s.stageType === 'repair' ? 1 : 2) === Number(stageNumber));
  return (Number(stage?.durationMinutes) || 90) * 60;
}

export function publicAttemptView(attempt: any, extra: any = {}): any {
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const template = snapshot.template || {};
  return {
    id: String(attempt._id),
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
    attemptNumber: attempt.attemptNumber,
    workspaceId: attempt.workspaceId,
    currentStage: attempt.currentStage,
    stageStatuses: attempt.stageStatuses,
    status: attempt.status,
    technologyStack: attempt.technologyStack,
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    endTime: attempt.endTime,
    expiresAt: attempt.expiresAt,
    stageDeadlines: attempt.stageDeadlines || {},
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: timeRemaining(attempt),
    timeLimitSeconds: stageTimeLimit(attempt),
    timeSpentSeconds: attempt.timeSpentSeconds || 0,
    maxMarks: assessment.totalMarks || 100,
    score: attempt.score,
    percentage: attempt.percentage,
    runCount: attempt.runCount || 0,
    commandCount: attempt.commandCount || 0,
    evaluationId: attempt.evaluationId,
    stageScores: attempt.stageScores,
    aiUsage: {
      count: attempt.aiUsage?.count || 0,
      limit: assessment.aiAssistancePolicy?.maxRequests ?? 0,
      recordUsage: assessment.aiAssistancePolicy?.recordUsage !== false,
    },
    instructionsAcceptedAt: attempt.instructionsAcceptedAt,
    assessment,
    ...extra,
    template: {
      name: template.name,
      technologyStack: template.technologyStack || [],
      buildCommand: template.buildCommand,
      testCommand: template.testCommand,
      previewCommand: template.previewCommand,
      startCommand: template.startCommand,
      allowedCommands: template.allowedCommands || [],
      fileCount: (template.files || []).length,
      allowReset: assessment.allowReset === true,
    },
  };
}

function canEditAttempt(attempt: any): boolean {
  if (!attempt) return false;
  if (attempt.status !== 'IN_PROGRESS') return false;
  const stageStatus = attempt.stageStatuses?.[String(attempt.currentStage)] ?? attempt.stageStatuses?.[attempt.currentStage];
  if (stageStatus !== 'IN_PROGRESS') return false;
  return new Date(attempt.expiresAt).getTime() > Date.now();
}

function assertEditable(attempt: any): void {
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is no longer editable');
  const stageStatus = attempt.stageStatuses?.[String(attempt.currentStage)] ?? attempt.stageStatuses?.[attempt.currentStage];
  if (stageStatus === 'AWAITING_APPROVAL') throw createHttpError(403, 'Stage 2 is awaiting administrator approval');
  if (stageStatus !== 'IN_PROGRESS') throw createHttpError(409, 'Current stage is not editable');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');
}

async function getOwnedAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await AICodingAttempt.findOne({ _id: attemptId, userId });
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
    : (attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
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

async function cleanupExpiredAttempts(): Promise<void> {
  const expired = await AICodingAttempt.find({ status: 'IN_PROGRESS', expiresAt: { $lt: new Date() } }).limit(20);
  for (const attempt of expired) {
    const stageStatus = attempt.stageStatuses?.[String(attempt.currentStage)] ?? attempt.stageStatuses?.[attempt.currentStage];
    if (stageStatus === 'AWAITING_APPROVAL') continue;
    attempt.status = 'ABANDONED';
    attempt.endTime = new Date();
    await attempt.save();
    await workspace.destroyWorkspace(attempt.workspaceId).catch(() => undefined);
    await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'EXPIRED', cleanupStatus: 'completed' } }).catch(() => undefined);
  }
}

export async function startAttempt(userId: string, payload: any): Promise<any> {
  if (payload?.acceptInstructions !== true) throw createHttpError(400, 'You must read and accept the instructions before starting.');
  const assessmentId = String(payload?.assessmentId ?? '').trim();
  if (!assessmentId) throw createHttpError(400, 'assessmentId is required');
  const assessment: any = await AICodingAssessment.findById(assessmentId).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const now = new Date();
  if (assessment.availability?.availableFrom && new Date(assessment.availability.availableFrom) > now) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availability?.availableUntil && new Date(assessment.availability.availableUntil) < now) throw createHttpError(403, 'Assessment is no longer available');
  const template: any = await AICodingProjectTemplate.findById(assessment.projectTemplateId).lean();
  if (!template) throw createHttpError(404, 'Project template not found');
  const stages: any[] = await AICodingStage.find({ assessmentId }).sort({ order: 1 }).lean();
  if (stages.length === 0) throw createHttpError(400, 'Assessment has no configured stages');

  await cleanupExpiredAttempts();
  const existing = await AICodingAttempt.findOne({ userId, assessmentId, status: 'IN_PROGRESS' }).sort({ createdAt: -1 });
  if (existing) {
    return { attempt: publicAttemptView(existing.toObject()), resumed: true };
  }
  const count = await AICodingAttempt.countDocuments({ userId, assessmentId, status: { $ne: 'ABANDONED' } });
  if (count >= (assessment.attemptLimit || 5)) throw createHttpError(403, 'Attempt limit reached for this assessment');

  const files = (template.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
  const workspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(workspaceId, files);

  const stage1 = stages.find((s: any) => s.stageType === 'repair') || stages[0];
  const stage2 = stages.find((s: any) => s.stageType === 'feature');
  const durationMinutes = Number(stage1.durationMinutes) || 90;
  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
  const testConfig = assessment.testConfiguration || {};
  const sanitizedAssessment: any = assessmentService.sanitizeAssessmentForCandidate(assessment, stages);

  const secretStage = (stage: any, type: 'repair' | 'feature') => stage ? stageSecrets(stage, type, testConfig, template) : null;

  const doc = await AICodingAttempt.create({
    userId,
    assessmentId,
    assessmentVersion: assessment.version || 1,
    templateId: String(template._id),
    templateVersion: template.version || 1,
    attemptNumber: count + 1,
    workspaceId,
    currentStage: 1,
    stageStatuses: { 1: 'IN_PROGRESS', 2: assessment.stage2Enabled ? 'LOCKED' : 'LOCKED' },
    status: 'IN_PROGRESS',
    technologyStack: template.technologyStack || assessment.technologyStack || [],
    files: files.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })),
    startedAt: new Date(),
    lastSavedAt: new Date(),
    expiresAt,
    stageDeadlines: { 1: expiresAt, 2: null },
    instructionsAcceptedAt: new Date(),
    snapshot: {
      assessment: {
        ...sanitizedAssessment,
        stage1Marks: assessment.stage1Marks,
        stage2Marks: assessment.stage2Marks,
        stage2Enabled: assessment.stage2Enabled,
        stage1MarksConfigured: true,
        aiFeedbackEnabled: assessment.evaluationConfiguration?.aiFeedbackEnabled !== false,
      },
      template: {
        name: template.name,
        technologyStack: template.technologyStack || [],
        files,
        buildCommand: template.buildCommand,
        testCommand: template.testCommand,
        previewCommand: template.previewCommand,
        startCommand: template.startCommand,
        allowedCommands: template.allowedCommands || AC_DEFAULT_TEST_CONFIG.allowedCommands,
        dependencyConfig: template.dependencyConfiguration || template.dependencyConfig || { installPolicy: 'locked' },
        dependencyConfiguration: template.dependencyConfiguration || {},
        environmentConfiguration: template.environmentConfiguration || {},
        databaseRequirements: template.databaseRequirements || {},
      },
      // Never returned by publicAttemptView. Used only by the server-side evaluator.
      evaluationSecrets: {
        stage1: secretStage(stage1, 'repair'),
        stage2: assessment.stage2Enabled && stage2 ? secretStage(stage2, 'feature') : null,
        testConfig,
        transitionMode: stage1.transitionConfiguration?.mode || 'after_evaluation',
      },
    },
  });

  await WorkspaceMetadata.create({
    workspaceId,
    attemptId: String(doc._id),
    userId,
    provider: AC_WORKSPACE_PROVIDER,
    status: 'ACTIVE',
    rootPath: workspace.workspaceDir(workspaceId),
    limits: {},
    expiresAt,
    cleanupStatus: 'pending',
    lastActivityAt: new Date(),
  });

  return { attempt: publicAttemptView(doc.toObject()), resumed: false };
}

export async function getAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const submissions = await AICodingSubmission.find({ attemptId, userId }).sort({ stage: 1 }).select('_id stage stageType submittedAt evaluationStatus timeSpentSeconds fileChanges').lean();
  return { attempt: publicAttemptView(attempt.toObject()), submissions };
}

export async function getStageAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const stages: any[] = assessment.stages || [];
  const stage1 = stages.find((s: any) => s.stageType === 'repair') || null;
  const stage2 = stages.find((s: any) => s.stageType === 'feature') || null;
  const activeType = attempt.currentStage === 2 ? 'feature' : 'repair';
  const activeStage = activeType === 'repair' ? stage1 : stage2;
  const transitionMode = snapshot.evaluationSecrets?.transitionMode || 'after_evaluation';
  const awaitingApproval = (attempt.stageStatuses?.['2'] ?? attempt.stageStatuses?.[2]) === 'AWAITING_APPROVAL';
  return {
    attempt: publicAttemptView(attempt.toObject()),
    activeStage,
    stage1,
    stage2,
    stage2Enabled: assessment.stage2Enabled !== false,
    awaitingApproval,
    transition: {
      mode: transitionMode,
      stage2Status: attempt.stageStatuses?.['2'] ?? attempt.stageStatuses?.[2] ?? 'LOCKED',
      unlocked: attempt.currentStage === 2 || (attempt.stageStatuses?.['2'] ?? attempt.stageStatuses?.[2]) === 'IN_PROGRESS',
    },
  };
}

export async function workspaceStart(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not active');
  await ensureWorkspace(attempt);
  const files = await workspace.listWorkspaceFiles(attempt.workspaceId);
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return { workspaceId: attempt.workspaceId, status: 'ACTIVE', files };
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
  const existing = (attempt.files || []).find((f: any) => f.path === fromPath);
  if (existing) {
    // Write the new path, then remove the old one (rename may target a directory).
    await workspace.renameWorkspaceFile(attempt.workspaceId, fromPath, toPath);
    const renamed: Array<{ path: string; content: string }> = [];
    const removed: string[] = [];
    for (const f of attempt.files || []) {
      if (f.path === fromPath) { renamed.push({ path: toPath, content: f.content }); removed.push(fromPath); }
      else if (f.path.startsWith(`${fromPath}/`)) { renamed.push({ path: `${toPath}${f.path.slice(fromPath.length)}`, content: f.content }); removed.push(f.path); }
    }
    await updateAttemptFiles(attempt, renamed, removed);
    attempt.lastSavedAt = new Date();
    await attempt.save();
  } else {
    await workspace.renameWorkspaceFile(attempt.workspaceId, fromPath, toPath);
  }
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
  if (attempt.snapshot?.assessment?.allowReset !== true) throw createHttpError(403, 'Project reset is not permitted for this assessment');
  let restoreFiles: Array<{ path: string; content: string }>;
  if (attempt.currentStage === 2) {
    const stage1Submission: any = await AICodingSubmission.findOne({ attemptId, stage: 1 }).select('files').lean();
    restoreFiles = (stage1Submission?.files || attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
  } else {
    restoreFiles = (attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
  }
  await workspace.destroyWorkspace(attempt.workspaceId);
  await workspace.createWorkspace(attempt.workspaceId, restoreFiles);
  attempt.files = restoreFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return { reset: true, stage: attempt.currentStage, files: restoreFiles.map((f) => f.path) };
}

async function runShell(attempt: any, commandString: string, timeoutMs = 120000) {
  const template = attempt.snapshot?.template || {};
  const allowed = template.allowedCommands || [];
  const installPolicy = template.dependencyConfig?.installPolicy || 'locked';
  return workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, timeoutMs, installPolicy);
}

export async function runAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const template = attempt.snapshot?.template || {};
  const target = String(payload?.target || (payload?.command ? 'command' : 'build'));
  if (target === 'command') {
    const commandString = String(payload?.command || '').trim();
    if (!commandString) throw createHttpError(400, 'command is required');
    if ((attempt.commandCount || 0) >= AC_LIMITS.maxTerminalCommandsPerAttempt) throw createHttpError(429, 'Command limit reached for this attempt');
    attempt.commandCount = (attempt.commandCount || 0) + 1;
    await attempt.save();
    const result = await runShell(attempt, commandString, Number(payload?.timeoutMs) || 120000);
    await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
    return { target: 'command', result };
  }
  if (target === 'test') {
    return testAttempt(userId, attemptId);
  }
  const result = await runShell(attempt, String(template.buildCommand || 'npm run build'), 300000);
  attempt.runCount = (attempt.runCount || 0) + 1;
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return { target: 'build', build: result };
}

export async function testAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const template = attempt.snapshot?.template || {};
  const stageSecret = attempt.snapshot?.evaluationSecrets?.[attempt.currentStage === 2 ? 'stage2' : 'stage1'] || {};
  const commandString = String(stageSecret.testCommand || template.testCommand || 'npm test');
  const result = await runShell(attempt, commandString, 300000);
  attempt.runCount = (attempt.runCount || 0) + 1;
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } }).catch(() => undefined);
  return { test: result };
}

export async function previewAttempt(userId: string, attemptId: string, action: 'start' | 'stop'): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  await ensureWorkspace(attempt);
  const template = attempt.snapshot?.template || {};
  if (action === 'stop') {
    const stopped = workspace.stopPreview(attempt.workspaceId);
    return { stopped };
  }
  const installPolicy = template.dependencyConfig?.installPolicy || 'locked';
  const result = await workspace.startPreview(
    attempt.workspaceId,
    String(template.previewCommand || template.startCommand || ''),
    template.allowedCommands || [],
    installPolicy,
  );
  if (result.started && result.token) {
    return { ...result, previewPath: `/api/ai-coding/preview/${result.token}/` };
  }
  return result;
}

export async function getPreviewLogs(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const session = workspace.getPreviewForWorkspace(attempt.workspaceId);
  return { running: Boolean(session), logs: workspace.getPreviewLogs(attempt.workspaceId) };
}

function sanitizeEvaluationForCandidate(evaluation: any): any {
  if (!evaluation) return null;
  const hidden = evaluation.hiddenTestResults || {};
  const regression = evaluation.regressionResults || {};
  return {
    stage: evaluation.stage,
    stageType: evaluation.stageType,
    evaluationVersion: evaluation.evaluationVersion,
    buildResults: evaluation.buildResults,
    visibleTestResults: evaluation.visibleTestResults,
    hiddenTestResults: {
      configured: Boolean(hidden.configured),
      passed: Boolean(hidden.passed),
      exitCode: hidden.exitCode,
      durationMs: hidden.durationMs,
      timedOut: hidden.timedOut,
      testsPassed: hidden.testsPassed || 0,
      testsFailed: hidden.testsFailed || 0,
      passRate: hidden.passRate || 0,
      // Test implementations and raw hidden output are never returned.
      markers: (hidden.markers || []).map((m: any) => ({ id: m.id, status: m.status })),
    },
    regressionResults: {
      configured: regression.configured,
      passed: regression.passed,
      exitCode: regression.exitCode,
      durationMs: regression.durationMs,
      timedOut: regression.timedOut,
      stdout: String(regression.stdout || '').slice(0, 8000),
      stderr: String(regression.stderr || '').slice(0, 8000),
      preservedStage1Defects: regression.preservedStage1Defects,
      stage1Regression: regression.stage1Regression || null,
    },
    defectResults: evaluation.defectResults || [],
    acceptanceResults: evaluation.acceptanceResults || [],
    criterionScores: evaluation.criterionScores || [],
    categoryScores: evaluation.categoryScores || [],
    totalScore: evaluation.totalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    codeQuality: evaluation.codeQuality,
    performance: evaluation.performance,
    feedback: evaluation.feedback,
    aiFeedback: evaluation.aiFeedback,
    distinctions: evaluation.distinctions,
    fileChanges: evaluation.fileChanges,
    evaluatedAt: evaluation.evaluatedAt,
  };
}

async function unlockStage2(attempt: any, approvedBy = ''): Promise<void> {
  const snapshot = attempt.snapshot || {};
  const stage2 = (snapshot.assessment?.stages || []).find((s: any) => s.stageType === 'feature');
  const duration = Number(stage2?.durationMinutes) || 90;
  const expiresAt = new Date(Date.now() + duration * 60 * 1000);
  const statuses: any = { ...(attempt.stageStatuses || {}) };
  statuses['1'] = 'EVALUATED';
  statuses['2'] = 'IN_PROGRESS';
  attempt.stageStatuses = statuses;
  attempt.currentStage = 2;
  attempt.expiresAt = expiresAt;
  attempt.stageDeadlines = { ...(attempt.stageDeadlines || {}), 2: expiresAt };
  if (approvedBy) {
    attempt.snapshot = {
      ...snapshot,
      transitionApprovals: [...(snapshot.transitionApprovals || []), { approvedBy, at: new Date().toISOString() }],
    };
  }
  await attempt.save();
}

async function finalizeAttempt(attempt: any, evaluation: any): Promise<void> {
  const s1: any = attempt.stageScores?.['1'] ?? attempt.stageScores?.[1] ?? { score: null, maxMarks: null };
  const s2: any = attempt.stageScores?.['2'] ?? attempt.stageScores?.[2] ?? { score: null, maxMarks: null };
  const score = evalTotal(Number(s1.score || 0) + Number(s2.score || 0));
  const totalMarks = Number(attempt.snapshot?.assessment?.totalMarks || 100);
  attempt.status = 'EVALUATED';
  attempt.submittedAt = attempt.submittedAt || new Date();
  attempt.endTime = new Date();
  attempt.score = score;
  attempt.percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
  if (evaluation) attempt.evaluationId = String(evaluation._id || evaluation.attemptId || '');
  const statuses: any = { ...(attempt.stageStatuses || {}) };
  for (const key of Object.keys(statuses)) {
    if (statuses[key] === 'IN_PROGRESS' || statuses[key] === 'SUBMITTED' || statuses[key] === 'LOCKED') statuses[key] = 'EVALUATED';
  }
  attempt.stageStatuses = statuses;
  attempt.timeSpentSeconds = Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'STOPPED', cleanupStatus: 'completed' } }).catch(() => undefined);
  await workspace.destroyWorkspace(attempt.workspaceId).catch(() => undefined);
}

function evalTotal(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export async function submitStage(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status === 'EVALUATED') {
    return { attempt: publicAttemptView(attempt.toObject()), final: true, alreadyEvaluated: true, result: await getResult(userId, attemptId) };
  }
  const stage = attempt.currentStage === 2 ? 2 : 1;
  const stageStatusKey = String(stage);
  const currentStatus = attempt.stageStatuses?.[stageStatusKey] ?? attempt.stageStatuses?.[stage as any];

  // Idempotent duplicate submission: return the existing evaluated result.
  if (currentStatus === 'EVALUATED' || currentStatus === 'SUBMITTED') {
    const existingEval: any = await AICodingEvaluation.findOne({ attemptId, stage }).lean();
    if (existingEval && attempt.status === 'EVALUATED') {
      return { attempt: publicAttemptView(attempt.toObject()), final: true, alreadyEvaluated: true, result: await getResult(userId, attemptId) };
    }
    if (existingEval) {
      return { attempt: publicAttemptView(attempt.toObject()), stage, evaluation: sanitizeEvaluationForCandidate(existingEval), transition: await transitionInfo(attempt), alreadyEvaluated: true };
    }
    throw createHttpError(409, 'Stage submission is already being evaluated. Retry shortly.');
  }
  if (currentStatus === 'AWAITING_APPROVAL') throw createHttpError(403, 'Stage 2 is awaiting administrator approval');
  if (currentStatus !== 'IN_PROGRESS') throw createHttpError(409, 'Current stage cannot be submitted');
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) throw createHttpError(410, 'Attempt has expired');

  const lockKey = `${attemptId}:${stage}`;
  if (evaluationLocks.has(lockKey)) throw createHttpError(409, 'Submission is already being evaluated. Retry shortly.');
  evaluationLocks.add(lockKey);

  try {
    await ensureWorkspace(attempt);
    if (Array.isArray(payload?.files)) {
      for (const f of payload.files) {
        const rel = safeRelativePath(String(f?.path || ''));
        const content = String(f?.content ?? '');
        await workspace.writeWorkspaceFile(attempt.workspaceId, rel, content);
      }
    }
    const submittedFiles = await workspace.snapshotWorkspaceFiles(attempt.workspaceId);
    const previousSubmission: any = stage === 2 ? await AICodingSubmission.findOne({ attemptId, stage: 1 }).lean() : null;
    const previousEvaluation: any = stage === 2 ? await AICodingEvaluation.findOne({ attemptId, stage: 1 }).lean() : null;
    const templateFiles = (attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
    const referenceBaseline = stage === 2 ? (previousSubmission?.files || templateFiles) : templateFiles;
    const diff = evaluationService.diffSummary(referenceBaseline, submittedFiles);

    const statuses: any = { ...(attempt.stageStatuses || {}) };
    statuses[stageStatusKey] = 'SUBMITTED';
    attempt.stageStatuses = statuses;
    attempt.files = submittedFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
    attempt.lastSavedAt = new Date();
    await attempt.save();

    const stageType: 'repair' | 'feature' = stage === 1 ? 'repair' : 'feature';
    const submissionDoc: any = await AICodingSubmission.findOneAndUpdate(
      { attemptId, stage },
      {
        $setOnInsert: {
          attemptId,
          userId,
          assessmentId: attempt.assessmentId,
          stage,
          stageType,
          projectSnapshotReference: `${attempt.workspaceId}:stage-${stage}:${new Date().toISOString()}`,
          files: submittedFiles,
          fileChanges: diff,
          submittedAt: new Date(),
          evaluationStatus: 'PENDING',
          idempotencyKey: String(payload?.idempotencyKey || `${attemptId}:${stage}`),
          timeSpentSeconds: Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    const evaluationResult = await evaluationService.evaluateStageSubmission({
      attempt: attempt.toObject(),
      stageNumber: stage,
      stageType,
      files: submittedFiles,
      previousStageEvaluation: previousEvaluation,
      previousStageFiles: previousSubmission?.files || [],
    });

    const evalDoc: any = await AICodingEvaluation.findOneAndUpdate(
      { attemptId, stage },
      {
        $set: {
          attemptId,
          submissionId: String(submissionDoc._id),
          userId,
          assessmentId: attempt.assessmentId,
          stage,
          stageType,
          evaluationVersion: evaluationResult.evaluationVersion,
          buildResults: evaluationResult.buildResults,
          visibleTestResults: evaluationResult.visibleTestResults,
          hiddenTestResults: evaluationResult.hiddenTestResults,
          regressionResults: evaluationResult.regressionResults,
          defectResults: evaluationResult.defectResults,
          acceptanceResults: evaluationResult.acceptanceResults,
          criterionScores: evaluationResult.criterionScores,
          categoryScores: evaluationResult.categoryScores,
          totalScore: evaluationResult.totalScore,
          maxMarks: evaluationResult.maxMarks,
          percentage: evaluationResult.percentage,
          passed: evaluationResult.passed,
          codeQuality: evaluationResult.codeQuality,
          performance: evaluationResult.performance,
          distinctions: evaluationResult.distinctions,
          feedback: evaluationResult.feedback,
          aiFeedback: evaluationResult.aiFeedback,
          evaluatedAt: new Date(),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    await AICodingSubmission.updateOne(
      { _id: submissionDoc._id },
      { $set: { evaluationStatus: 'COMPLETED', evaluationResult: { totalScore: evaluationResult.totalScore, maxMarks: evaluationResult.maxMarks, percentage: evaluationResult.percentage, passed: evaluationResult.passed } } },
    );

    const stageScores: any = { ...(attempt.stageScores || {}) };
    stageScores[stageStatusKey] = {
      score: evaluationResult.totalScore,
      maxMarks: evaluationResult.maxMarks,
      percentage: evaluationResult.percentage,
      evaluationId: String(evalDoc._id),
    };
    attempt.stageScores = stageScores;
    attempt.submittedAt = attempt.submittedAt || new Date();

    const snapshot = attempt.snapshot || {};
    if (stage === 1) {
      statuses[stageStatusKey] = 'EVALUATED';
      attempt.stageStatuses = statuses;
      if (snapshot.assessment?.stage2Enabled) {
        const mode = snapshot.evaluationSecrets?.transitionMode || 'after_evaluation';
        if (mode === 'manual_approval') {
          statuses['2'] = 'AWAITING_APPROVAL';
          attempt.stageStatuses = statuses;
          await attempt.save();
          return {
            attempt: publicAttemptView(attempt.toObject()),
            stage,
            final: false,
            awaitingApproval: true,
            evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
            transition: await transitionInfo(attempt),
          };
        }
        await unlockStage2(attempt, '');
        return {
          attempt: publicAttemptView(attempt.toObject()),
          stage,
          final: false,
          stage2Unlocked: true,
          evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
          transition: await transitionInfo(attempt),
        };
      }
      await attempt.save();
      await finalizeAttempt(attempt, evalDoc);
      return {
        attempt: publicAttemptView(attempt.toObject()),
        stage,
        final: true,
        evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
        transition: await transitionInfo(attempt),
        result: await getResult(userId, attemptId),
      };
    }

    statuses[stageStatusKey] = 'EVALUATED';
    attempt.stageStatuses = statuses;
    await attempt.save();
    await finalizeAttempt(attempt, evalDoc);
    return {
      attempt: publicAttemptView(attempt.toObject()),
      stage,
      final: true,
      evaluation: sanitizeEvaluationForCandidate(evalDoc.toObject()),
      transition: await transitionInfo(attempt),
      result: await getResult(userId, attemptId),
    };
  } finally {
    evaluationLocks.delete(lockKey);
  }
}

async function transitionInfo(attempt: any): Promise<any> {
  const snapshot = attempt.snapshot || {};
  const stage2Status = attempt.stageStatuses?.['2'] ?? attempt.stageStatuses?.[2] ?? 'LOCKED';
  return {
    mode: snapshot.evaluationSecrets?.transitionMode || 'after_evaluation',
    currentStage: attempt.currentStage,
    stage2Enabled: snapshot.assessment?.stage2Enabled !== false,
    stage2Status,
    stage2Unlocked: stage2Status === 'IN_PROGRESS',
    awaitingApproval: stage2Status === 'AWAITING_APPROVAL',
    attemptStatus: attempt.status,
    expiresAt: attempt.expiresAt,
  };
}

export async function transitionAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const info = await transitionInfo(attempt);
  const stage2Status = info.stage2Status;
  if (attempt.status === 'EVALUATED') {
    return { ...info, final: true, message: 'Assessment completed. View your result.' };
  }
  if (stage2Status === 'AWAITING_APPROVAL') {
    throw createHttpError(403, 'Stage 2 is locked until an administrator approves the transition.');
  }
  if (stage2Status === 'IN_PROGRESS' && attempt.currentStage === 2) {
    await ensureWorkspace(attempt);
    return { ...info, stage2Unlocked: true, message: 'Stage 2 is active.' };
  }
  if (stage2Status === 'EVALUATED') {
    return { ...info, final: true, message: 'All stages are complete.' };
  }
  if (attempt.currentStage === 1) {
    const stage1Status = attempt.stageStatuses?.['1'] ?? attempt.stageStatuses?.[1];
    return { ...info, message: stage1Status === 'IN_PROGRESS' ? 'Submit Stage 1 before requesting Stage 2.' : 'Stage 2 is not unlocked yet.' };
  }
  return info;
}

export async function approveStageTransition(attemptId: string, adminId: string): Promise<any> {
  const attempt = await AICodingAttempt.findById(attemptId);
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const stage2Status = attempt.stageStatuses?.['2'] ?? attempt.stageStatuses?.[2];
  if (stage2Status !== 'AWAITING_APPROVAL') throw createHttpError(409, 'Attempt is not awaiting Stage 2 approval');
  if (!attempt.snapshot?.evaluationSecrets?.stage2) throw createHttpError(400, 'Stage 2 is not configured for this assessment');
  await unlockStage2(attempt, adminId);
  return { attemptId, currentStage: attempt.currentStage, stageStatuses: attempt.stageStatuses, expiresAt: attempt.expiresAt };
}

export async function requestAiAssistance(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  assertEditable(attempt);
  const result = await aiAssistantService.requestAiAssistance({
    userId,
    attempt: attempt.toObject(),
    payload,
    recordUsage: async (type: string) => {
      await AICodingAttempt.updateOne(
        { _id: attemptId },
        {
          $inc: { 'aiUsage.count': 1 },
          $set: { 'aiUsage.lastUsedAt': new Date() },
          $push: { 'aiUsage.requests': { $each: [{ type, at: new Date() }], $slice: -100 } },
        },
      );
    },
  });
  return result;
}

export async function getResult(userId: string, attemptId: string): Promise<any> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const [submissions, evaluations] = await Promise.all([
    AICodingSubmission.find({ attemptId, userId }).sort({ stage: 1 }).select('_id stage stageType submittedAt evaluationStatus timeSpentSeconds fileChanges evaluationResult').lean(),
    AICodingEvaluation.find({ attemptId, userId }).sort({ stage: 1 }).lean(),
  ]);
  const snapshot = attempt.snapshot || {};
  const assessment = snapshot.assessment || {};
  const evalByStage = new Map<number, any>((evaluations as any[]).map((e) => [e.stage, e]));
  const stageMeta = (assessment.stages || []);
  const stages = [1, 2]
    .map((stageNumber) => {
      const meta = stageMeta.find((s: any) => (s.stageType === 'repair' ? 1 : 2) === stageNumber);
      if (!meta && !evalByStage.get(stageNumber)) return null;
      const ev = evalByStage.get(stageNumber);
      const scoreEntry = attempt.stageScores?.[String(stageNumber)] ?? attempt.stageScores?.[stageNumber];
      return {
        stage: stageNumber,
        stageType: meta?.stageType || (stageNumber === 1 ? 'repair' : 'feature'),
        title: meta?.title || (stageNumber === 1 ? 'Stage 1: Project Repair and Debugging' : 'Stage 2: New Feature Implementation'),
        marks: scoreEntry?.maxMarks ?? meta?.marks ?? 0,
        score: scoreEntry?.score ?? (ev ? ev.totalScore : null),
        maxMarks: scoreEntry?.maxMarks ?? (ev ? ev.maxMarks : meta?.marks ?? 0),
        percentage: scoreEntry?.percentage ?? (ev ? ev.percentage : null),
        status: attempt.stageStatuses?.[String(stageNumber)] ?? attempt.stageStatuses?.[stageNumber] ?? 'LOCKED',
        evaluation: sanitizeEvaluationForCandidate(ev),
      };
    })
    .filter(Boolean);

  const lastEval: any = evalByStage.get(2) || evalByStage.get(1);
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const improvementSuggestions: string[] = [];
  for (const st of stages as any[]) {
    const fb = st.evaluation?.feedback;
    if (fb) {
      strengths.push(...(fb.strengths || []));
      weaknesses.push(...(fb.weaknesses || []));
      improvementSuggestions.push(...(fb.improvementSuggestions || []));
    }
  }
  const stage2SecretsDefects = snapshot.evaluationSecrets?.stage1?.defects || [];
  let distinctions = evalByStage.get(2)?.distinctions || null;
  if (!distinctions && attempt.currentStage === 1 && evalByStage.get(1)?.defectResults) {
    distinctions = { unrepairedDefects: (evalByStage.get(1).defectResults || []).filter((d: any) => !d.passed).map((d: any) => ({ defectId: d.defectId, title: d.title, category: d.category })) };
  }

  return {
    attemptId: String(attempt._id),
    assessmentId: attempt.assessmentId,
    assessmentTitle: assessment.title || '',
    status: attempt.status,
    currentStage: attempt.currentStage,
    stageStatuses: attempt.stageStatuses,
    score: attempt.score,
    maxMarks: assessment.totalMarks || 100,
    percentage: attempt.percentage,
    passed: attempt.percentage != null ? attempt.percentage >= 40 : null,
    timeTakenSeconds: attempt.timeSpentSeconds || 0,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    endTime: attempt.endTime,
    stages,
    distinctions,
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
    },
    aiFeedback: lastEval?.aiFeedback || { available: false, reason: 'No evaluation yet' },
    submissionHistory: (submissions as any[]).map((s) => ({
      id: String(s._id),
      stage: s.stage,
      stageType: s.stageType,
      submittedAt: s.submittedAt,
      evaluationStatus: s.evaluationStatus,
      score: s.evaluationResult?.totalScore ?? null,
      maxMarks: s.evaluationResult?.maxMarks ?? null,
      percentage: s.evaluationResult?.percentage ?? null,
      passed: s.evaluationResult?.passed ?? null,
      fileChanges: s.fileChanges,
    })),
    assessment: {
      title: assessment.title,
      difficulty: assessment.difficulty,
      technologyStack: assessment.technologyStack || [],
      totalMarks: assessment.totalMarks,
      totalDuration: assessment.totalDuration,
    },
  };
}

export async function getHistory(userId: string, limit = 30): Promise<any> {
  await cleanupExpiredAttempts().catch(() => undefined);
  const attempts = await AICodingAttempt.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
  return {
    attempts: (attempts as any[]).map((a) => ({
      attemptId: String(a._id),
      assessmentId: a.assessmentId,
      title: a.snapshot?.assessment?.title || '',
      status: a.status,
      currentStage: a.currentStage,
      stageStatuses: a.stageStatuses,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      endTime: a.endTime,
      score: a.score,
      maxMarks: a.snapshot?.assessment?.totalMarks || 100,
      percentage: a.percentage,
      timeSpentSeconds: a.timeSpentSeconds || 0,
      stage1Score: a.stageScores?.['1']?.score ?? null,
      stage2Score: a.stageScores?.['2']?.score ?? null,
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
  const total = await AICodingAttempt.countDocuments(q);
  const attempts = await AICodingAttempt.find(q)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .select('-snapshot.evaluationSecrets')
    .lean();
  return {
    attempts: (attempts as any[]).map((a) => ({
      ...a,
      assessmentTitle: a.snapshot?.assessment?.title || a.assessmentId,
      snapshot: { assessment: a.snapshot?.assessment || null },
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getAdminAttempt(id: string): Promise<any> {
  const attempt = await AICodingAttempt.findById(id).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const [evaluations, submissions] = await Promise.all([
    AICodingEvaluation.find({ attemptId: id }).sort({ stage: 1 }).lean(),
    AICodingSubmission.find({ attemptId: id }).sort({ stage: 1 }).select('_id stage stageType submittedAt evaluationStatus fileChanges files').lean(),
  ]);
  const snapshot: any = attempt.snapshot || {};
  const attemptView = { ...attempt } as any;
  if (attemptView.snapshot) {
    delete attemptView.snapshot.evaluationSecrets;
  }
  return {
    attempt: attemptView,
    // Admins may inspect per-defect hidden summaries, but hidden test source stays protected in evaluation results.
    evaluations: (evaluations as any[]).map((e) => ({
      ...e,
      hiddenTestResults: e.hiddenTestResults ? { ...e.hiddenTestResults, stdout: undefined, stderr: undefined } : e.hiddenTestResults,
    })),
    submissions: (submissions as any[]).map((s) => ({ ...s, files: (s.files || []).map((f: any) => f.path) })),
    hiddenConfigurationSummary: {
      stage1Defects: (snapshot.evaluationSecrets?.stage1?.defects || []).map((d: any) => ({ defectId: d.defectId, title: d.title, category: d.category, marks: d.marks, hiddenTestIds: d.hiddenTestIds })),
      stage2Requirements: (snapshot.evaluationSecrets?.stage2?.requirements || []).map((r: any) => ({ requirementId: r.requirementId, title: r.title, category: r.category, testIds: r.testIds })),
      hiddenTestFiles: {
        stage1: (snapshot.evaluationSecrets?.stage1?.hiddenTests || []).map((t: any) => t.path),
        stage2: (snapshot.evaluationSecrets?.stage2?.hiddenTests || []).map((t: any) => t.path),
      },
    },
  };
}

export async function getAdminAnalytics(): Promise<any> {
  const [attempts, evaluations] = await Promise.all([
    AICodingAttempt.find({}).select('userId assessmentId status currentStage stageStatuses score percentage timeSpentSeconds technologyStack snapshot.assessment.title snapshot.assessment.difficulty stageScores createdAt endTime').lean(),
    AICodingEvaluation.find({}).select('attemptId userId assessmentId stage stageType defectResults acceptanceResults totalScore maxMarks percentage passed buildResults visibleTestResults hiddenTestResults regressionResults').lean(),
  ]);
  const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const completed = (attempts as any[]).filter((a) => a.status === 'EVALUATED');
  const startedUsers = new Set((attempts as any[]).map((a) => a.userId));
  const completedUsers = new Set(completed.map((a) => a.userId));
  const scores = completed.map((a) => Number(a.score)).filter((n) => Number.isFinite(n));
  const durations = completed.map((a) => Number(a.timeSpentSeconds || 0)).filter((n) => Number.isFinite(n));
  const stage1Evals = (evaluations as any[]).filter((e) => e.stage === 1);
  const stage2Evals = (evaluations as any[]).filter((e) => e.stage === 2);
  const stage1Completed = (attempts as any[]).filter((a) => (a.stageStatuses?.['1'] ?? a.stageStatuses?.[1]) === 'EVALUATED').length;
  const stage2Completed = (attempts as any[]).filter((a) => (a.stageStatuses?.['2'] ?? a.stageStatuses?.[2]) === 'EVALUATED').length;

  const defectMisses: Record<string, { defectId: string; title: string; failed: number }> = {};
  const requirementMisses: Record<string, { requirementId: string; title: string; failed: number }> = {};
  let visibleTotal = 0;
  let visiblePassed = 0;
  let hiddenTotal = 0;
  let hiddenPassed = 0;
  let regressionTotal = 0;
  let regressionPassed = 0;
  for (const ev of evaluations as any[]) {
    if (ev.visibleTestResults) { visibleTotal += 1; if (ev.visibleTestResults.exitCode === 0) visiblePassed += 1; }
    if (ev.hiddenTestResults?.configured) { hiddenTotal += 1; if (ev.hiddenTestResults.passed) hiddenPassed += 1; }
    if (ev.regressionResults?.configured) { regressionTotal += 1; if (ev.regressionResults.passed) regressionPassed += 1; }
    for (const r of ev.defectResults || []) {
      if (r.passed) continue;
      const key = String(r.defectId);
      if (!defectMisses[key]) defectMisses[key] = { defectId: key, title: r.title || key, failed: 0 };
      defectMisses[key].failed += 1;
    }
    for (const r of ev.acceptanceResults || []) {
      if (r.passed) continue;
      const key = String(r.requirementId);
      if (!requirementMisses[key]) requirementMisses[key] = { requirementId: key, title: r.title || key, failed: 0 };
      requirementMisses[key].failed += 1;
    }
  }

  const byTechnology: Record<string, { attempts: number; completed: number; percentages: number[] }> = {};
  for (const a of attempts as any[]) {
    const stack = (a.technologyStack || []).join(', ') || 'General';
    if (!byTechnology[stack]) byTechnology[stack] = { attempts: 0, completed: 0, percentages: [] };
    byTechnology[stack].attempts += 1;
    if (a.status === 'EVALUATED') {
      byTechnology[stack].completed += 1;
      if (typeof a.percentage === 'number') byTechnology[stack].percentages.push(a.percentage);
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
  const rate = (passed: number, total: number) => (total > 0 ? passed / total : null);

  return {
    totals: {
      totalParticipants: startedUsers.size,
      participantsCompleted: completedUsers.size,
      totalAttempts: attempts.length,
      startedAssessments: (attempts as any[]).length,
      completedAttempts: completed.length,
      completionRate: attempts.length ? completed.length / attempts.length : null,
      stage1Completed,
      stage2Completed,
      averageScore: avg(scores),
      highestScore: scores.length ? Math.max(...scores) : null,
      lowestScore: scores.length ? Math.min(...scores) : null,
      averageCompletionTimeSeconds: avg(durations),
    },
    stagePerformance: {
      stage1: {
        evaluations: stage1Evals.length,
        averagePercentage: avg(stage1Evals.map((e) => Number(e.percentage)).filter((n) => Number.isFinite(n))),
        passed: stage1Evals.filter((e) => e.passed).length,
      },
      stage2: {
        evaluations: stage2Evals.length,
        averagePercentage: avg(stage2Evals.map((e) => Number(e.percentage)).filter((n) => Number.isFinite(n))),
        passed: stage2Evals.filter((e) => e.passed).length,
      },
    },
    testPassRates: {
      visible: rate(visiblePassed, visibleTotal),
      hidden: rate(hiddenPassed, hiddenTotal),
      regression: rate(regressionPassed, regressionTotal),
    },
    mostFailedDefects: Object.values(defectMisses).sort((a, b) => b.failed - a.failed).slice(0, 10),
    mostFailedRequirements: Object.values(requirementMisses).sort((a, b) => b.failed - a.failed).slice(0, 10),
    technologyPerformance: Object.entries(byTechnology).map(([technology, v]) => ({
      technology,
      attempts: v.attempts,
      completed: v.completed,
      averagePercentage: avg(v.percentages),
    })),
    userPerformance: Object.values(byUser).map((u) => ({
      userId: u.userId,
      attempts: u.attempts,
      completed: u.completed,
      bestScore: u.bestScore,
      averagePercentage: avg(u.percentages),
    })),
  };
}
