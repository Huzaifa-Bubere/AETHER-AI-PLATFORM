import logger from '../../utils/logger';
import { FD_EVALUATION_ENGINE_VERSION } from '../constants';
import * as workspace from './workspace.service';
import { generateJson } from '../../services/ai/provider';
import { createHttpError } from './utils';

function commandParts(command: string): string[] {
  return String(command || '').trim().split(/\s+/).filter(Boolean);
}

function runCmd(workspaceId: string, command: string, allowed: string[], timeoutMs = 300000) {
  const parts = commandParts(command);
  if (parts.length === 0) return Promise.resolve({ exitCode: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false, command: '' });
  return workspace.runWorkspaceCommand(workspaceId, parts[0], parts.slice(1), { allowedCommands: allowed, timeoutMs });
}

function changedFiles(templateFiles: any[], submittedFiles: any[]): string[] {
  const byPath = new Map((templateFiles || []).map((f: any) => [f.path, f.content]));
  const changed: string[] = [];
  for (const f of submittedFiles || []) {
    if (byPath.get(f.path) !== f.content) changed.push(f.path);
  }
  for (const f of submittedFiles || []) {
    if (!byPath.has(f.path)) changed.push(f.path);
  }
  return Array.from(new Set(changed));
}

export async function evaluateFeatureDeploymentSubmission(opts: {
  attempt: any;
  assessment: any;
  files: Array<{ path: string; content: string }>;
  userId: string;
}): Promise<any> {
  const attempt = opts.attempt || {};
  const assessment = opts.assessment || {};
  const snapshot = attempt.snapshot || {};
  const template = snapshot.template || {};
  const testConfig = assessment?.testConfig || snapshot?.assessment?.testConfig || {};
  const evalConfig = assessment?.evaluationConfig || snapshot?.assessment?.evaluationConfig || {};
  const criteria = Array.isArray(evalConfig.criteria) ? evalConfig.criteria : [];
  const maxMarks = Number(evalConfig.maxMarks || assessment?.maxMarks || 100);
  const workspaceId = attempt.workspaceId;
  const allowed = template.allowedCommands || [];

  const buildResult = await runCmd(workspaceId, String(testConfig.buildCommand || template.buildCommand || 'npm run build'), allowed);
  const testResult = await runCmd(workspaceId, String(testConfig.testCommand || template.testCommand || 'npm test'), allowed);
  const regressionResult = await runCmd(workspaceId, String(testConfig.regressionTestCommand || testConfig.testCommand || template.testCommand || 'npm test'), allowed);
  const hiddenResult = await runCmd(workspaceId, String(testConfig.hiddenTestCommand || testConfig.testCommand || template.testCommand || 'npm test'), allowed);

  const buildPassed = buildResult.exitCode === 0;
  const testsPassed = testResult.exitCode === 0;
  const regressionPassed = regressionResult.exitCode === 0;
  const hiddenPassed = hiddenResult.exitCode === 0;

  const templateFiles = template.files || snapshot?.template?.files || [];
  const changed = changedFiles(templateFiles, opts.files);
  const created = (opts.files || []).filter((f) => !templateFiles.some((t: any) => t.path === f.path)).map((f) => f.path);
  const deleted = (templateFiles || []).filter((t: any) => !(opts.files || []).some((f) => f.path === t.path)).map((t: any) => t.path);

  const criterionScores = criteria.map((c: any) => {
    let earned = 0;
    switch (c.key) {
      case 'featureCorrectness':
        earned = testsPassed ? Number(c.maxMarks) : 0;
        break;
      case 'acceptanceCriteria':
        earned = testsPassed ? Number(c.maxMarks) : 0;
        break;
      case 'regressionSafety':
        earned = regressionPassed ? Number(c.maxMarks) : 0;
        break;
      case 'integrationQuality':
        earned = buildPassed ? Number(c.maxMarks) : 0;
        break;
      case 'codeQuality':
        earned = changed.length > 0 ? Number(c.maxMarks) : 0;
        break;
      case 'errorHandling':
        earned = testsPassed ? Number(c.maxMarks) : 0;
        break;
      case 'testsDocumentation':
        earned = testsPassed ? Number(c.maxMarks) : 0;
        break;
      default:
        earned = 0;
    }
    return { key: c.key, label: c.label, earned, maxMarks: Number(c.maxMarks), detail: earned === Number(c.maxMarks) ? 'Passed' : 'Failed' };
  });

  let finalScore = criterionScores.reduce((s: number, c: any) => s + c.earned, 0);
  if (finalScore > maxMarks) finalScore = maxMarks;
  const percentage = maxMarks > 0 ? Math.round((finalScore / maxMarks) * 100) : 0;
  const passed = percentage >= Number(evalConfig.passingPercentage || 40);

  const codeQuality = {
    scorePercent: changed.length > 0 ? 100 : 0,
    notes: changed.length > 0 ? ['Project files were modified.'] : ['No changes detected from the starter template.'],
    metrics: { changedFiles: changed.length, createdFiles: created.length, deletedFiles: deleted.length },
  };

  const performance = {
    buildDurationMs: buildResult.durationMs,
    testDurationMs: testResult.durationMs,
    regressionDurationMs: regressionResult.durationMs,
  };

  const acceptanceResults = (assessment?.requirements || snapshot?.assessment?.requirements || []).map((r: any) => ({
    requirementId: r.requirementId,
    title: r.title,
    passed: testsPassed,
    weight: r.weight || 1,
  }));

  // AI feedback (optional)
  let aiFeedback: any = { available: false, reason: 'disabled' };
  if (evalConfig.aiFeedbackEnabled !== false && process.env.GEMINI_API_KEY) {
    try {
      const prompt = `You are reviewing a feature deployment submission. Return JSON with keys summary, originalBugs, whatYouFixed, remainingIssues, alternativeFixes, qualitySuggestions, improvementSuggestions. Assessment: ${assessment?.title || ''}. Required feature: ${assessment?.requiredFeature || ''}. Changed files: ${changed.join(', ')}. Build passed: ${buildPassed}. Tests passed: ${testsPassed}. Regression passed: ${regressionPassed}.`;
      const raw: any = await generateJson(prompt, 30000);
      aiFeedback = {
        available: true,
        summary: String(raw?.summary || ''),
        originalBugs: Array.isArray(raw?.originalBugs) ? raw.originalBugs.map(String) : [],
        whatYouFixed: Array.isArray(raw?.whatYouFixed) ? raw.whatYouFixed.map(String) : [],
        remainingIssues: Array.isArray(raw?.remainingIssues) ? raw.remainingIssues.map(String) : [],
        alternativeFixes: Array.isArray(raw?.alternativeFixes) ? raw.alternativeFixes.map(String) : [],
        qualitySuggestions: Array.isArray(raw?.qualitySuggestions) ? raw.qualitySuggestions.map(String) : [],
        improvementSuggestions: Array.isArray(raw?.improvementSuggestions) ? raw.improvementSuggestions.map(String) : [],
      };
    } catch (err: any) {
      aiFeedback = { available: false, reason: err?.message || 'AI unavailable' };
    }
  } else if (!process.env.GEMINI_API_KEY) {
    aiFeedback = { available: false, reason: 'GEMINI_API_KEY not configured' };
  }

  const changeSummary = {
    modified: changed.filter((p) => templateFiles.some((t: any) => t.path === p)),
    created,
    deleted,
    totalFiles: (opts.files || []).length,
  };

  return {
    evaluationVersion: FD_EVALUATION_ENGINE_VERSION,
    buildResult,
    testResult,
    regressionResult,
    hiddenResult,
    acceptanceResults,
    criterionScores,
    finalScore,
    maxMarks,
    percentage,
    passed,
    codeQuality,
    performance,
    aiFeedback,
    changeSummary,
  };
}
