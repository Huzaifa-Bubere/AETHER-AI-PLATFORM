import { FeatureDeploymentAssessment } from '../models/FeatureDeploymentAssessment';
import { FeatureDeploymentProjectTemplate } from '../models/FeatureDeploymentProjectTemplate';
import { FeatureDeploymentAttempt } from '../models/FeatureDeploymentAttempt';
import { FeatureDeploymentEvaluation } from '../models/FeatureDeploymentEvaluation';
import { WorkspaceMetadata } from '../models/WorkspaceMetadata';
import { FD_LIMITS } from '../constants';
import { createHttpError } from './utils';
import * as workspace from './workspace.service';
import { safeRelativePath } from './utils';
import * as assessmentService from './assessment.service';
import * as evaluationService from './evaluation.service';

function publicAttemptView(attempt: any): any {
  return {
    id: String(attempt._id),
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
    attemptNumber: attempt.attemptNumber,
    workspaceId: attempt.workspaceId,
    status: attempt.status,
    language: attempt.language,
    technologyStack: attempt.technologyStack,
    files: attempt.files,
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    expiresAt: attempt.expiresAt,
    serverTime: new Date().toISOString(),
    timeRemainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)),
    timeLimitSeconds: (attempt.snapshot?.durationMinutes || 180) * 60,
    timeSpentSeconds: attempt.timeSpentSeconds || 0,
    maxMarks: attempt.snapshot?.maxMarks || 100,
    score: attempt.score,
    percentage: attempt.percentage,
    runCount: attempt.runCount || 0,
    commandCount: attempt.commandCount || 0,
    evaluationId: attempt.evaluationId,
    assessment: attempt.snapshot?.assessment || null,
    template: attempt.snapshot?.template || null,
  };
}

export async function startAttempt(userId: string, assessmentId: string): Promise<any> {
  const assessment = await FeatureDeploymentAssessment.findById(assessmentId).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  const template = await FeatureDeploymentProjectTemplate.findById(assessment.templateId).lean();
  if (!template) throw createHttpError(404, 'Template not found');

  if (assessment.availableFrom && new Date(assessment.availableFrom) > new Date()) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availableUntil && new Date(assessment.availableUntil) < new Date()) throw createHttpError(403, 'Assessment is no longer available');

  const existing = await FeatureDeploymentAttempt.findOne({ userId, assessmentId, status: 'IN_PROGRESS' }).sort({ createdAt: -1 });
  if (existing) {
    return { attempt: publicAttemptView(existing.toObject ? existing.toObject() : existing), resumed: true };
  }

  const count = await FeatureDeploymentAttempt.countDocuments({ userId, assessmentId });
  if (count >= (assessment.maxAttempts || 5)) throw createHttpError(403, 'Attempt limit reached');

  const workspaceId = workspace.newWorkspaceId();
  const files = (template.files || []).map((f: any) => ({ path: f.path, content: f.content }));
  await workspace.createWorkspace(workspaceId, files);

  const attemptNumber = count + 1;
  const durationMinutes = assessment.durationMinutes || 180;
  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);

  const doc = await FeatureDeploymentAttempt.create({
    userId,
    assessmentId,
    assessmentVersion: assessment.version || 1,
    templateId: String(template._id),
    templateVersion: template.version || 1,
    attemptNumber,
    workspaceId,
    status: 'IN_PROGRESS',
    language: (template.technologyStack || []).includes('Python') ? 'python' : 'javascript',
    technologyStack: template.technologyStack || [],
    files: files.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })),
    startedAt: new Date(),
    lastSavedAt: new Date(),
    expiresAt,
    snapshot: {
      assessment: assessmentService.sanitizeAssessmentForCandidate({
        title: assessment.title,
        description: assessment.description,
        problemStatement: assessment.problemStatement,
        existingFunctionality: assessment.existingFunctionality,
        requiredFeature: assessment.requiredFeature,
        functionalRequirements: assessment.functionalRequirements,
        nonFunctionalRequirements: assessment.nonFunctionalRequirements,
        acceptanceCriteria: assessment.acceptanceCriteria,
        restrictions: assessment.restrictions,
        technologyStack: assessment.technologyStack,
        difficulty: assessment.difficulty,
        estimatedMinutes: assessment.estimatedMinutes,
        durationMinutes: assessment.durationMinutes,
        maxMarks: assessment.maxMarks,
        requirements: assessment.requirements,
        evaluationConfig: assessment.evaluationConfig,
        testConfig: assessment.testConfig,
      }),
      template: {
        name: template.name,
        technologyStack: template.technologyStack,
        files: template.files,
        buildCommand: template.buildCommand,
        testCommand: template.testCommand,
        previewCommand: template.previewCommand,
        startCommand: template.startCommand,
        allowedCommands: template.allowedCommands,
        dependencyConfig: template.dependencyConfig,
      },
      // Never returned by publicAttemptView. Used only by the evaluation engine.
      evaluationSecrets: {
        hiddenTests: assessment.testConfig?.hiddenTests || [],
        hiddenTestCommand: assessment.testConfig?.hiddenTestCommand || '',
        regressionTestCommand: assessment.testConfig?.regressionTestCommand || '',
        baselineTestPaths: assessment.testConfig?.baselineTestPaths || [],
      },
    },
  });

  await WorkspaceMetadata.create({
    workspaceId,
    attemptId: String(doc._id),
    userId,
    provider: 'local-isolated',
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
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  return { attempt: publicAttemptView(attempt) };
}

function assertEditable(attempt: any): void {
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not editable');
  if (new Date() > new Date(attempt.expiresAt)) throw createHttpError(410, 'Attempt has expired');
}

export async function saveAttempt(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);

  const incoming = Array.isArray(payload?.files) ? payload.files : null;
  if (incoming) {
    const safeFiles = incoming.map((f: any) => {
      let rel: string;
      try { rel = safeRelativePath(f.path); } catch (err: any) { throw createHttpError(400, err?.message || 'Invalid path'); }
      return { path: rel, content: String(f.content ?? '') };
    });
    await workspace.createWorkspace(attempt.workspaceId, []);
    for (const f of safeFiles) {
      await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
    }
    // Merge saved files so autosave of open tabs never removes unopened files.
    const byPath = new Map<string, any>((attempt.files || []).map((f: any) => [f.path, f]));
    for (const f of safeFiles) byPath.set(f.path, { path: f.path, content: f.content, updatedAt: new Date() });
    attempt.files = Array.from(byPath.values()) as any;
  }
  for (const p of Array.isArray(payload?.deletedPaths) ? payload.deletedPaths : []) {
    try {
      const rel = safeRelativePath(String(p));
      await workspace.deleteWorkspaceFile(attempt.workspaceId, rel);
      attempt.files = (attempt.files || []).filter((f: any) => f.path !== rel) as any;
    } catch {
      // already deleted
    }
  }
  if (payload?.language) attempt.language = String(payload.language);
  attempt.lastSavedAt = new Date();
  attempt.timeSpentSeconds = Number(payload?.timeSpentSeconds ?? attempt.timeSpentSeconds);
  await attempt.save();
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } });
  return { savedAt: attempt.lastSavedAt.toISOString(), serverTime: new Date().toISOString(), timeRemainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)), language: attempt.language };
}

export async function runAttemptCommand(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const allowed = attempt.snapshot?.template?.allowedCommands || [];
  const commandString = String(payload?.command || '').trim();
  if (!commandString) throw createHttpError(400, 'command is required');
  if ((attempt.commandCount || 0) >= FD_LIMITS.maxTerminalCommandsPerAttempt) throw createHttpError(429, 'Command limit reached');
  const installPolicy = attempt.snapshot?.template?.dependencyConfig?.installPolicy || 'locked';
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { commandCount: 1 } });
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, Number(payload?.timeoutMs) || 120000, installPolicy);
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } });
  return result;
}

export async function buildAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const template = attempt.snapshot?.template || {};
  const commandString = String(template.buildCommand || 'npm run build');
  const allowed = template.allowedCommands || [];
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, 300000);
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { runCount: 1 } });
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } });
  return { build: result };
}

export async function testAttempt(userId: string, attemptId: string, _payload: any = {}): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const template = attempt.snapshot?.template || {};
  const commandString = String(template.testCommand || 'npm test');
  const allowed = template.allowedCommands || [];
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, 300000);
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { runCount: 1 } });
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } });
  return { test: result };
}

export async function previewAttempt(userId: string, attemptId: string, action: 'start' | 'stop'): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const template = attempt.snapshot?.template || {};
  if (action === 'stop') {
    const stopped = workspace.stopPreview(attempt.workspaceId);
    return { stopped };
  }
  const installPolicy = template.dependencyConfig?.installPolicy || 'locked';
  const result = await workspace.startPreview(attempt.workspaceId, String(template.previewCommand || template.startCommand || ''), template.allowedCommands || [], installPolicy);
  return result;
}

export async function getPreviewAttemptLogs(userId: string, attemptId: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const session = workspace.getPreviewForWorkspace(attempt.workspaceId);
  return { running: Boolean(session), logs: workspace.getPreviewLogs(attempt.workspaceId) };
}

export async function resetAttemptWorkspace(userId: string, attemptId: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  assertEditable(attempt);
  const templateFiles = (attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
  await workspace.destroyWorkspace(attempt.workspaceId);
  await workspace.createWorkspace(attempt.workspaceId, templateFiles);
  attempt.files = templateFiles.map((f: any) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
  attempt.lastSavedAt = new Date();
  await attempt.save();
  return { reset: true, files: templateFiles };
}

export async function submitAttempt(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt already submitted');
  if (Array.isArray(payload?.files)) {
    const safeFiles = payload.files.map((f: any) => {
      let rel: string;
      try { rel = safeRelativePath(f.path); } catch (err: any) { throw createHttpError(400, err?.message || 'Invalid path'); }
      return { path: rel, content: String(f.content ?? '') };
    });
    for (const f of safeFiles) await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
  }
  // Capture the full workspace, not only the open tabs sent by the browser.
  const snapshotFiles = await workspace.snapshotWorkspaceFiles(attempt.workspaceId);
  attempt.files = snapshotFiles.map((f) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
  const elapsed = Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000);
  attempt.timeSpentSeconds = payload?.timeSpentSeconds !== undefined ? Number(payload.timeSpentSeconds) : elapsed;
  attempt.status = 'SUBMITTED';
  attempt.submittedAt = new Date();
  attempt.lastSavedAt = new Date();
  await attempt.save();

  const assessment = await FeatureDeploymentAssessment.findById(attempt.assessmentId).lean();
  const attemptObj = attempt.toObject();
  // Keep the assessment version from the attempt snapshot for evaluation secrets.
  if (attempt.snapshot?.evaluationSecrets && assessment) {
    attemptObj.snapshot = {
      ...(attemptObj.snapshot || {}),
      assessment: {
        ...(assessment as any),
        testConfig: {
          ...((assessment as any).testConfig || {}),
          hiddenTests: (attempt.snapshot as any).evaluationSecrets.hiddenTests || [],
          hiddenTestCommand: (attempt.snapshot as any).evaluationSecrets.hiddenTestCommand || '',
        },
      },
    };
  }
  const evaluation = await evaluationService.evaluateFeatureDeploymentSubmission({
    attempt: attemptObj,
    assessment,
    files: snapshotFiles,
    userId,
  });

  const evalDoc = await FeatureDeploymentEvaluation.create({
    attemptId: String(attempt._id),
    userId,
    assessmentId: String(attempt.assessmentId),
    evaluationVersion: evaluation.evaluationVersion,
    buildResult: evaluation.buildResult,
    testResult: evaluation.testResult,
    regressionResult: evaluation.regressionResult,
    hiddenResult: evaluation.hiddenResult,
    acceptanceResults: evaluation.acceptanceResults,
    criterionScores: evaluation.criterionScores,
    finalScore: evaluation.finalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    codeQuality: evaluation.codeQuality,
    performance: evaluation.performance,
    aiFeedback: evaluation.aiFeedback,
    evaluatedAt: new Date(),
  });

  attempt.status = 'EVALUATED';
  attempt.score = evaluation.finalScore;
  attempt.percentage = evaluation.percentage;
  attempt.evaluationId = String(evalDoc._id);
  attempt.changeSummary = evaluation.changeSummary;
  await attempt.save();

  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { status: 'STOPPED', cleanupStatus: 'completed' } });
  await workspace.destroyWorkspace(attempt.workspaceId);

  return await getResult(userId, String(attempt._id));
}

export async function getResult(userId: string, attemptId: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const evaluation = await FeatureDeploymentEvaluation.findOne({ attemptId }).lean();
  return {
    attemptId: String(attempt._id),
    assessmentId: attempt.assessmentId,
    status: attempt.status,
    score: attempt.score,
    maxMarks: attempt.snapshot?.assessment?.maxMarks || 100,
    percentage: attempt.percentage,
    timeTakenSeconds: attempt.timeSpentSeconds || 0,
    submittedAt: attempt.submittedAt,
    files: attempt.files,
    templateFiles: (attempt.snapshot?.template?.files || []).map((f: any) => ({ path: f.path, content: String(f.content ?? '') })),
    changeSummary: attempt.changeSummary,
    evaluation: evaluation ? {
      buildResult: evaluation.buildResult,
      testResult: evaluation.testResult,
      regressionResult: evaluation.regressionResult,
      // Hidden test output is never shown to candidates. Only the summary remains.
      hiddenResult: evaluation.hiddenResult ? {
        passed: evaluation.hiddenResult.passed,
        exitCode: evaluation.hiddenResult.exitCode,
        durationMs: evaluation.hiddenResult.durationMs,
        testsPassed: evaluation.hiddenResult.testsPassed,
        testsFailed: evaluation.hiddenResult.testsFailed,
        timedOut: evaluation.hiddenResult.timedOut,
      } : null,
      acceptanceResults: evaluation.acceptanceResults,
      criterionScores: evaluation.criterionScores,
      codeQuality: evaluation.codeQuality,
      performance: evaluation.performance,
      aiFeedback: evaluation.aiFeedback,
      finalScore: evaluation.finalScore,
      maxMarks: evaluation.maxMarks,
      percentage: evaluation.percentage,
      passed: evaluation.passed,
      evaluatedAt: evaluation.evaluatedAt,
    } : null,
  };
}

export async function getHistory(userId: string, limit = 30): Promise<any> {
  const attempts = await FeatureDeploymentAttempt.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
  return {
    attempts: attempts.map((a: any) => ({
      attemptId: String(a._id),
      assessmentId: a.assessmentId,
      title: a.snapshot?.assessment?.title || '',
      status: a.status,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      score: a.score,
      maxMarks: a.snapshot?.assessment?.maxMarks || 100,
      percentage: a.percentage,
      timeSpentSeconds: a.timeSpentSeconds || 0,
    })),
    statistics: {
      totalAttempts: attempts.length,
      completedAttempts: attempts.filter((a: any) => a.status === 'EVALUATED').length,
    },
  };
}

export async function listAdminAttempts(params: any = {}): Promise<any> {
  const q: any = {};
  if (params.userId) q.userId = params.userId;
  if (params.assessmentId) q.assessmentId = params.assessmentId;
  if (params.status) q.status = params.status;
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
  const total = await FeatureDeploymentAttempt.countDocuments(q);
  const attempts = await FeatureDeploymentAttempt.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
  return { attempts, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function getAdminAttempt(id: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findById(id).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const evaluation = await FeatureDeploymentEvaluation.findOne({ attemptId: id }).lean();
  return { attempt, evaluation };
}

export async function getAdminAnalytics(): Promise<any> {
  const [totalAssessments, publishedAssessments, attempts, evaluations] = await Promise.all([
    FeatureDeploymentAssessment.countDocuments(),
    FeatureDeploymentAssessment.countDocuments({ status: 'PUBLISHED' }),
    FeatureDeploymentAttempt.find({}).select('userId assessmentId status score maxMarks timeSpentSeconds technologyStack snapshot.assessment.title').lean(),
    FeatureDeploymentEvaluation.find({}).select('attemptId acceptanceResults regressionResult criterionScores finalScore percentage').lean(),
  ]);
  const totalAttempts = attempts.length;
  const completed = attempts.filter((a: any) => a.status === 'EVALUATED');
  const scored = completed.filter((a: any) => typeof a.score === 'number');
  const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const requirementMisses: Record<string, { title: string; failed: number }> = {};
  let regressionFailures = 0;
  for (const ev of evaluations as any[]) {
    if (ev.regressionResult && ev.regressionResult.exitCode !== 0) regressionFailures += 1;
    for (const r of ev.acceptanceResults || []) {
      if (r.passed) continue;
      const key = String(r.requirementId || r.title || 'unknown');
      if (!requirementMisses[key]) requirementMisses[key] = { title: String(r.title || key), failed: 0 };
      requirementMisses[key].failed += 1;
    }
  }
  const byTechnology: Record<string, { attempts: number; averagePercentage: number | null }> = {};
  for (const a of attempts as any[]) {
    const stack = (a.technologyStack || []).join(', ') || 'General';
    if (!byTechnology[stack]) byTechnology[stack] = { attempts: 0, averagePercentage: null };
    byTechnology[stack].attempts += 1;
  }
  for (const [stack, item] of Object.entries(byTechnology)) {
    const list = (completed as any[]).filter((a) => ((a.technologyStack || []).join(', ') || 'General') === stack && typeof a.percentage === 'number').map((a) => a.percentage as number);
    item.averagePercentage = avg(list);
  }
  const byUser: Record<string, { attempts: number; completed: number; bestScore: number | null; averagePercentage: number | null }> = {};
  for (const a of attempts as any[]) {
    if (!byUser[a.userId]) byUser[a.userId] = { attempts: 0, completed: 0, bestScore: null, averagePercentage: null };
    byUser[a.userId].attempts += 1;
    if (a.status === 'EVALUATED') {
      byUser[a.userId].completed += 1;
      if (typeof a.score === 'number') byUser[a.userId].bestScore = Math.max(byUser[a.userId].bestScore ?? 0, a.score);
    }
  }
  for (const item of Object.values(byUser)) item.averagePercentage = null;
  const percentageByUser: Record<string, number[]> = {};
  for (const a of completed as any[]) {
    if (typeof a.percentage === 'number') (percentageByUser[a.userId] = percentageByUser[a.userId] || []).push(a.percentage);
  }
  for (const [userId, list] of Object.entries(percentageByUser)) byUser[userId].averagePercentage = avg(list);

  return {
    totals: {
      totalAssessments,
      publishedAssessments,
      totalAttempts,
      completedAttempts: completed.length,
      completionRate: totalAttempts ? completed.length / totalAttempts : null,
      averageScore: avg(scored.map((a: any) => Number(a.score))),
      averagePercentage: avg(scored.map((a: any) => Number(a.percentage ?? 0)).filter((v) => Number.isFinite(v))),
      averageTimeSeconds: avg(completed.map((a: any) => Number(a.timeSpentSeconds || 0))),
    },
    mostFailedRequirements: Object.entries(requirementMisses)
      .map(([requirementId, v]) => ({ requirementId, title: v.title, failed: v.failed }))
      .sort((a, b) => b.failed - a.failed)
      .slice(0, 10),
    regressionFailureCount: regressionFailures,
    technologyPerformance: Object.entries(byTechnology).map(([technology, v]) => ({ technology, ...v })),
    userPerformance: Object.entries(byUser).map(([userId, v]) => ({ userId, ...v })),
  };
}
