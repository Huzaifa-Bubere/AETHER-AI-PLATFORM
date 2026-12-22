import { AC_EVALUATION_ENGINE_VERSION } from '../constants';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { generateJson } from '../../services/ai/provider';
import { clamp, round2 } from './utils';

function commandParts(command: string): string[] {
  return String(command || '').trim().split(/\s+/).filter(Boolean);
}

async function runCmd(evalWorkspaceId: string, command: string, allowed: string[], installPolicy = 'locked', timeoutMs = 300000) {
  const parts = commandParts(command);
  if (parts.length === 0) {
    return { command: '', exitCode: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false };
  }
  try {
    return await workspace.runWorkspaceCommand(evalWorkspaceId, parts[0], parts.slice(1), { allowedCommands: allowed, timeoutMs, installPolicy });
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

export function diffSummary(templateFiles: any[], submittedFiles: any[]) {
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

function isTestPath(filePath: string): boolean {
  const p = String(filePath || '').replace(/\\/g, '/');
  return p.startsWith('tests/') || p.includes('/tests/') || p.includes('/__tests__/') || /\.(test|spec)\.[a-z0-9]+$/i.test(p);
}

function isApiCategory(category: string): boolean {
  return /api|endpoint|response|auth|validation/i.test(String(category || ''));
}

function isDbCategory(category: string): boolean {
  return /database|db|query|sql/i.test(String(category || ''));
}

function staticQuality(templateFiles: any[], submittedFiles: any[], scoreable: { modified: string[]; created: string[]; deleted: string[] }) {
  const touchedPaths = new Set([...scoreable.modified, ...scoreable.created]);
  const touched = (submittedFiles || []).filter((f: any) => touchedPaths.has(f.path));
  if (touched.length === 0) {
    return {
      scorePercent: 0,
      notes: ['No changes were detected from the starter project.'],
      metrics: { changedFiles: scoreable.modified.length, createdFiles: scoreable.created.length, deletedFiles: scoreable.deleted.length, totalLines: 0 },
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
  else notes.push(`${largeFiles} changed file(s) exceed 600 lines.`);
  if (touched.some((f: any) => isTestPath(f.path))) {
    score += 10;
    notes.push('Tests were added or updated.');
  }
  if (scoreable.deleted.length > 0) {
    score -= Math.min(20, scoreable.deleted.length * 5);
    notes.push(`${scoreable.deleted.length} starter file(s) were deleted.`);
  }
  const joined = touched.map((f: any) => String(f.content || '')).join('\n');
  const todoCount = (joined.match(/\b(TODO|FIXME)\b/g) || []).length;
  if (todoCount > 0) {
    score -= Math.min(10, todoCount * 2);
    notes.push(`${todoCount} TODO/FIXME marker(s) remain in changed files.`);
  }
  if (/\b(try\s*\{|catch\s*\(|throw\b|status\s*=\s*400|if\s*\()/.test(joined)) {
    score += 10;
    notes.push('Error handling or validation patterns are present.');
  } else {
    notes.push('No error handling or validation patterns were detected.');
  }
  score = Math.max(0, Math.min(100, score));
  if (notes.length === 0) notes.push('Changes are focused and readable by static checks.');
  return {
    scorePercent: score,
    notes,
    metrics: { changedFiles: scoreable.modified.length, createdFiles: scoreable.created.length, deletedFiles: scoreable.deleted.length, totalLines },
  };
}

function resultFromMarkerSet(item: { id: string; testIds: string[]; fallback: boolean }, markerMap: Map<string, Marker>) {
  const markers = item.testIds.map((id) => markerMap.get(id)).filter(Boolean) as Marker[];
  if (markers.length > 0) {
    const failed = markers.find((m) => m.status === 'FAIL');
    return { passed: !failed, detail: failed ? (failed.message || `Hidden check ${failed.id} failed.`) : `Hidden checks passed (${markers.map((m) => m.id).join(', ')}).`, matchedMarkers: markers.length };
  }
  return { passed: item.fallback, detail: item.fallback ? 'Passed (no per-item marker; command succeeded).' : 'Failed (no per-item marker; command failed or did not run).', matchedMarkers: 0 };
}

/** Compute weighted defect results for Stage 1. */
export function computeDefectResults(defects: any[], markerMap: Map<string, Marker>, fallbackPassed: boolean): any[] {
  return (defects || []).map((d: any) => {
    const testIds = Array.isArray(d.hiddenTestIds) && d.hiddenTestIds.length > 0 ? d.hiddenTestIds.map(String) : [String(d.defectId)];
    const res = resultFromMarkerSet({ id: String(d.defectId), testIds, fallback: fallbackPassed }, markerMap);
    return {
      defectId: d.defectId,
      title: d.title || d.defectId,
      category: d.category || 'logic',
      difficulty: d.difficulty || 'Medium',
      affectedFiles: d.affectedFiles || [],
      marks: Number(d.marks) || 0,
      passed: res.passed,
      detail: res.detail,
    };
  });
}

/** Compute requirement/acceptance results for Stage 2. */
export function computeRequirementResults(requirements: any[], markerMap: Map<string, Marker>, fallbackPassed: boolean): any[] {
  return (requirements || []).map((r: any) => {
    const testIds = Array.isArray(r.testIds) && r.testIds.length > 0 ? r.testIds.map(String) : [String(r.requirementId)];
    const res = resultFromMarkerSet({ id: String(r.requirementId), testIds, fallback: fallbackPassed }, markerMap);
    return {
      requirementId: r.requirementId,
      title: r.title || r.requirementId,
      category: r.category || 'functional',
      mandatory: r.mandatory !== false,
      weight: Number(r.weight) || 1,
      validationCriteria: r.validationCriteria || '',
      passed: res.passed,
      detail: res.detail,
    };
  });
}

function weightedPassRate(items: Array<{ passed: boolean; weight: number }>): number {
  const total = items.reduce((s, i) => s + (Number(i.weight) > 0 ? Number(i.weight) : 1), 0);
  if (total <= 0) return 0;
  const passed = items.reduce((s, i) => s + (i.passed ? (Number(i.weight) > 0 ? Number(i.weight) : 1) : 0), 0);
  return passed / total;
}

function extractMarkersFromResult(hiddenResult: any): Map<string, Marker> {
  const markers = parseMarkers(`${hiddenResult?.stdout || ''}\n${hiddenResult?.stderr || ''}`);
  const map = new Map<string, Marker>();
  for (const m of markers) map.set(m.id, m);
  return map;
}

export interface CriterionContext {
  stageType: 'repair' | 'feature';
  defects: any[];
  defectResults: any[];
  requirementResults: any[];
  markers: Marker[];
  hiddenConfigured: boolean;
  hiddenPassed: boolean;
  visiblePassed: boolean;
  buildPassed: boolean;
  regressionPassed: boolean;
  preservedDefectsPassed: boolean;
  staticQualityScore: number;
  changedPaths: string[];
  templateFiles: any[];
}

/**
 * Compute criterion scores. Criteria that have no configured checks for the
 * stage (for example API behaviour on a project with no API defects) are
 * excluded and the remaining criteria are scaled so the stage total is kept.
 * This avoids double counting and free marks.
 */
export function computeStageCriteria(criteriaInput: any[], stageMarks: number, ctx: CriterionContext): any[] {
  const criteria = Array.isArray(criteriaInput) && criteriaInput.length > 0 ? criteriaInput : [];
  const items = ctx.stageType === 'repair' ? ctx.defectResults : ctx.requirementResults;
  const apiItems = items.filter((i: any) => isApiCategory(i.category));
  const dbItems = items.filter((i: any) => isDbCategory(i.category));
  const applicable = criteria.filter((c: any) => {
    if (c.key === 'apiBehavior' && apiItems.length === 0) return false;
    if (c.key === 'databaseBehavior' && dbItems.length === 0) return false;
    return true;
  });
  const effective = applicable.length > 0 ? applicable : criteria;
  const baseTotal = effective.reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0);
  const scaledTotal = stageMarks > 0 ? stageMarks : baseTotal;
  const hiddenMarkers = ctx.markers;
  const hiddenPassRate = hiddenMarkers.length > 0
    ? hiddenMarkers.filter((m) => m.status === 'PASS').length / hiddenMarkers.length
    : (ctx.hiddenConfigured ? (ctx.hiddenPassed ? 1 : 0) : (ctx.visiblePassed ? 1 : 0));
  const functionalRate = ctx.stageType === 'repair'
    ? weightedPassRate(items.map((d: any) => ({ passed: d.passed, weight: d.marks || 1 })))
    : weightedPassRate(items.map((r: any) => ({ passed: r.passed, weight: r.mandatory !== false ? (r.weight || 1) : 0.5 })));
  const changedDefectFiles = new Set(ctx.changedPaths);
  const coverageRate = ctx.stageType === 'repair'
    ? (items.length === 0 ? 0 : items.filter((d: any) => d.passed || (d.affectedFiles || []).some((f: string) => changedDefectFiles.has(f))).length / items.length)
    : (items.length === 0 ? 0 : items.filter((r: any) => r.passed).length / items.length);
  const apiRate = apiItems.length > 0 ? weightedPassRate(apiItems.map((i: any) => ({ passed: i.passed, weight: i.marks || i.weight || 1 }))) : hiddenPassRate;
  const dbRate = dbItems.length > 0 ? weightedPassRate(dbItems.map((i: any) => ({ passed: i.passed, weight: i.marks || i.weight || 1 }))) : hiddenPassRate;
  const regressionRate = ctx.stageType === 'feature'
    ? (ctx.regressionPassed ? 1 : 0) * (ctx.preservedDefectsPassed ? 1 : 0.5)
    : (ctx.regressionPassed ? 1 : 0);

  const scores = effective.map((c: any) => {
    const baseMax = Number(c.maxMarks || 0);
    const max = baseTotal > 0 ? round2((baseMax / baseTotal) * scaledTotal) : 0;
    let ratio = 0;
    let detail = '';
    switch (c.key) {
      case 'functionalCorrectness':
        ratio = functionalRate;
        detail = ctx.stageType === 'repair'
          ? `${items.filter((d: any) => d.passed).length}/${items.length} defects repaired (weighted ${Math.round(functionalRate * 100)}%).`
          : `${items.filter((r: any) => r.passed).length}/${items.length} acceptance checks passed (weighted ${Math.round(functionalRate * 100)}%).`;
        break;
      case 'buildSuccess':
        ratio = ctx.buildPassed ? 1 : 0;
        detail = ctx.buildPassed ? 'Project build completed successfully.' : 'Project build failed.';
        break;
      case 'testCompletion':
        ratio = (ctx.visiblePassed ? 0.4 : 0) + hiddenPassRate * 0.6;
        detail = `Visible tests ${ctx.visiblePassed ? 'passed' : 'failed'}; hidden checks ${hiddenMarkers.length > 0 ? `${hiddenMarkers.filter((m) => m.status === 'PASS').length}/${hiddenMarkers.length}` : (ctx.hiddenConfigured ? (ctx.hiddenPassed ? 'passed' : 'failed') : 'not configured')}.`;
        break;
      case 'regressionSafety':
        ratio = regressionRate;
        detail = ctx.regressionPassed
          ? (ctx.stageType === 'feature' ? (ctx.preservedDefectsPassed ? 'Regression tests passed and Stage 1 repairs are preserved.' : 'Regression tests passed, but some Stage 1 repairs regressed.') : 'Regression checks passed.')
          : 'Regression checks failed.';
        break;
      case 'apiBehavior':
        ratio = apiRate;
        detail = apiItems.length > 0 ? `${apiItems.filter((i: any) => i.passed).length}/${apiItems.length} API, validation, or auth checks passed.` : `API checks derived from hidden checks (${Math.round(hiddenPassRate * 100)}%).`;
        break;
      case 'databaseBehavior':
        ratio = dbRate;
        detail = dbItems.length > 0 ? `${dbItems.filter((i: any) => i.passed).length}/${dbItems.length} database checks passed.` : `Database checks derived from hidden checks (${Math.round(hiddenPassRate * 100)}%).`;
        break;
      case 'codeQuality':
        ratio = ctx.staticQualityScore / 100;
        detail = `Static quality score ${ctx.staticQualityScore}%.`;
        break;
      case 'requirementCoverage':
        ratio = coverageRate;
        detail = ctx.stageType === 'repair'
          ? `${Math.round(coverageRate * 100)}% of defects were repaired or have modified affected files.`
          : `${Math.round(coverageRate * 100)}% of requirements passed their checks.`;
        break;
      default:
        ratio = 0;
        detail = 'Unknown criterion.';
    }
    ratio = clamp(ratio, 0, 1);
    return { key: c.key, label: c.label || c.key, maxMarks: max, earned: round2(max * ratio), ratio: round2(ratio), detail };
  });
  // Correct rounding drift so the maximum marks add up to the stage marks.
  if (scores.length > 0 && Math.abs(scaledTotal - baseTotal) > 0.001) {
    const sum = scores.reduce((s: number, c: any) => s + c.maxMarks, 0);
    scores[scores.length - 1].maxMarks = round2(scores[scores.length - 1].maxMarks + (scaledTotal - sum));
  }
  return scores;
}

export interface DistinctionInput {
  defects: any[];
  stage1DefectResults: any[];
  stage2DefectMarkers: Map<string, Marker> | null;
  stage2MarkerFallbackPassed: boolean;
  templateFiles: any[];
  stage1Files: any[];
  stage2Files: any[];
  stage1BuildPassed: boolean;
  stage2BuildPassed: boolean;
  stage2RegressionPassed: boolean;
}

/**
 * Distinguish between Stage 1 defects the candidate never repaired, defects
 * that regressed in Stage 2, and errors newly introduced in Stage 2.
 */
export function computeDistinctions(input: DistinctionInput): any {
  const templateMap = new Map((input.templateFiles || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const stage1Map = new Map((input.stage1Files || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const stage2Map = new Map((input.stage2Files || []).map((f: any) => [f.path, String(f.content ?? '')]));
  const stage2Changed = new Set<string>();
  for (const [p, content] of stage2Map) {
    if (!stage1Map.has(p) || stage1Map.get(p) !== content) stage2Changed.add(p);
  }
  const stage1Results = input.stage1DefectResults || [];
  const stage1ByDefect = new Map<string, any>(stage1Results.map((r: any) => [String(r.defectId), r]));

  const unrepairedDefects: any[] = [];
  const originalTemplateProblems: any[] = [];
  const newlyIntroducedDefects: any[] = [];
  const stage2IntroducedErrors: any[] = [];

  for (const defect of input.defects || []) {
    const defectId = String(defect.defectId);
    const stage1Result = stage1ByDefect.get(defectId);
    const stage1Passed = Boolean(stage1Result?.passed);
    if (!stage1Passed) {
      unrepairedDefects.push({ defectId, title: defect.title || defectId, category: defect.category || 'logic' });
      const affected: string[] = defect.affectedFiles || [];
      const untouched = affected.length === 0 || affected.every((f) => stage1Map.get(f) !== undefined && stage1Map.get(f) === templateMap.get(f));
      if (untouched) originalTemplateProblems.push({ defectId, title: defect.title || defectId, affectedFiles: affected });
      continue;
    }
    if (input.stage2DefectMarkers) {
      const testIds = Array.isArray(defect.hiddenTestIds) && defect.hiddenTestIds.length > 0 ? defect.hiddenTestIds.map(String) : [defectId];
      const markerList = testIds.map((id) => input.stage2DefectMarkers.get(id)).filter(Boolean) as Marker[];
      const stillPassed = markerList.length > 0
        ? markerList.every((m) => m.status === 'PASS')
        : input.stage2MarkerFallbackPassed;
      if (!stillPassed) {
        newlyIntroducedDefects.push({ defectId, title: defect.title || defectId, category: defect.category || 'logic', source: 'stage2-regression' });
      }
    }
  }

  if (input.stage1BuildPassed && !input.stage2BuildPassed) {
    stage2IntroducedErrors.push({ type: 'build', detail: 'The project built after Stage 1 but failed to build after Stage 2 changes.', files: Array.from(stage2Changed) });
  }
  if (!input.stage2RegressionPassed && input.stage1BuildPassed) {
    stage2IntroducedErrors.push({ type: 'regression', detail: 'Regression checks failed after Stage 2 changes.', files: Array.from(stage2Changed) });
  }

  return {
    unrepairedDefects,
    newlyIntroducedDefects,
    originalTemplateProblems,
    stage2IntroducedErrors,
    stage1ChangedFiles: Array.from(new Set([...stage1Map.keys()].filter((p) => templateMap.get(p) !== stage1Map.get(p)))),
    stage2ChangedFiles: Array.from(stage2Changed),
  };
}

export function buildDeterministicFeedback(stageType: 'repair' | 'feature', opts: {
  defectResults?: any[];
  acceptanceResults?: any[];
  buildPassed: boolean;
  visiblePassed: boolean;
  hiddenPassed: boolean;
  regressionPassed: boolean;
  distinctions?: any;
}): { summary: string; strengths: string[]; weaknesses: string[]; improvementSuggestions: string[] } {
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const improvementSuggestions: string[] = [];
  const items = stageType === 'repair' ? (opts.defectResults || []) : (opts.acceptanceResults || []);
  const passedItems = items.filter((i: any) => i.passed).length;
  if (opts.buildPassed) strengths.push('The project builds without errors.');
  else { weaknesses.push('The project does not build.'); improvementSuggestions.push('Fix compilation or syntax errors reported in the build output first.'); }
  if (opts.visiblePassed) strengths.push('Visible project tests pass.');
  else { weaknesses.push('Visible project tests fail.'); improvementSuggestions.push('Run the project test command and fix the failing visible tests.'); }
  if (opts.hiddenPassed) strengths.push(stageType === 'repair' ? 'Hidden repair checks pass.' : 'Hidden feature checks pass.');
  else weaknesses.push(stageType === 'repair' ? 'Some hidden repair checks fail.' : 'Some hidden feature checks fail.');
  if (opts.regressionPassed) strengths.push('Existing functionality is preserved by regression checks.');
  else { weaknesses.push('Regression checks failed.'); improvementSuggestions.push('Re-run the full test suite after every change and keep existing behaviour intact.'); }
  if (items.length > 0) {
    if (passedItems === items.length) strengths.push(stageType === 'repair' ? 'All configured defects were repaired.' : 'All acceptance checks passed.');
    else {
      const failed = items.filter((i: any) => !i.passed).map((i: any) => i.title || i.requirementId || i.defectId);
      weaknesses.push(`${items.length - passedItems} ${stageType === 'repair' ? 'defect(s)' : 'requirement(s)'} failed: ${failed.slice(0, 8).join(', ')}.`);
      improvementSuggestions.push(stageType === 'repair' ? 'Inspect each failing behaviour with small targeted tests before changing code.' : 'Re-read the acceptance criteria and add validation and error handling for each requirement.');
    }
  }
  const distinctions = opts.distinctions || {};
  if ((distinctions.newlyIntroducedDefects || []).length > 0) {
    weaknesses.push(`Stage 2 changes regressed previously repaired defects: ${distinctions.newlyIntroducedDefects.map((d: any) => d.title || d.defectId).join(', ')}.`);
    improvementSuggestions.push('Re-run Stage 1 repair checks before submitting Stage 2.');
  }
  if ((distinctions.stage2IntroducedErrors || []).length > 0) {
    weaknesses.push('Stage 2 introduced new build or regression errors.');
  }
  const summary = `${stageType === 'repair' ? 'Stage 1 project repair' : 'Stage 2 feature implementation'}: ${passedItems}/${items.length || 0} configured checks passed. Build ${opts.buildPassed ? 'passed' : 'failed'}, visible tests ${opts.visiblePassed ? 'passed' : 'failed'}, hidden checks ${opts.hiddenPassed ? 'passed' : 'failed'}, regression ${opts.regressionPassed ? 'passed' : 'failed'}.`;
  return { summary, strengths: strengths.slice(0, 12), weaknesses: weaknesses.slice(0, 12), improvementSuggestions: improvementSuggestions.slice(0, 12) };
}

async function injectFiles(evalWorkspaceId: string, files: Array<{ path: string; content: string }>): Promise<string[]> {
  const injected: string[] = [];
  for (const file of files || []) {
    try {
      await workspace.writeWorkspaceFile(evalWorkspaceId, file.path, file.content);
      injected.push(file.path);
    } catch {
      // invalid hidden path: skip rather than break the whole evaluation
    }
  }
  return injected;
}

async function removeFiles(evalWorkspaceId: string, paths: string[]): Promise<void> {
  for (const p of paths) await workspace.deleteWorkspaceFile(evalWorkspaceId, p).catch(() => undefined);
}

export async function evaluateStageSubmission(opts: {
  attempt: any;
  stageNumber: number;
  stageType: 'repair' | 'feature';
  files: Array<{ path: string; content: string }>;
  previousStageEvaluation?: any;
  previousStageFiles?: Array<{ path: string; content: string }>;
}): Promise<any> {
  const attempt = opts.attempt || {};
  const snapshot = attempt.snapshot || {};
  const secrets = snapshot.evaluationSecrets || {};
  const stageSecrets: any = secrets[`stage${opts.stageNumber}`] || {};
  const template = snapshot.template || {};
  const stageMeta = (snapshot.assessment?.stages || []).find((s: any) => s.stageType === opts.stageType) || {};
  const templateFiles: Array<{ path: string; content: string }> = template.files || [];
  const allowed: string[] = template.allowedCommands || [];
  const installPolicy = template.dependencyConfig?.installPolicy || template.dependencyConfiguration?.installPolicy || 'locked';
  const evalConfig = stageSecrets.evaluationConfiguration || {};
  const criteria = evalConfig.criteria || [];
  const stageMarks = Number(stageMeta.marks ?? stageSecrets.marks ?? 0);

  // Evaluate in a separate workspace so candidate workspace state is untouched
  // (Stage 2 must continue from the candidate's repaired project).
  const evalWorkspaceId = workspace.newWorkspaceId();
  await workspace.createWorkspace(evalWorkspaceId, opts.files.map((f) => ({ path: f.path, content: f.content })));

  let buildResult: any;
  let visibleResult: any;
  let hiddenResult: any;
  let regressionResult: any;
  let stage1RegressionResult: any = null;
  let defectResults: any[] = [];
  let acceptanceResults: any[] = [];
  let markers: Marker[] = [];
  try {
    buildResult = await runCmd(evalWorkspaceId, String(stageSecrets.buildCommand || template.buildCommand || 'npm run build'), allowed, installPolicy);
    visibleResult = await runCmd(evalWorkspaceId, String(stageSecrets.testCommand || template.testCommand || 'npm test'), allowed, installPolicy);

    // Hidden tests are injected only during server-side evaluation.
    const hiddenTests: Array<{ path: string; content: string }> = stageSecrets.hiddenTests || [];
    const hiddenCommand = String(stageSecrets.hiddenTestCommand || '').trim();
    const visiblePassed = visibleResult.exitCode === 0;
    if (hiddenTests.length > 0 && hiddenCommand) {
      const injected = await injectFiles(evalWorkspaceId, hiddenTests);
      hiddenResult = await runCmd(evalWorkspaceId, hiddenCommand, allowed, installPolicy);
      hiddenResult.configured = true;
      await removeFiles(evalWorkspaceId, injected);
    } else {
      hiddenResult = {
        command: hiddenCommand,
        configured: false,
        passed: false,
        exitCode: null,
        stdout: '',
        stderr: 'No hidden tests configured for this stage.',
        durationMs: 0,
        timedOut: false,
      };
    }
    markers = parseMarkers(`${hiddenResult.stdout || ''}\n${hiddenResult.stderr || ''}`);
    const markerMap = new Map<string, Marker>();
    for (const m of markers) markerMap.set(m.id, m);
    const hiddenPassed = Boolean(hiddenResult.configured) && hiddenResult.exitCode === 0 && !markers.some((m) => m.status === 'FAIL');
    hiddenResult.passed = hiddenPassed;
    hiddenResult.markers = markers.map((m) => ({ id: m.id, status: m.status }));
    hiddenResult.testsPassed = markers.filter((m) => m.status === 'PASS').length;
    hiddenResult.testsFailed = markers.filter((m) => m.status === 'FAIL').length;
    hiddenResult.passRate = markers.length > 0 ? hiddenResult.testsPassed / markers.length : (hiddenResult.configured && hiddenPassed ? 1 : 0);

    // Regression checks: inject stage regression tests and run them.
    const regressionFiles: Array<{ path: string; content: string }> = stageSecrets.regressionTests || [];
    const injectedRegression = await injectFiles(evalWorkspaceId, regressionFiles);
    const regressionCommand = String(stageSecrets.regressionTestCommand || template.regressionTestCommand || template.testCommand || 'npm test');
    regressionResult = await runCmd(evalWorkspaceId, regressionCommand, allowed, installPolicy);
    regressionResult.configured = regressionFiles.length > 0 || Boolean(stageSecrets.regressionTestCommand);
    await removeFiles(evalWorkspaceId, injectedRegression);
    const regressionMarkers = parseMarkers(`${regressionResult.stdout || ''}\n${regressionResult.stderr || ''}`);
    let regressionPassed = regressionResult.exitCode === 0 && !regressionMarkers.some((m) => m.status === 'FAIL');
    if (regressionFiles.length === 0 && !stageSecrets.regressionTestCommand) {
      // Fall back to the visible test outcome when no dedicated regression command exists.
      regressionPassed = regressionPassed && visiblePassed;
    }

    const fallbackDefectOrReq = hiddenResult.configured ? hiddenPassed : (visiblePassed && buildResult.exitCode === 0);

    if (opts.stageType === 'repair') {
      defectResults = computeDefectResults(stageSecrets.defects || [], markerMap, fallbackDefectOrReq);
      regressionResult.passed = regressionPassed;
    } else {
      acceptanceResults = computeRequirementResults(stageSecrets.requirements || [], markerMap, fallbackDefectOrReq);
      // Re-run Stage 1 hidden tests to confirm the repairs are preserved.
      const stage1Secrets: any = secrets.stage1 || {};
      let preservedDefectsPassed = true;
      if (Array.isArray(stage1Secrets.hiddenTests) && stage1Secrets.hiddenTests.length > 0 && stage1Secrets.hiddenTestCommand) {
        const injected = await injectFiles(evalWorkspaceId, stage1Secrets.hiddenTests);
        stage1RegressionResult = await runCmd(evalWorkspaceId, stage1Secrets.hiddenTestCommand, allowed, installPolicy);
        await removeFiles(evalWorkspaceId, injected);
        const s1Markers = parseMarkers(`${stage1RegressionResult.stdout || ''}\n${stage1RegressionResult.stderr || ''}`);
        const s1Map = new Map<string, Marker>();
        for (const m of s1Markers) s1Map.set(m.id, m);
        const s1DefectResults = computeDefectResults(stage1Secrets.defects || [], s1Map, stage1RegressionResult.exitCode === 0);
        preservedDefectsPassed = s1DefectResults.every((r: any) => r.passed);
        stage1RegressionResult.passRate = s1DefectResults.length > 0 ? s1DefectResults.filter((r: any) => r.passed).length / s1DefectResults.length : (stage1RegressionResult.exitCode === 0 ? 1 : 0);
      } else if (opts.previousStageEvaluation?.defectResults?.length) {
        preservedDefectsPassed = opts.previousStageEvaluation.defectResults.every((r: any) => r.passed);
      }
      regressionResult.passed = regressionPassed && preservedDefectsPassed;
      regressionResult.preservedStage1Defects = preservedDefectsPassed;
    }
  } finally {
    await workspace.destroyWorkspace(evalWorkspaceId).catch(() => undefined);
  }

  const diff = diffSummary(templateFiles, opts.files);
  const changedPaths = [...diff.modified, ...diff.created];
  const quality = staticQuality(templateFiles, opts.files, diff);
  const buildPassed = buildResult.exitCode === 0;
  const visiblePassed = visibleResult.exitCode === 0;
  const hiddenPassed = Boolean(hiddenResult.passed);
  const regressionPassed = Boolean(regressionResult.passed);

  const ctx: CriterionContext = {
    stageType: opts.stageType,
    defects: stageSecrets.defects || [],
    defectResults,
    requirementResults: acceptanceResults,
    markers,
    hiddenConfigured: Boolean(hiddenResult.configured),
    hiddenPassed,
    visiblePassed,
    buildPassed,
    regressionPassed,
    preservedDefectsPassed: regressionResult.preservedStage1Defects !== false,
    staticQualityScore: quality.scorePercent,
    changedPaths,
    templateFiles,
  };
  const criterionScores = computeStageCriteria(criteria, stageMarks, ctx);
  let totalScore = round2(criterionScores.reduce((s: number, c: any) => s + Number(c.earned || 0), 0));
  if (totalScore > stageMarks) totalScore = stageMarks;
  const percentage = stageMarks > 0 ? Math.round((totalScore / stageMarks) * 100) : 0;
  const passed = percentage >= Number(evalConfig.passingPercentage ?? 40);

  let distinctions: any = null;
  if (opts.stageType === 'feature') {
    const stage1Secrets: any = secrets.stage1 || {};
    let s2DefectMarkers: Map<string, Marker> | null = null;
    let fallback = true;
    if (stage1RegressionResult) {
      s2DefectMarkers = new Map<string, Marker>();
      for (const m of parseMarkers(`${stage1RegressionResult.stdout || ''}\n${stage1RegressionResult.stderr || ''}`)) s2DefectMarkers.set(m.id, m);
      fallback = stage1RegressionResult.exitCode === 0;
    }
    distinctions = computeDistinctions({
      defects: stage1Secrets.defects || [],
      stage1DefectResults: opts.previousStageEvaluation?.defectResults || [],
      stage2DefectMarkers: s2DefectMarkers,
      stage2MarkerFallbackPassed: fallback,
      templateFiles,
      stage1Files: opts.previousStageFiles || opts.files,
      stage2Files: opts.files,
      stage1BuildPassed: Boolean(opts.previousStageEvaluation?.buildResults?.exitCode === 0),
      stage2BuildPassed: buildPassed,
      stage2RegressionPassed: regressionPassed,
    });
  }

  const feedback = buildDeterministicFeedback(opts.stageType, {
    defectResults,
    acceptanceResults,
    buildPassed,
    visiblePassed,
    hiddenPassed,
    regressionPassed,
    distinctions,
  });

  let aiFeedback: any = { available: false, reason: 'disabled' };
  if (evalConfig.aiFeedbackEnabled !== false && snapshot.assessment?.aiFeedbackEnabled !== false && process.env.GEMINI_API_KEY) {
    try {
      const prompt = `You are reviewing an AI Coding Round submission. Return JSON with keys summary, strengths, weaknesses, improvementSuggestions. Stage: ${opts.stageType}. Build passed: ${buildPassed}. Visible tests passed: ${visiblePassed}. Hidden checks passed: ${hiddenPassed}. Regression passed: ${regressionPassed}. Results: ${JSON.stringify((opts.stageType === 'repair' ? defectResults : acceptanceResults).map((r: any) => ({ id: r.defectId || r.requirementId, passed: r.passed, category: r.category })))}. Changed files: ${changedPaths.slice(0, 30).join(', ')}. Do not invent test details. Keep it advisory and concise.`;
      const raw: any = await generateJson(prompt, 30000);
      aiFeedback = {
        available: true,
        summary: String(raw?.summary || '').slice(0, 4000),
        strengths: Array.isArray(raw?.strengths) ? raw.strengths.map(String).slice(0, 15) : [],
        weaknesses: Array.isArray(raw?.weaknesses) ? raw.weaknesses.map(String).slice(0, 15) : [],
        improvementSuggestions: Array.isArray(raw?.improvementSuggestions) ? raw.improvementSuggestions.map(String).slice(0, 15) : [],
      };
    } catch (err: any) {
      aiFeedback = { available: false, reason: err?.message || 'AI unavailable' };
    }
  } else if (!process.env.GEMINI_API_KEY) {
    aiFeedback = { available: false, reason: 'GEMINI_API_KEY not configured' };
  }

  const categoryScores = criterionScores.map((c: any) => ({ key: c.key, label: c.label, earned: c.earned, maxMarks: c.maxMarks, percentage: c.maxMarks ? Math.round((c.earned / c.maxMarks) * 100) : 0 }));

  return {
    evaluationVersion: AC_EVALUATION_ENGINE_VERSION,
    stage: opts.stageNumber,
    stageType: opts.stageType,
    buildResults: buildResult,
    visibleTestResults: visibleResult,
    hiddenTestResults: hiddenResult,
    regressionResults: { ...regressionResult, stage1Regression: stage1RegressionResult ? { exitCode: stage1RegressionResult.exitCode, passRate: stage1RegressionResult.passRate, durationMs: stage1RegressionResult.durationMs, timedOut: stage1RegressionResult.timedOut } : null },
    defectResults,
    acceptanceResults,
    criterionScores,
    categoryScores,
    totalScore,
    maxMarks: stageMarks,
    percentage,
    passed,
    codeQuality: quality,
    performance: {
      buildDurationMs: buildResult.durationMs,
      visibleTestDurationMs: visibleResult.durationMs,
      hiddenTestDurationMs: hiddenResult.durationMs,
      regressionDurationMs: regressionResult.durationMs,
      timingsWithinLimits: [buildResult, visibleResult, hiddenResult, regressionResult].every((r) => !r.timedOut),
    },
    distinctions,
    feedback,
    aiFeedback,
    fileChanges: diff,
  };
}
