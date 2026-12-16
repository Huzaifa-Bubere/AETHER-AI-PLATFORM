import { FeatureDeploymentAssessment } from '../models/FeatureDeploymentAssessment';
import { FeatureDeploymentProjectTemplate } from '../models/FeatureDeploymentProjectTemplate';
import { FeatureDeploymentAttempt } from '../models/FeatureDeploymentAttempt';
import { FeatureDeploymentEvaluation } from '../models/FeatureDeploymentEvaluation';
import { WorkspaceMetadata } from '../models/WorkspaceMetadata';
import { FD_LIMITS } from '../constants';
import { createHttpError } from './utils';
import * as workspace from './workspace.service';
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
      assessment: {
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
      },
      template: {
        name: template.name,
        technologyStack: template.technologyStack,
        files: template.files,
        buildCommand: template.buildCommand,
        testCommand: template.testCommand,
        previewCommand: template.previewCommand,
        startCommand: template.startCommand,
        allowedCommands: template.allowedCommands,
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

export async function saveAttempt(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not editable');
  if (new Date() > new Date(attempt.expiresAt)) throw createHttpError(410, 'Attempt has expired');

  const files = Array.isArray(payload?.files) ? payload.files : null;
  if (files) {
    const safeFiles = files.map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
    for (const f of safeFiles) workspace.safeRelativePath(f.path);
    attempt.files = safeFiles.map((f: any) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
    await workspace.createWorkspace(attempt.workspaceId, []); // ensure root
    for (const f of safeFiles) {
      await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
    }
  }
  if (payload?.language) attempt.language = String(payload.language);
  attempt.lastSavedAt = new Date();
  attempt.timeSpentSeconds = Number(payload?.timeSpentSeconds ?? attempt.timeSpentSeconds);
  await attempt.save();
  return { savedAt: attempt.lastSavedAt.toISOString(), serverTime: new Date().toISOString(), timeRemainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)), language: attempt.language };
}

export async function runAttemptCommand(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt is not running');
  const allowed = attempt.snapshot?.template?.allowedCommands || [];
  const commandString = String(payload?.command || '').trim();
  if (!commandString) throw createHttpError(400, 'command is required');
  if ((attempt.commandCount || 0) >= FD_LIMITS.maxTerminalCommandsPerAttempt) throw createHttpError(429, 'Command limit reached');
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { commandCount: 1 } });
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, Number(payload?.timeoutMs) || 120000);
  await WorkspaceMetadata.updateOne({ workspaceId: attempt.workspaceId }, { $set: { lastActivityAt: new Date() } });
  return result;
}

export async function buildAttempt(userId: string, attemptId: string): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const template = attempt.snapshot?.template || {};
  const commandString = String(template.buildCommand || 'npm run build');
  const allowed = template.allowedCommands || [];
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, 300000);
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { runCount: 1 } });
  return { build: result };
}

export async function testAttempt(userId: string, attemptId: string, payload: any = {}): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const template = attempt.snapshot?.template || {};
  const commandString = String(payload?.command || template.testCommand || 'npm test');
  const allowed = template.allowedCommands || [];
  const result = await workspace.runWorkspaceShellString(attempt.workspaceId, commandString, allowed, 300000);
  await FeatureDeploymentAttempt.updateOne({ _id: attemptId }, { $inc: { runCount: 1 } });
  return { test: result };
}

export async function previewAttempt(userId: string, attemptId: string, action: 'start' | 'stop'): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId }).lean();
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  const template = attempt.snapshot?.template || {};
  if (action === 'stop') {
    const stopped = workspace.stopPreview(attempt.workspaceId);
    return { stopped };
  }
  const result = workspace.startPreview(attempt.workspaceId, String(template.previewCommand || template.startCommand || ''), template.allowedCommands || []);
  return result;
}

export async function submitAttempt(userId: string, attemptId: string, payload: any): Promise<any> {
  const attempt = await FeatureDeploymentAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw createHttpError(404, 'Attempt not found');
  if (attempt.status !== 'IN_PROGRESS') throw createHttpError(409, 'Attempt already submitted');
  if (payload?.files) {
    const safeFiles = payload.files.map((f: any) => ({ path: f.path, content: String(f.content ?? '') }));
    for (const f of safeFiles) workspace.safeRelativePath(f.path);
    attempt.files = safeFiles.map((f: any) => ({ path: f.path, content: f.content, updatedAt: new Date() })) as any;
    for (const f of safeFiles) await workspace.writeWorkspaceFile(attempt.workspaceId, f.path, f.content);
  }
  if (payload?.timeSpentSeconds !== undefined) attempt.timeSpentSeconds = Number(payload.timeSpentSeconds);
  attempt.status = 'SUBMITTED';
  attempt.submittedAt = new Date();
  await attempt.save();

  const assessment = await FeatureDeploymentAssessment.findById(attempt.assessmentId).lean();
  const evaluation = await evaluationService.evaluateFeatureDeploymentSubmission({
    attempt: attempt.toObject(),
    assessment,
    files: attempt.files.map((f: any) => ({ path: f.path, content: f.content })),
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
    changeSummary: attempt.changeSummary,
    evaluation: evaluation ? {
      buildResult: evaluation.buildResult,
      testResult: evaluation.testResult,
      regressionResult: evaluation.regressionResult,
      hiddenResult: evaluation.hiddenResult,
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
  const totalAssessments = await FeatureDeploymentAssessment.countDocuments();
  const publishedAssessments = await FeatureDeploymentAssessment.countDocuments({ status: 'PUBLISHED' });
  const totalAttempts = await FeatureDeploymentAttempt.countDocuments();
  const completed = await FeatureDeploymentAttempt.countDocuments({ status: 'EVALUATED' });
  return {
    totals: {
      totalAssessments,
      publishedAssessments,
      totalAttempts,
      completedAttempts: completed,
      completionRate: totalAttempts ? completed / totalAttempts : null,
    },
  };
}
