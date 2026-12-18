import { FD_EVALUATION_ENGINE_VERSION } from '../constants';
import * as workspace from './workspace.service';
import { generateJson } from '../../services/ai/provider';

function commandParts(command: string): string[] {
  return String(command || '').trim().split(/\s+/).filter(Boolean);
}

async function runCmd(
  workspaceId: string,
  command: string,
  allowed: string[],
  installPolicy = 'locked',
  timeoutMs = 300000,
) {
  const parts = commandParts(command);
  if (parts.length === 0) {
    return { command: '', exitCode: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false };
  }
  try {
    return await workspace.runWorkspaceCommand(workspaceId, parts[0], parts.slice(1), {
      allowedCommands: allowed,
      timeoutMs,
      installPolicy,
    });
  } catch (err: any) {
    return {
      command: parts.join(' '),
      exitCode: null,
      stdout: '',
      stderr: err?.message || 'Command could not run',
      durationMs: 0,
      timedOut: false,
    };
  }
}

function isTestPath(filePath: string): boolean {
  const p = String(filePath || '').replace(/\\/g, '/');
  return (
    p.startsWith('tests/') ||
    p.includes('/tests/') ||
    p.includes('/__tests__/') ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(p)
  );
}

function diffSummary(templateFiles: any[], submittedFiles: any[]) {
  const templateMap = new Map((templateFiles || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const submittedMap = new Map((submittedFiles || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const modified: string[] = [];
  const created: string[] = [];
  const deleted: string[] = [];
  for (const [p, content] of submittedMap) {
    if (!templateMap.has(p)) created.push(p);
    else if (templateMap.get(p) !== content) modified.push(p);
  }
  for (const p of templateMap.keys()) {
    if (!submittedMap.has(p)) deleted.push(p);
  }
  return { modified, created, deleted };
}

interface HiddenMarker {
  requirementId: string;
  status: 'PASS' | 'FAIL';
  message: string;
}

function parseHiddenMarkers(output: string): HiddenMarker[] {
  const markers: HiddenMarker[] = [];
  const regex = /^\s*(PASS|FAIL)\s+(req-[a-zA-Z0-9_-]+)(?:\s*[-:]\s*(.*))?$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output)) !== null) {
    markers.push({ status: match[1] as 'PASS' | 'FAIL', requirementId: match[2], message: (match[3] || '').trim() });
  }
  return markers;
}

function hasValidationSignals(changedFiles: Array<{ path: string; content: string }>): { score: number; notes: string[] } {
  const sourceFiles = changedFiles.filter((f) => /\.(js|jsx|ts|tsx|py)$/i.test(f.path));
  if (sourceFiles.length === 0) return { score: 0, notes: ['No changed source files to inspect.'] };
  const joined = sourceFiles.map((f) => f.content).join('\n');
  const signals = [
    { name: 'explicit validation or error returns', re: /\b(throw\b|return\s+null|return\s+false|status\s*=\s*400|HTTPException|ValueError|TypeError)/ },
    { name: 'input checks or conditionals', re: /\bif\s*\(|\bswitch\s*\(|\bcase\s+/ },
    { name: 'guarded execution', re: /\btry\s*\{|\bcatch\s*\(|\.catch\s*\(/ },
  ];
  const found = signals.filter((s) => s.re.test(joined));
  const score = Math.round((found.length / signals.length) * 100);
  return {
    score,
    notes: found.map((s) => `Detected ${s.name}.`).concat(found.length < signals.length ? ['Some error handling patterns were not detected.'] : []),
  };
}

function staticQuality(
  changed: string[],
  created: string[],
  deleted: string[],
  submittedFiles: Array<{ path: string; content: string }>,
): { scorePercent: number; notes: string[]; metrics: any } {
  const changedSet = new Set(changed);
  const createdSet = new Set(created);
  const touched = submittedFiles.filter((f) => changedSet.has(f.path) || createdSet.has(f.path));
  const notes: string[] = [];
  if (touched.length === 0) {
    return {
      scorePercent: 0,
      notes: ['No changes detected from the starter template.'],
      metrics: { changedFiles: changed.length, createdFiles: created.length, deletedFiles: deleted.length, totalLinesChanged: 0 },
    };
  }
  let score = 60;
  let totalLines = 0;
  let largeFiles = 0;
  for (const file of touched) {
    const lines = file.content.split(/\r?\n/);
    totalLines += lines.length;
    if (lines.length > 600) largeFiles += 1;
  }
  if (largeFiles === 0) score += 10;
  else notes.push(`${largeFiles} changed file(s) exceed 600 lines.`);
  if (touched.some((f) => isTestPath(f.path))) {
    score += 15;
    notes.push('Added or updated tests.');
  }
  if (touched.some((f) => /readme\.md$/i.test(f.path))) {
    score += 10;
    notes.push('Updated documentation.');
  }
  if (deleted.length > 0) {
    score -= Math.min(20, deleted.length * 5);
    notes.push(`${deleted.length} starter file(s) were deleted.`);
  }
  const todoCount = (touched.map((f) => f.content).join('\n').match(/\b(TODO|FIXME)\b/g) || []).length;
  if (todoCount > 0) {
    score -= Math.min(10, todoCount * 2);
    notes.push(`${todoCount} TODO/FIXME marker(s) remain in changed files.`);
  }
  score = Math.max(0, Math.min(100, score));
  if (notes.length === 0) notes.push('Changes are focused and readable by static checks.');
  return {
    scorePercent: score,
    notes,
    metrics: {
      changedFiles: changed.length,
      createdFiles: created.length,
      deletedFiles: deleted.length,
      totalLinesChanged: totalLines,
    },
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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
  const snapshotAssessment = snapshot.assessment || {};
  const testConfig = { ...(snapshotAssessment.testConfig || {}), ...(assessment?.testConfig || {}) };
  const evalConfig = { ...(snapshotAssessment.evaluationConfig || {}), ...(assessment?.evaluationConfig || {}) };
  const secrets = snapshot.evaluationSecrets || {};
  const criteria = Array.isArray(evalConfig.criteria) ? evalConfig.criteria : [];
  const maxMarks = Number(evalConfig.maxMarks || assessment?.maxMarks || 100);
  const workspaceId = attempt.workspaceId;
  const allowed = template.allowedCommands || [];
  const installPolicy = template.dependencyConfig?.installPolicy || 'locked';
  const requirements = assessment?.requirements || snapshotAssessment.requirements || [];
  const templateFiles = template.files || [];

  const buildResult = await runCmd(workspaceId, String(testConfig.buildCommand || template.buildCommand || 'npm run build'), allowed, installPolicy);
  const testResult = await runCmd(workspaceId, String(testConfig.testCommand || template.testCommand || 'npm test'), allowed, installPolicy);

  // Baseline regression tests use the original starter test files, so a candidate
  // cannot make regression checks pass by weakening or deleting the baseline tests.
  const baselinePaths: string[] = Array.isArray(secrets.baselineTestPaths) && secrets.baselineTestPaths.length > 0
    ? secrets.baselineTestPaths.map(String)
    : (testConfig.baselineTestPaths ? testConfig.baselineTestPaths.map(String) : null)
      || templateFiles.filter((f: any) => isTestPath(f.path)).map((f: any) => f.path);
  for (const p of baselinePaths) {
    const original = templateFiles.find((f: any) => f.path === p);
    if (original) {
      await workspace.writeWorkspaceFile(workspaceId, p, String(original.content ?? ''));
    }
  }
  const regressionResult = await runCmd(
    workspaceId,
    String(testConfig.regressionTestCommand || testConfig.testCommand || template.testCommand || 'npm test'),
    allowed,
    installPolicy,
  );

  // Hidden tests are injected only after submission and removed before cleanup.
  const hiddenTests: Array<{ path: string; content: string }> = Array.isArray(secrets.hiddenTests)
    ? secrets.hiddenTests
    : (Array.isArray(testConfig.hiddenTests) ? testConfig.hiddenTests : []);
  const hiddenCommand = String(
    secrets.hiddenTestCommand || testConfig.hiddenTestCommand || '',
  ).trim();
  let hiddenResult: any;
  const hiddenFiles: string[] = [];
  if (hiddenCommand && hiddenTests.length > 0) {
    for (const hidden of hiddenTests) {
      try {
        await workspace.writeWorkspaceFile(workspaceId, hidden.path, hidden.content);
        hiddenFiles.push(hidden.path);
      } catch (err: any) {
        hiddenResult = {
          command: hiddenCommand,
          configured: true,
          passed: false,
          exitCode: null,
          stdout: '',
          stderr: `Could not inject hidden tests: ${err?.message || 'invalid path'}`,
          durationMs: 0,
          timedOut: false,
        };
      }
    }
    if (!hiddenResult) {
      hiddenResult = await runCmd(workspaceId, hiddenCommand, allowed, installPolicy);
      hiddenResult.configured = true;
    }
    for (const p of hiddenFiles) {
      await workspace.deleteWorkspaceFile(workspaceId, p).catch(() => undefined);
    }
  } else {
    hiddenResult = {
      command: '',
      configured: false,
      passed: false,
      exitCode: null,
      stdout: '',
      stderr: 'No hidden tests configured.',
      durationMs: 0,
      timedOut: false,
    };
  }

  const combinedHiddenOutput = `${hiddenResult.stdout || ''}\n${hiddenResult.stderr || ''}`;
  const markers = parseHiddenMarkers(combinedHiddenOutput);
  const markerByRequirement = new Map<string, HiddenMarker>();
  for (const marker of markers) markerByRequirement.set(marker.requirementId, marker);

  const buildPassed = buildResult.exitCode === 0;
  const visibleTestsPassed = testResult.exitCode === 0;
  const regressionPassed = regressionResult.exitCode === 0;
  const hiddenPassed = Boolean(hiddenResult.configured) && hiddenResult.exitCode === 0;

  const diff = diffSummary(templateFiles, opts.files);
  const changedPaths = [...diff.modified, ...diff.created];
  const submittedMap = new Map((opts.files || []).map((f) => [f.path, String(f.content ?? '')]));
  const changedContents = changedPaths.map((p) => ({ path: p, content: submittedMap.get(p) || '' }));

  const acceptanceResults = (requirements || []).map((r: any) => {
    const marker = markerByRequirement.get(String(r.requirementId));
    let passed: boolean;
    if (marker) passed = marker.status === 'PASS';
    else if (hiddenResult.configured) passed = hiddenPassed;
    else passed = visibleTestsPassed;
    return {
      requirementId: r.requirementId,
      title: r.title,
      category: r.category || 'functional',
      mandatory: r.mandatory !== false,
      weight: r.weight || 1,
      validationCriteria: r.validationCriteria || '',
      passed,
      detail: marker ? (marker.status === 'PASS' ? 'Passed hidden acceptance check.' : (marker.message || 'Failed hidden acceptance check.')) : (passed ? 'Passed' : 'Failed'),
    };
  });

  const mandatoryRequirements = acceptanceResults.filter((r: any) => r.mandatory);
  const requirementPassRate = mandatoryRequirements.length > 0
    ? mandatoryRequirements.filter((r: any) => r.passed).length / mandatoryRequirements.length
    : (visibleTestsPassed ? 1 : 0);

  const passMarkers = markers.filter((m) => m.status === 'PASS').length;
  const failMarkers = markers.filter((m) => m.status === 'FAIL').length;
  const hiddenPassRate = markers.length > 0
    ? passMarkers / markers.length
    : (hiddenResult.configured ? (hiddenPassed ? 1 : 0) : (visibleTestsPassed ? 1 : 0));
  hiddenResult.passed = hiddenPassed && failMarkers === 0 && (markers.length === 0 || passMarkers > 0);
  hiddenResult.testsPassed = passMarkers;
  hiddenResult.testsFailed = failMarkers;
  hiddenResult.markers = markers.map((m) => ({ requirementId: m.requirementId, status: m.status }));

  const errorSignals = hasValidationSignals(changedContents);
  const quality = staticQuality(diff.modified, diff.created, diff.deleted, opts.files || []);
  const testOrDocTouched = [...diff.modified, ...diff.created].some((p) => isTestPath(p) || /readme\.md$/i.test(p));

  const criterionScores = criteria.map((c: any) => {
    const max = Number(c.maxMarks || 0);
    let ratio = 0;
    let reason = 'Failed';
    switch (c.key) {
      case 'featureCorrectness':
        ratio = hiddenPassRate;
        reason = hiddenResult.configured
          ? `${passMarkers}/${Math.max(markers.length, passMarkers + failMarkers)} hidden acceptance checks passed.`
          : (visibleTestsPassed ? 'Visible tests passed.' : 'Visible tests failed.');
        break;
      case 'acceptanceCriteria':
        ratio = requirementPassRate;
        reason = `${acceptanceResults.filter((r: any) => r.passed).length}/${acceptanceResults.length} requirements passed.`;
        break;
      case 'regressionSafety':
        ratio = regressionPassed ? 1 : 0;
        reason = regressionPassed ? 'Baseline regression tests passed.' : 'Baseline regression tests failed.';
        break;
      case 'integrationQuality':
        if (!buildPassed) { ratio = 0; reason = 'Project build failed.'; }
        else if (changedPaths.length === 0) { ratio = 0; reason = 'No feature changes were found.'; }
        else { ratio = 1; reason = 'Project builds with the new changes.'; }
        break;
      case 'codeQuality':
        ratio = quality.scorePercent / 100;
        reason = quality.notes.join(' ');
        break;
      case 'errorHandling':
        ratio = errorSignals.score / 100;
        reason = errorSignals.notes.join(' ');
        break;
      case 'testsDocumentation':
        ratio = testOrDocTouched ? 1 : 0;
        reason = testOrDocTouched ? 'Tests or documentation were updated.' : 'No new tests or documentation were added.';
        break;
      default:
        ratio = 0;
        reason = 'Unknown criterion.';
    }
    ratio = Math.max(0, Math.min(1, ratio));
    const earned = round2(max * ratio);
    return { key: c.key, label: c.label, earned, maxMarks: max, detail: reason };
  });

  let finalScore = round2(criterionScores.reduce((s: number, c: any) => s + Number(c.earned || 0), 0));
  if (finalScore > maxMarks) finalScore = maxMarks;
  const percentage = maxMarks > 0 ? Math.round((finalScore / maxMarks) * 100) : 0;
  const passed = percentage >= Number(evalConfig.passingPercentage || 40);

  const codeQuality = {
    scorePercent: quality.scorePercent,
    notes: quality.notes,
    metrics: quality.metrics,
    errorHandling: errorSignals,
  };

  const performance = {
    buildDurationMs: buildResult.durationMs,
    testDurationMs: testResult.durationMs,
    regressionDurationMs: regressionResult.durationMs,
    hiddenDurationMs: hiddenResult.durationMs,
    buildPassed,
    timingsWithinLimits: [buildResult, testResult, regressionResult, hiddenResult].every((r) => !r.timedOut),
  };

  // AI review is advisory only. Tests and deterministic checks own the score.
  let aiFeedback: any = { available: false, reason: 'disabled' };
  if (evalConfig.aiFeedbackEnabled !== false && process.env.GEMINI_API_KEY) {
    try {
      const changedList = changedPaths.slice(0, 30).join(', ');
      const prompt = `You are reviewing a feature deployment submission. Return JSON with keys summary, originalBugs, whatYouFixed, remainingIssues, alternativeFixes, qualitySuggestions, improvementSuggestions. Assessment: ${assessment?.title || ''}. Required feature: ${assessment?.requiredFeature || ''}. Changed files: ${changedList}. Build passed: ${buildPassed}. Visible tests passed: ${visibleTestsPassed}. Regression passed: ${regressionPassed}. Requirements passed: ${acceptanceResults.map((r: any) => `${r.requirementId}:${r.passed}`).join(', ')}.`;
      const raw: any = await generateJson(prompt, 30000);
      aiFeedback = {
        available: true,
        summary: String(raw?.summary || '').slice(0, 4000),
        originalBugs: Array.isArray(raw?.originalBugs) ? raw.originalBugs.map(String).slice(0, 20) : [],
        whatYouFixed: Array.isArray(raw?.whatYouFixed) ? raw.whatYouFixed.map(String).slice(0, 20) : [],
        remainingIssues: Array.isArray(raw?.remainingIssues) ? raw.remainingIssues.map(String).slice(0, 20) : [],
        alternativeFixes: Array.isArray(raw?.alternativeFixes) ? raw.alternativeFixes.map(String).slice(0, 20) : [],
        qualitySuggestions: Array.isArray(raw?.qualitySuggestions) ? raw.qualitySuggestions.map(String).slice(0, 20) : [],
        improvementSuggestions: Array.isArray(raw?.improvementSuggestions) ? raw.improvementSuggestions.map(String).slice(0, 20) : [],
      };
    } catch (err: any) {
      aiFeedback = { available: false, reason: err?.message || 'AI unavailable' };
    }
  } else if (!process.env.GEMINI_API_KEY) {
    aiFeedback = { available: false, reason: 'GEMINI_API_KEY not configured' };
  }

  const changeSummary = {
    modified: diff.modified,
    created: diff.created,
    deleted: diff.deleted,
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
