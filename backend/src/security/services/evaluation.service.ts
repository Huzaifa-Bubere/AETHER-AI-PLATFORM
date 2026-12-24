import { SEC_EVALUATION_ENGINE_VERSION, SEC_CATEGORY_LABELS } from '../constants';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { generateJson } from '../../services/ai/provider';
import { clamp, keywordMatchRatio, normalizeText, round2 } from './utils';

export interface Marker {
  status: 'PASS' | 'FAIL';
  id: string;
  message: string;
}

/** Parse `PASS <id>` / `FAIL <id> - message` lines from test output. */
export function parseMarkers(output: string): Marker[] {
  const markers: Marker[] = [];
  const regex = /^\s*(PASS|FAIL)\s+([a-zA-Z0-9_-]+)(?:\s*[-:]\s*(.*))?$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(String(output || ''))) !== null) {
    markers.push({ status: match[1] as 'PASS' | 'FAIL', id: match[2], message: (match[3] || '').trim() });
  }
  return markers;
}

export function diffSummary(baselineFiles: any[], submittedFiles: any[]) {
  const baseMap = new Map((baselineFiles || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const subMap = new Map((submittedFiles || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const modified: string[] = [];
  const created: string[] = [];
  const deleted: string[] = [];
  for (const [p, content] of subMap) {
    if (!baseMap.has(p)) created.push(p);
    else if (baseMap.get(p) !== content) modified.push(p);
  }
  for (const p of baseMap.keys()) {
    if (!subMap.has(p)) deleted.push(p);
  }
  return { modified, created, deleted };
}

function isTestPath(filePath: string): boolean {
  const p = String(filePath || '').replace(/\\/g, '/');
  return p.startsWith('tests/') || p.includes('/tests/') || /\.(test|spec)\.[a-z0-9]+$/i.test(p);
}

function normalizePath(value: string): string {
  return String(value || '').replace(/\\/g, '/').replace(/^\.?\//, '').trim().toLowerCase();
}

function categoryMatches(candidate: string, expected: string[]): boolean {
  const text = normalizeText(candidate);
  if (!text) return false;
  for (const raw of expected) {
    const exp = normalizeText(raw);
    if (!exp) continue;
    if (text === exp || text.includes(exp) || exp.includes(text)) return true;
    // Match the distinctive tokens (e.g. "sql injection" vs "sqli", "xss").
    const tokens = exp.split(' ').filter((t) => t.length >= 3);
    if (tokens.length > 0 && tokens.every((t) => text.includes(t))) return true;
  }
  return false;
}

function fileMatches(candidate: string, expectedFiles: string[]): boolean {
  const c = normalizePath(candidate);
  if (!c) return false;
  for (const raw of expectedFiles) {
    const exp = normalizePath(raw);
    if (!exp) continue;
    if (c === exp || c.endsWith(`/${exp}`) || exp.endsWith(`/${c}`)) return true;
    const cBase = c.split('/').pop();
    const eBase = exp.split('/').pop();
    if (cBase && eBase && cBase === eBase) return true;
  }
  return false;
}

export interface FindingsResult {
  findings: any[];
  identificationRatio: number;
  rootCauseRatio: number;
  remediationKeywordRatio: number;
  categoryMatched: boolean;
  fileMatched: boolean;
  hasFindings: boolean;
}

/**
 * Deterministic comparison of candidate findings against the configured
 * vulnerability description and keyword groups. No AI is used here.
 */
export function computeFindingsResult(findings: any[], vulnerability: any, taskCategory = '', findingsRequired = false): FindingsResult {
  const list = Array.isArray(findings) ? findings : [];
  const v = vulnerability || {};
  const expectedCategories = [taskCategory, SEC_CATEGORY_LABELS[taskCategory] || '', v.type || ''].filter(Boolean);
  const affectedFiles: string[] = v.affectedFiles || [];
  const rootCauseKeywords: string[] = v.keywords?.rootCause || [];
  const impactKeywords: string[] = v.keywords?.impact || [];
  const remediationKeywords: string[] = v.keywords?.remediation || [];

  const scored = list.map((f: any) => {
    const categoryMatched = categoryMatches(String(f?.vulnerabilityCategory || ''), expectedCategories);
    const fileMatched = affectedFiles.length === 0 ? categoryMatched : fileMatches(String(f?.affectedFile || ''), affectedFiles);
    const idParts = [categoryMatched ? 1 : 0];
    if (affectedFiles.length > 0) idParts.push(fileMatched ? 1 : 0);
    const identification = idParts.reduce((s, n) => s + n, 0) / idParts.length;
    const rootText = `${f?.rootCause || ''} ${f?.affectedLocation || ''}`;
    const impactText = `${f?.securityImpact || ''} ${f?.rootCause || ''}`;
    const rc = rootCauseKeywords.length > 0 ? keywordMatchRatio(rootText, rootCauseKeywords) : (String(f?.rootCause || '').trim().length >= 15 ? 1 : 0);
    const imp = impactKeywords.length > 0 ? keywordMatchRatio(impactText, impactKeywords) : (String(f?.securityImpact || '').trim().length >= 15 ? 1 : 0);
    const rem = remediationKeywords.length > 0 ? keywordMatchRatio(String(f?.proposedRemediation || ''), remediationKeywords) : (String(f?.proposedRemediation || '').trim().length >= 15 ? 1 : 0);
    const hasRootCauseKeywords = rootCauseKeywords.length > 0 && rc >= 0.5;
    const hasImpactKeywords = impactKeywords.length > 0 && imp >= 0.5;
    const rootCause = hasRootCauseKeywords && hasImpactKeywords ? 1 : rootCauseKeywords.length > 0 && impactKeywords.length > 0 ? (rc + imp) / 2 : (rc + imp) / 2;
    return {
      category: String(f?.vulnerabilityCategory || ''),
      affectedFile: String(f?.affectedFile || ''),
      categoryMatched,
      fileMatched,
      identificationRatio: identification,
      rootCauseRatio: clamp(rootCause, 0, 1),
      remediationKeywordRatio: clamp(rem, 0, 1),
      rootCauseMatched: hasRootCauseKeywords || (rootCauseKeywords.length === 0 && rc > 0),
      impactMatched: hasImpactKeywords || (impactKeywords.length === 0 && imp > 0),
      remediationMatched: rem >= 0.5,
      hasContent: Boolean(String(f?.rootCause || '').trim() || String(f?.securityImpact || '').trim() || String(f?.proposedRemediation || '').trim()),
    };
  });

  // A candidate may submit several findings. Take the best identifying finding for
  // identification, and the average of the strongest evidence per field for the
  // analysis criteria so duplicate guesses do not inflate the score.
  const best = (selector: (f: any) => number) => (scored.length === 0 ? 0 : Math.max(...scored.map(selector)));
  const identificationRatio = list.length === 0 ? 0 : scored.reduce((s, f) => s + f.identificationRatio, 0) / scored.length > 0
    ? Math.max(...scored.map((f) => f.identificationRatio))
    : 0;
  const rootCauseRatio = best((f) => f.rootCauseRatio);
  const remediationKeywordRatio = best((f) => f.remediationKeywordRatio);
  const covered = scored.filter((f) => f.hasContent);
  const result: FindingsResult = {
    findings: scored.map((f) => ({
      category: f.category,
      affectedFile: f.affectedFile,
      categoryMatched: f.categoryMatched,
      fileMatched: f.fileMatched,
      rootCauseMatched: f.rootCauseMatched,
      impactMatched: f.impactMatched,
      remediationMatched: f.remediationMatched,
    })),
    identificationRatio: clamp(identificationRatio, 0, 1),
    rootCauseRatio: clamp(rootCauseRatio, 0, 1),
    remediationKeywordRatio: clamp(remediationKeywordRatio, 0, 1),
    categoryMatched: scored.some((f) => f.categoryMatched),
    fileMatched: affectedFiles.length === 0 ? scored.some((f) => f.categoryMatched) : scored.some((f) => f.fileMatched),
    hasFindings: covered.length > 0,
  };
  if (!findingsRequired && list.length === 0) {
    // Optional findings do not earn or lose marks when the admin made them optional;
    // criteria are excluded during scoring instead.
    return { ...result, identificationRatio: 0, rootCauseRatio: 0, remediationKeywordRatio: 0 };
  }
  return result;
}

/** Static hygiene score. Security library names or keywords never earn marks here. */
export function staticCodeQuality(templateFiles: any[], submittedFiles: any[], diff: { modified: string[]; created: string[]; deleted: string[] }) {
  const changed = [...diff.modified, ...diff.created];
  const touched = (submittedFiles || []).filter((f: any) => changed.includes(f.path) && !isTestPath(f.path));
  if (changed.length === 0) {
    return {
      scorePercent: 0,
      notes: ['No changes were detected from the starter project.'],
      metrics: { changedFiles: 0, createdFiles: 0, deletedFiles: 0, totalLines: 0 },
    };
  }
  let score = 60;
  const notes: string[] = [];
  let totalLines = 0;
  let largeFiles = 0;
  for (const file of touched) {
    const lines = String(file.content || '').split(/\r?\n/);
    totalLines += lines.length;
    if (lines.length > 600) largeFiles += 1;
  }
  if (largeFiles === 0) score += 10;
  else notes.push(`${largeFiles} changed source file(s) exceed 600 lines.`);
  if (touched.some((f: any) => /\b(try\s*\{|catch\s*\(|throw\b|status\s*=\s*400|status\s*=\s*403|if\s*\()/.test(String(f.content || '')))) {
    score += 10;
    notes.push('Error handling or validation branches are present.');
  } else {
    notes.push('No error handling or validation branches were detected.');
  }
  if (diff.deleted.length > 0) {
    const deletedTests = diff.deleted.filter((p) => isTestPath(p)).length;
    const penalty = Math.min(25, diff.deleted.length * 5 + deletedTests * 10);
    score -= penalty;
    notes.push(`${diff.deleted.length} starter file(s) were deleted${deletedTests ? ` (${deletedTests} test file(s))` : ''}.`);
  }
  const joined = touched.map((f: any) => String(f.content || '')).join('\n');
  const todoCount = (joined.match(/\b(TODO|FIXME)\b/g) || []).length;
  if (todoCount > 0) {
    score -= Math.min(10, todoCount * 2);
    notes.push(`${todoCount} TODO/FIXME marker(s) remain in changed files.`);
  }
  if (/\b(console\.log|debugger\b)/.test(joined)) {
    score -= 5;
    notes.push('Debug output or debugger statements remain in changed files.');
  }
  score = Math.max(0, Math.min(100, score));
  if (notes.length === 0) notes.push('Changes are focused and readable by static checks.');
  return {
    scorePercent: score,
    notes,
    metrics: { changedFiles: diff.modified.length, createdFiles: diff.created.length, deletedFiles: diff.deleted.length, totalLines },
  };
}

export interface ScoringContext {
  criteria: any[];
  taskMarks: number;
  findingsRequired: boolean;
  noCodeChangeExpected?: boolean;
  findingsResult: FindingsResult;
  checksConfigured: boolean;
  securityCheckPassRate: number;
  buildPassed: boolean;
  functionalPassed: boolean;
  regressionPassed: boolean;
  qualityScorePercent: number;
}

/** Compute weighted criterion scores. Inapplicable criteria are excluded and the rest scaled to task marks. */
export function computeSecurityCriteria(ctx: ScoringContext): any[] {
  const criteria = Array.isArray(ctx.criteria) && ctx.criteria.length > 0 ? ctx.criteria : [];
  const applicable = criteria.filter((c: any) => {
    if (!ctx.findingsRequired && (c.key === 'vulnerabilityIdentification' || c.key === 'rootCauseAnalysis')) return false;
    if (ctx.noCodeChangeExpected && c.key === 'codeQuality') return false;
    return true;
  });
  const effective = applicable.length > 0 ? applicable : criteria;
  const baseTotal = effective.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0) || 1;
  const scaledTotal = ctx.taskMarks > 0 ? ctx.taskMarks : baseTotal;
  const remediationRatio = ctx.checksConfigured
    ? (ctx.findingsRequired ? 0.8 * ctx.securityCheckPassRate + 0.2 * ctx.findingsResult.remediationKeywordRatio : ctx.securityCheckPassRate)
    : ctx.findingsResult.remediationKeywordRatio;
  const functionalRatio = ctx.functionalPassed
    ? (ctx.buildPassed ? 1 : 0.8)
    : (ctx.buildPassed ? 0.4 : 0);
  const scores = effective.map((c: any, i: number) => {
    const baseMax = Number(c.maxMarks || 0);
    const max = i === effective.length - 1
      ? round2(scaledTotal - effective.slice(0, i).reduce((s: number, x: any) => s + (Number(x.maxMarks || 0) / baseTotal) * scaledTotal, 0))
      : round2((baseMax / baseTotal) * scaledTotal);
    let ratio = 0;
    let detail = '';
    switch (c.key) {
      case 'vulnerabilityIdentification':
        ratio = ctx.findingsResult.identificationRatio;
        detail = ctx.findingsResult.hasFindings
          ? `${ctx.findingsResult.categoryMatched ? 'Vulnerability category identified' : 'Vulnerability category not identified'}; affected file ${ctx.findingsResult.fileMatched ? 'identified' : 'not confirmed'}.`
          : 'No findings were recorded.';
        break;
      case 'rootCauseAnalysis':
        ratio = ctx.findingsResult.rootCauseRatio;
        detail = ctx.findingsResult.hasFindings
          ? `Root-cause and impact analysis matched ${Math.round(ratio * 100)}% of the expected analysis points.`
          : 'No root-cause or impact analysis was recorded.';
        break;
      case 'securityRemediation':
        ratio = remediationRatio;
        detail = ctx.checksConfigured
          ? `Hidden security checks passed ${Math.round(ctx.securityCheckPassRate * 100)}% (weighted).`
          : ctx.findingsResult.remediationKeywordRatio > 0
            ? 'Remediation guidance in findings was evaluated against the expected remediation topics.'
            : 'No security checks were configured.';
        break;
      case 'functionalCorrectness':
        ratio = functionalRatio;
        detail = `Build ${ctx.buildPassed ? 'passed' : 'failed'}; functional tests ${ctx.functionalPassed ? 'passed' : 'failed'}.`;
        break;
      case 'regressionSafety':
        ratio = ctx.regressionPassed ? 1 : 0;
        detail = ctx.regressionPassed ? 'Regression checks passed; legitimate functionality is preserved.' : 'Regression checks failed or legitimate functionality changed.';
        break;
      case 'codeQuality':
        ratio = ctx.qualityScorePercent / 100;
        detail = `Static quality score ${ctx.qualityScorePercent}%.`;
        break;
      default:
        ratio = 0;
        detail = 'Unknown criterion.';
    }
    ratio = clamp(ratio, 0, 1);
    return { key: c.key, label: c.label || c.key, maxMarks: max, earned: round2(max * ratio), ratio: round2(ratio), detail };
  });
  return scores;
}

export function buildDeterministicFeedback(opts: {
  category: string;
  findingsResult: FindingsResult;
  findingsRequired: boolean;
  checksConfigured: boolean;
  securityCheckResults: any[];
  buildPassed: boolean;
  functionalPassed: boolean;
  regressionPassed: boolean;
  criteria: any[];
}): { summary: string; strengths: string[]; weaknesses: string[]; improvementSuggestions: string[]; recommendedTopics: string[] } {
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const improvementSuggestions: string[] = [];
  const recommendedTopics: string[] = [];
  const categoryLabel = SEC_CATEGORY_LABELS[opts.category] || opts.category || 'Application security';
  recommendedTopics.push(categoryLabel);

  const passedChecks = opts.securityCheckResults.filter((c) => c.passed).length;
  const totalChecks = opts.securityCheckResults.length;
  if (opts.checksConfigured) {
    if (totalChecks > 0 && passedChecks === totalChecks) strengths.push('All hidden security checks passed.');
    else {
      weaknesses.push(`${totalChecks - passedChecks} of ${totalChecks} security checks failed.`);
      improvementSuggestions.push('Re-check the vulnerable code path and verify that malicious inputs cannot change the intended behavior.');
    }
  }
  if (opts.buildPassed) strengths.push('The project builds successfully.');
  else {
    weaknesses.push('The project failed to build or start.');
    improvementSuggestions.push('Fix syntax or startup errors before re-running the checks.');
  }
  if (opts.functionalPassed) strengths.push('Functional tests pass; legitimate behavior is preserved.');
  else {
    weaknesses.push('Functional tests fail.');
    improvementSuggestions.push('Run the visible tests and restore legitimate application behavior without removing the security fix.');
  }
  if (opts.regressionPassed) strengths.push('Regression tests pass.');
  else {
    weaknesses.push('Regression checks failed.');
    improvementSuggestions.push('Keep existing behavior intact. Security fixes should validate or encode input, not break valid requests.');
  }
  if (opts.findingsRequired) {
    if (opts.findingsResult.categoryMatched) strengths.push('The vulnerability category was identified correctly.');
    else {
      weaknesses.push('The vulnerability category or affected file was not identified correctly.');
      improvementSuggestions.push('State the vulnerability category and the affected file clearly in your findings.');
      recommendedTopics.push('Vulnerability classification and code review');
    }
    if (opts.findingsResult.rootCauseRatio >= 0.5) strengths.push('Root cause and security impact were explained.');
    else {
      weaknesses.push('The root cause or security impact analysis was incomplete.');
      improvementSuggestions.push('Explain why the code is unsafe and what an attacker could achieve before describing the fix.');
    }
  } else if (opts.findingsResult.hasFindings) {
    strengths.push('Supporting findings were recorded.');
  }
  const summary = `${categoryLabel}: ${opts.checksConfigured ? `${passedChecks}/${totalChecks} security checks passed, ` : ''}build ${opts.buildPassed ? 'passed' : 'failed'}, functional tests ${opts.functionalPassed ? 'passed' : 'failed'}, regression ${opts.regressionPassed ? 'passed' : 'failed'}. Scores come from deterministic checks and configured findings analysis, not from AI output.`;
  return {
    summary,
    strengths: strengths.slice(0, 12),
    weaknesses: weaknesses.slice(0, 12),
    improvementSuggestions: improvementSuggestions.slice(0, 12),
    recommendedTopics: Array.from(new Set(recommendedTopics)).slice(0, 6),
  };
}

function commandParts(command: string): string[] {
  return String(command || '').trim().split(/\s+/).filter(Boolean);
}

async function runCmd(evalWorkspaceId: string, command: string, allowed: string[], timeoutMs = 60000) {
  const parts = commandParts(command);
  if (parts.length === 0) {
    return { command: '', configured: false, exitCode: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false };
  }
  try {
    const result = await workspace.runWorkspaceCommand(evalWorkspaceId, parts[0], parts.slice(1), {
      allowedCommands: allowed,
      timeoutMs,
      installPolicy: 'disabled',
    });
    return { ...result, configured: true };
  } catch (err: any) {
    return { command: parts.join(' '), configured: true, exitCode: null, stdout: '', stderr: err?.message || 'Command could not run', durationMs: 0, timedOut: false };
  }
}

async function injectFiles(evalWorkspaceId: string, files: Array<{ path: string; content: string }>): Promise<string[]> {
  const injected: string[] = [];
  for (const file of files || []) {
    try {
      await workspace.writeWorkspaceFile(evalWorkspaceId, file.path, file.content);
      injected.push(file.path);
    } catch {
      // invalid path: skip instead of failing the whole evaluation
    }
  }
  return injected;
}

async function removeFiles(evalWorkspaceId: string, paths: string[]): Promise<void> {
  for (const p of paths) await workspace.deleteWorkspaceFile(evalWorkspaceId, p).catch(() => undefined);
}

export interface SecurityCheckResult {
  id: string;
  title: string;
  category: string;
  marks: number;
  passed: boolean;
  expectedResult: string;
  detail: string;
}

export function computeSecurityCheckResults(testCases: any[], markerMap: Map<string, Marker>, fallbackPassed: boolean): SecurityCheckResult[] {
  return (testCases || []).map((tc: any) => {
    const marker = markerMap.get(String(tc.testName));
    const passed = marker ? marker.status === 'PASS' : fallbackPassed;
    return {
      id: String(tc.testName),
      title: String(tc.expectedResult || tc.testName),
      category: tc.testCategory || 'security',
      marks: Number(tc.marks || 0),
      passed,
      expectedResult: String(tc.expectedResult || ''),
      detail: passed ? 'Security check passed.' : 'Security check failed. Review the vulnerable path and run the visible checks again.',
    };
  });
}

export function weightedCheckPassRate(results: SecurityCheckResult[]): number {
  if (!results || results.length === 0) return 0;
  const weights = results.map((r) => (Number(r.marks) > 0 ? Number(r.marks) : 1));
  const total = weights.reduce((s, w) => s + w, 0);
  const passed = results.reduce((s, r, i) => s + (r.passed ? weights[i] : 0), 0);
  return total > 0 ? passed / total : 0;
}

export async function evaluateTaskSubmission(opts: {
  attempt: any;
  taskOrder: number;
  files: Array<{ path: string; content: string }>;
  findings: any[];
}): Promise<any> {
  const attempt = opts.attempt || {};
  const snapshot = attempt.snapshot || {};
  const tasks: any[] = snapshot.assessment?.tasks || [];
  const taskMeta: any = tasks.find((t: any) => Number(t.order) === Number(opts.taskOrder)) || tasks[opts.taskOrder - 1] || {};
  const secretsList: any[] = snapshot.evaluationSecrets?.tasks || [];
  const secrets: any = secretsList.find((s: any) => String(s.taskId) === String(taskMeta.taskId) || Number(s.order) === Number(opts.taskOrder)) || {};
  const templateFiles: Array<{ path: string; content: string }> = secrets.initialFiles || [];
  const cfg = secrets.testConfiguration || {};
  const allowed: string[] = Array.isArray(cfg.allowedCommands) && cfg.allowedCommands.length > 0 ? cfg.allowedCommands : ['node'];
  const testCases: any[] = secrets.testCases || [];
  const visibleTests = testCases.filter((t: any) => t.visibility === 'visible');
  const hiddenSecurity = testCases.filter((t: any) => t.visibility === 'hidden' && t.testCategory === 'security');
  const regressionTests = testCases.filter((t: any) => t.testCategory === 'regression' && t.visibility === 'visible');
  const taskMarks = Number(taskMeta.marks ?? secrets.marks ?? 0);
  const criteria: any[] = secrets.evaluationConfiguration?.criteria || [];
  const passingPercentage = Number(secrets.evaluationConfiguration?.passingPercentage ?? 40);
  const findingsRequired = secrets.findingsRequired === true || taskMeta.findingsRequired === true;
  const findings = Array.isArray(opts.findings) ? opts.findings : [];
  const assessmentType = String(snapshot.assessment?.assessmentType || '');
  const noCodeChangeExpected = assessmentType === 'vulnerability_identification' || assessmentType === 'scenario_analysis';

  const evalWorkspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(evalWorkspaceId, opts.files.map((f) => ({ path: f.path, content: f.content })));

  let buildResult: any;
  let functionalResult: any;
  let hiddenResult: any;
  let regressionResult: any;
  let markerMap = new Map<string, Marker>();
  try {
    // Server copies of visible/regression tests overwrite candidate edits, so test
    // results cannot be forged by changing test files in the workspace.
    for (const tc of [...visibleTests, ...regressionTests]) {
      if (tc.testConfiguration?.path) {
        await workspace.writeWorkspaceFile(evalWorkspaceId, tc.testConfiguration.path, tc.testConfiguration.content || '').catch(() => undefined);
      }
    }
    buildResult = await runCmd(evalWorkspaceId, String(cfg.buildCommand || ''), allowed, 45000);
    functionalResult = await runCmd(evalWorkspaceId, String(cfg.testCommand || ''), allowed, 45000);
    regressionResult = await runCmd(evalWorkspaceId, String(cfg.regressionCommand || ''), allowed, 45000);
    const regressionMarkers = parseMarkers(`${regressionResult.stdout || ''}\n${regressionResult.stderr || ''}`);

    if (hiddenSecurity.length > 0 && cfg.hiddenSecurityCommand) {
      const injected = await injectFiles(evalWorkspaceId, hiddenSecurity.map((t: any) => ({ path: t.testConfiguration?.path, content: t.testConfiguration?.content || '' })));
      hiddenResult = await runCmd(evalWorkspaceId, String(cfg.hiddenSecurityCommand), allowed, 45000);
      hiddenResult.configured = true;
      await removeFiles(evalWorkspaceId, injected);
      for (const m of parseMarkers(`${hiddenResult.stdout || ''}\n${hiddenResult.stderr || ''}`)) markerMap.set(m.id, m);
      hiddenResult.passed = hiddenResult.exitCode === 0 && !Array.from(markerMap.values()).some((m) => m.status === 'FAIL');
    } else {
      hiddenResult = { command: String(cfg.hiddenSecurityCommand || ''), configured: false, exitCode: null, stdout: '', stderr: 'No hidden security tests configured for this task.', durationMs: 0, timedOut: false, passed: false };
    }
    const checks = computeSecurityCheckResults(hiddenSecurity, markerMap, hiddenResult.exitCode === 0 && hiddenResult.passed !== false && hiddenSecurity.length > 0);
    const checksConfigured = hiddenSecurity.length > 0;
    const securityCheckPassRate = checksConfigured ? weightedCheckPassRate(checks) : 0;

    const buildPassed = buildResult.exitCode === 0;
    const functionalPassed = functionalResult.configured ? functionalResult.exitCode === 0 : buildPassed;
    let regressionPassed = regressionResult.configured
      ? regressionResult.exitCode === 0 && !regressionMarkers.some((m) => m.status === 'FAIL')
      : functionalPassed;
    if (regressionTests.length === 0 && regressionResult.configured) regressionPassed = regressionResult.exitCode === 0;

    const diff = diffSummary(templateFiles, opts.files);
    const quality = staticCodeQuality(templateFiles, opts.files, diff);
    const findingsResult = computeFindingsResult(findings, secrets.vulnerability || {}, secrets.vulnerabilityCategory || taskMeta.vulnerabilityCategory || '', findingsRequired);

    const criterionScores = computeSecurityCriteria({
      criteria,
      taskMarks,
      findingsRequired,
      noCodeChangeExpected,
      findingsResult,
      checksConfigured,
      securityCheckPassRate,
      buildPassed,
      functionalPassed,
      regressionPassed,
      qualityScorePercent: quality.scorePercent,
    });
    let totalScore = round2(criterionScores.reduce((s: number, c: any) => s + Number(c.earned || 0), 0));
    if (totalScore > taskMarks) totalScore = taskMarks;
    const percentage = taskMarks > 0 ? Math.round((totalScore / taskMarks) * 100) : 0;
    const passed = percentage >= passingPercentage;

    const feedback = buildDeterministicFeedback({
      category: secrets.vulnerabilityCategory || taskMeta.vulnerabilityCategory || '',
      findingsResult,
      findingsRequired,
      checksConfigured,
      securityCheckResults: checks,
      buildPassed,
      functionalPassed,
      regressionPassed,
      criteria,
    });

    let aiFeedback: any = { available: false, reason: 'disabled' };
    const aiFeedbackEnabled = secrets.evaluationConfiguration?.aiFeedbackEnabled !== false && snapshot.assessment?.aiFeedbackEnabled !== false;
    if (aiFeedbackEnabled && process.env.GEMINI_API_KEY) {
      try {
        // Only summary results and changed file paths go to the AI. Hidden test
        // source, expected remediation text, and keyword lists are never included.
        const prompt = `You are reviewing a Security Round submission. Return JSON with keys summary, strengths, weaknesses, remainingWeaknesses, recommendedTopics.
Category: ${secrets.vulnerabilityCategory || taskMeta.vulnerabilityCategory || 'application security'}.
Task: ${taskMeta.title || ''}.
Deterministic score: ${totalScore}/${taskMarks}.
Build passed: ${buildPassed}. Functional tests passed: ${functionalPassed}. Regression passed: ${regressionPassed}.
Security checks passed: ${checks.filter((c: any) => c.passed).length}/${checks.length}.
Findings recorded: ${findings.length}. Findings category matched: ${findingsResult.categoryMatched}. Findings analysis ratio: ${Math.round(findingsResult.rootCauseRatio * 100)}%.
Changed files: ${[...diff.modified, ...diff.created].slice(0, 25).join(', ') || 'none'}.
Give concise advisory feedback and learning topics. Do not invent hidden-test details. Do not claim AI feedback changes the score.`;
        const raw: any = await generateJson(prompt, 30000);
        aiFeedback = {
          available: true,
          advisory: true,
          summary: String(raw?.summary || '').slice(0, 4000),
          strengths: Array.isArray(raw?.strengths) ? raw.strengths.map(String).slice(0, 12) : [],
          weaknesses: Array.isArray(raw?.weaknesses) ? raw.weaknesses.map(String).slice(0, 12) : [],
          remainingWeaknesses: Array.isArray(raw?.remainingWeaknesses) ? raw.remainingWeaknesses.map(String).slice(0, 12) : [],
          recommendedTopics: Array.isArray(raw?.recommendedTopics) ? raw.recommendedTopics.map(String).slice(0, 12) : [],
          disclaimer: 'AI feedback is advisory. Deterministic checks and configured scoring rules set the score.',
        };
      } catch (err: any) {
        aiFeedback = { available: false, reason: err?.message || 'AI unavailable' };
      }
    } else if (!aiFeedbackEnabled) {
      aiFeedback = { available: false, reason: 'disabled' };
    } else {
      aiFeedback = { available: false, reason: 'GEMINI_API_KEY not configured' };
    }

    return {
      evaluationVersion: SEC_EVALUATION_ENGINE_VERSION,
      taskOrder: opts.taskOrder,
      taskId: String(taskMeta.taskId || secrets.taskId || ''),
      category: secrets.vulnerabilityCategory || taskMeta.vulnerabilityCategory || '',
      buildResults: buildResult,
      functionalResults: { ...functionalResult, passed: functionalPassed },
      regressionResults: { ...regressionResult, passed: regressionPassed, configured: regressionTests.length > 0 || Boolean(cfg.regressionCommand) },
      hiddenTestSummary: {
        configured: hiddenSecurity.length > 0,
        passed: hiddenSecurity.length > 0 && hiddenResult.passed === true,
        exitCode: hiddenResult.exitCode,
        timedOut: hiddenResult.timedOut,
        durationMs: hiddenResult.durationMs,
        total: checks.length,
        passedCount: checks.filter((c: any) => c.passed).length,
        failedCount: checks.filter((c: any) => !c.passed).length,
        // Raw hidden output and test source are never returned.
      },
      securityCheckResults: checks,
      findingsResult,
      criterionScores,
      totalScore,
      maxMarks: taskMarks,
      percentage,
      passed,
      codeQuality: quality,
      fileChanges: diff,
      feedback,
      aiFeedback,
      educationalExplanation: {
        vulnerabilityCategory: secrets.vulnerabilityCategory || taskMeta.vulnerabilityCategory || '',
        riskLevel: secrets.vulnerability?.riskLevel || 'High',
        explanation: String(secrets.vulnerability?.educationalExplanation || ''),
        // Expected remediation stays confidential until an admin inspects it.
      },
    };
  } finally {
    await workspace.destroyWorkspace(evalWorkspaceId).catch(() => undefined);
  }
}
