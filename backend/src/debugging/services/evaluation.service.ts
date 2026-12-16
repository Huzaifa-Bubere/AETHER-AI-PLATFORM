import { generateJson } from '../../services/ai/provider';
import logger from '../../utils/logger';
import {
  DEFAULT_CRITERIA,
  DEFAULT_EVALUATION_CONFIG,
  EVALUATION_ENGINE_VERSION,
} from '../constants';
import type { TestOutcome } from './execution.service';
import { clamp, normalizeOutput, round2 } from './utils';

export interface CriterionConfig {
  key: string;
  label?: string;
  maxMarks: number;
}

export interface AiFeedback {
  available: boolean;
  reason?: string;
  summary: string;
  originalBugs: string[];
  whatYouFixed: string[];
  remainingIssues: string[];
  alternativeFixes: string[];
  qualitySuggestions: string[];
  improvementSuggestions: string[];
}

export function emptyAiFeedback(reason = 'AI feedback is not available for this attempt.'): AiFeedback {
  return {
    available: false,
    reason,
    summary: '',
    originalBugs: [],
    whatYouFixed: [],
    remainingIssues: [],
    alternativeFixes: [],
    qualitySuggestions: [],
    improvementSuggestions: [],
  };
}

function stringList(value: unknown, maxItems = 8, maxLength = 500): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(v => (typeof v === 'string' ? v.trim() : typeof v === 'object' && v != null ? JSON.stringify(v) : ''))
    .filter(Boolean)
    .map(v => v.slice(0, maxLength))
    .slice(0, maxItems);
}

/** Validate AI output against the fixed feedback schema. Returns null if invalid. */
export function validateAiFeedbackPayload(payload: unknown): Omit<AiFeedback, 'available' | 'reason'> | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  const summary = typeof p.summary === 'string' ? p.summary.trim().slice(0, 2000) : '';
  if (!summary) return null;
  const lists = {
    originalBugs: stringList(p.originalBugs),
    whatYouFixed: stringList(p.whatYouFixed),
    remainingIssues: stringList(p.remainingIssues),
    alternativeFixes: stringList(p.alternativeFixes),
    qualitySuggestions: stringList(p.qualitySuggestions),
    improvementSuggestions: stringList(p.improvementSuggestions),
  };
  // Require at least one structured list so a hollow response is rejected.
  const total = Object.values(lists).reduce((n, list) => n + list.length, 0);
  if (total === 0) return null;
  return { summary, ...lists };
}

function ratioFor(list: TestOutcome[]): number {
  if (list.length === 0) return 0;
  const totalWeight = list.reduce((s, t) => s + (Number(t.weight) > 0 ? Number(t.weight) : 1), 0);
  const passedWeight = list
    .filter(t => t.passed)
    .reduce((s, t) => s + (Number(t.weight) > 0 ? Number(t.weight) : 1), 0);
  return totalWeight > 0 ? passedWeight / totalWeight : 0;
}

export interface CodeQualityAnalysis {
  ratio: number;
  scorePercent: number;
  changedFromOriginal: boolean;
  metrics: {
    lineCount: number;
    longLineCount: number;
    hasTodo: boolean;
    hasComments: boolean;
    hasDebugLeftover: boolean;
    hasPlaceholder: boolean;
    identicalToOriginal: boolean;
  };
  notes: string[];
}

/** Deterministic static checks. Not a runtime/style engine; never calls AI. */
export function analyzeCodeQuality(opts: {
  submittedCode: string;
  originalCode?: string;
  outcomes: TestOutcome[];
}): CodeQualityAnalysis {
  const code = String(opts.submittedCode ?? '');
  const original = String(opts.originalCode ?? '');
  const trimmed = code.trim();
  const lines = code.split(/\r?\n/);
  const lineCount = lines.length;
  const longLineCount = lines.filter(l => l.length > 140).length;
  const hasTodo = /\b(TODO|FIXME|HACK)\b/i.test(code);
  const hasComments = /(^|\s)(\/\/|#|\/\*|--)/m.test(code);
  const hasDebugLeftover = /\b(console\.log|print)\s*\(\s*['"`]\s*(debug|test|here|xxx)/i.test(code);
  const hasPlaceholder = /\b(NotImplementedError|not implemented|throw new Error\(['"]not implemented)/i.test(code);
  const identicalToOriginal = Boolean(original.trim()) && normalizeOutput(original) === normalizeOutput(code);
  const functionalRatio = ratioFor(opts.outcomes);

  const notes: string[] = [];
  let changed = 0;
  if (trimmed && !identicalToOriginal) {
    changed = 0.3;
  } else if (!trimmed) {
    notes.push('The submitted code is empty.');
  } else {
    notes.push('The submitted code is identical to the original buggy code.');
  }

  // Submitting the untouched buggy code (or nothing) earns no quality marks at all.
  if (!trimmed || identicalToOriginal) {
    return {
      ratio: 0,
      scorePercent: 0,
      changedFromOriginal: false,
      metrics: {
        lineCount, longLineCount, hasTodo, hasComments, hasDebugLeftover, hasPlaceholder, identicalToOriginal,
      },
      notes,
    };
  }

  const checks: Array<[boolean, number, string]> = [
    [!hasTodo, 0.15, 'Remove TODO/FIXME/HACK markers before submitting.'],
    [trimmed && lineCount <= 400, 0.15, 'Keep the solution focused; avoid leaving large blocks of unused code.'],
    [trimmed && longLineCount === 0, 0.15, 'Break very long lines into readable statements.'],
    [hasComments, 0.1, 'Add a short comment that explains a non-obvious fix or invariant.'],
    [!hasDebugLeftover, 0.15, 'Remove leftover debug print statements.'],
    [!hasPlaceholder, 0.15, 'Replace placeholder code with a real implementation.'],
  ];

  let ratio = changed;
  for (const [ok, weight, note] of checks) {
    if (ok) ratio += weight;
    else notes.push(note);
  }
  ratio = clamp(ratio, 0, 1);

  // Superficial edits must not earn quality marks when the code is still
  // functionally wrong: scale the static ratio by the functional pass ratio.
  const effectiveRatio = ratio * functionalRatio;
  if (functionalRatio === 0 && ratio > 0) {
    notes.push('Code-quality marks are scaled by functional correctness; no tests pass yet.');
  }

  return {
    ratio: effectiveRatio,
    scorePercent: round2(effectiveRatio * 100),
    changedFromOriginal: trimmed !== '' && !identicalToOriginal,
    metrics: {
      lineCount,
      longLineCount,
      hasTodo,
      hasComments,
      hasDebugLeftover,
      hasPlaceholder,
      identicalToOriginal,
    },
    notes,
  };
}

export interface EvaluationInput {
  snapshot: any;
  language: string;
  submittedCode: string;
  originalBuggyCode?: string;
  outcomes: TestOutcome[];
  elapsedSeconds: number;
  hintPenalty?: number;
}

export interface EvaluationResult {
  engineVersion: string;
  compilationStatus: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE';
  runtimeStatus: 'OK' | 'COMPILE_ERROR' | 'RUNTIME_ERROR' | 'TIMEOUT' | 'MEMORY_LIMIT' | 'PROVIDER_ERROR';
  testSummary: {
    total: number;
    passed: number;
    failed: number;
    publicTotal: number;
    publicPassed: number;
    hiddenTotal: number;
    hiddenPassed: number;
  };
  criterionScores: Array<{ key: string; label: string; earned: number; maxMarks: number; detail: string }>;
  performance: { avgRuntimeMs: number; maxRuntimeMs: number; maxMemoryKb: number | null; timeLimitMs: number };
  codeQuality: CodeQualityAnalysis;
  hintPenalty: number;
  finalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
}

function criteriaFromConfig(snapshot: any): { criteria: CriterionConfig[]; maxMarks: number; config: any } {
  const config = { ...DEFAULT_EVALUATION_CONFIG, ...(snapshot?.evaluationConfig ?? {}) };
  const criteria: CriterionConfig[] = Array.isArray(config.criteria) && config.criteria.length
    ? config.criteria.map((c: any) => ({
        key: String(c.key || ''),
        label: String(c.label || ''),
        maxMarks: Math.max(0, Number(c.maxMarks) || 0),
      }))
    : DEFAULT_CRITERIA.map(c => ({ ...c }));
  const maxMarks = Math.max(1, Number(config.maxMarks) || Number(snapshot?.maxMarks) || 100);
  return { criteria, maxMarks, config };
}

/**
 * Authoritative scoring. Test outcomes are supplied by the server-side runner;
 * no client value and no AI output can change these numbers.
 */
export function evaluateDebuggingSubmission(input: EvaluationInput): EvaluationResult {
  const { criteria, maxMarks, config } = criteriaFromConfig(input.snapshot);
  const outcomes = input.outcomes || [];

  const publicOutcomes = outcomes.filter(o => o.visibility === 'public');
  const hiddenOutcomes = outcomes.filter(o => o.visibility === 'hidden');
  const edgeOutcomes = outcomes.filter(o => o.group === 'edge' || o.group === 'boundary');
  const functionalRatio = ratioFor(outcomes);
  const visibleRatio = publicOutcomes.length ? ratioFor(publicOutcomes) : functionalRatio;
  const hiddenRatio = hiddenOutcomes.length ? ratioFor(hiddenOutcomes) : functionalRatio;
  const edgeRatio = edgeOutcomes.length ? ratioFor(edgeOutcomes) : functionalRatio;

  const quality = analyzeCodeQuality({
    submittedCode: input.submittedCode,
    originalCode: input.originalBuggyCode,
    outcomes,
  });

  const timeLimitMs = Math.max(500, Number(config.timeoutMs) || 5000);
  const runtimeMsList = outcomes.map(o => Math.max(0, Number(o.runtimeMs) || 0));
  const avgRuntimeMs = runtimeMsList.length ? Math.round(runtimeMsList.reduce((a, b) => a + b, 0) / runtimeMsList.length) : 0;
  const maxRuntimeMs = runtimeMsList.length ? Math.max(...runtimeMsList) : 0;
  const memories = outcomes.map(o => o.memoryKb).filter((m): m is number => typeof m === 'number' && m > 0);
  const maxMemoryKb = memories.length ? Math.max(...memories) : null;
  const anyTimeout = outcomes.some(o => o.status === 'timeout');
  const anyMemory = outcomes.some(o => o.status === 'memory_limit');
  let performanceRatio = 0;
  if (functionalRatio > 0 && !anyTimeout && !anyMemory) {
    const speedFactor = maxRuntimeMs <= timeLimitMs * 0.5
      ? 1
      : maxRuntimeMs <= timeLimitMs * 0.8
        ? 0.85
        : 0.7;
    performanceRatio = functionalRatio * speedFactor;
  }

  const durationSeconds = Math.max(1, (Number(input.snapshot?.durationMinutes) || 30) * 60);
  const usedRatio = Math.max(0, Number(input.elapsedSeconds) || 0) / durationSeconds;
  const timeFactor = usedRatio <= 0.35 ? 1 : usedRatio <= 0.65 ? 0.85 : usedRatio <= 1 ? 0.7 : 0.5;
  const timeRatio = functionalRatio * timeFactor;

  const ratioForCriterion = (key: string): { ratio: number; detail: string } => {
    switch (key) {
      case 'visible_tests':
        return { ratio: visibleRatio, detail: `${publicOutcomes.filter(o => o.passed).length}/${publicOutcomes.length} visible tests passed` };
      case 'hidden_tests':
        return { ratio: hiddenRatio, detail: `${hiddenOutcomes.filter(o => o.passed).length}/${hiddenOutcomes.length} hidden tests passed` };
      case 'edge_cases': {
        const list = edgeOutcomes.length ? edgeOutcomes : outcomes;
        return { ratio: edgeRatio, detail: `${list.filter(o => o.passed).length}/${list.length} edge and boundary tests passed` };
      }
      case 'code_quality':
        return { ratio: quality.ratio, detail: `Static quality score ${quality.scorePercent}% (scaled by functional correctness)` };
      case 'performance':
        return {
          ratio: performanceRatio,
          detail: anyTimeout
            ? 'At least one test timed out'
            : `Max runtime ${maxRuntimeMs} ms (limit ${timeLimitMs} ms)`,
        };
      case 'time_efficiency':
        return {
          ratio: timeRatio,
          detail: `${Math.round(usedRatio * 100)}% of the time limit used`,
        };
      default:
        return { ratio: hiddenOutcomes.length ? hiddenRatio : visibleRatio, detail: 'Tests-based criterion' };
    }
  };

  const criterionScores = criteria.map(c => {
    const { ratio, detail } = ratioForCriterion(c.key);
    const earned = round2(Math.max(0, Math.min(1, ratio)) * c.maxMarks);
    return { key: c.key, label: c.label || c.key, earned, maxMarks: c.maxMarks, detail };
  });

  const rawTotal = criterionScores.reduce((s, c) => s + c.earned, 0);
  const hintPenalty = Math.max(0, round2(Number(input.hintPenalty) || 0));
  const finalScore = round2(clamp(rawTotal - hintPenalty, 0, maxMarks));
  const percentage = round2((finalScore / maxMarks) * 100);

  const compileFailed = outcomes.some(o => o.status === 'compile_error');
  const providerFailed = outcomes.some(o => o.status === 'provider_error');
  const runtimeFailed = outcomes.some(o => o.status === 'runtime_error');
  const timedOut = outcomes.some(o => o.status === 'timeout');
  const memoryFailed = outcomes.some(o => o.status === 'memory_limit');

  const compilationStatus: EvaluationResult['compilationStatus'] = compileFailed
    ? 'FAILED'
    : outcomes.length > 0
      ? 'PASSED'
      : 'NOT_APPLICABLE';
  const runtimeStatus: EvaluationResult['runtimeStatus'] = providerFailed
    ? 'PROVIDER_ERROR'
    : compileFailed
      ? 'COMPILE_ERROR'
      : timedOut
        ? 'TIMEOUT'
        : memoryFailed
          ? 'MEMORY_LIMIT'
          : runtimeFailed
            ? 'RUNTIME_ERROR'
            : 'OK';

  const passedCount = outcomes.filter(o => o.passed).length;
  const testSummary = {
    total: outcomes.length,
    passed: passedCount,
    failed: outcomes.length - passedCount,
    publicTotal: publicOutcomes.length,
    publicPassed: publicOutcomes.filter(o => o.passed).length,
    hiddenTotal: hiddenOutcomes.length,
    hiddenPassed: hiddenOutcomes.filter(o => o.passed).length,
  };

  const passingPercentage = Math.max(0, Number(config.passingPercentage) || 40);
  return {
    engineVersion: EVALUATION_ENGINE_VERSION,
    compilationStatus,
    runtimeStatus,
    testSummary,
    criterionScores,
    performance: { avgRuntimeMs, maxRuntimeMs, maxMemoryKb, timeLimitMs },
    codeQuality: quality,
    hintPenalty,
    finalScore,
    maxMarks,
    percentage,
    passed: percentage >= passingPercentage,
  };
}

export interface AiFeedbackInput {
  title: string;
  statement: string;
  language: string;
  problemType: string;
  originalBuggyCode: string;
  submittedCode: string;
  tests: { passed: number; failed: number; hiddenPassed: number; hiddenTotal: number };
  criterionScores: Array<{ label: string; earned: number; maxMarks: number }>;
  runtimeStatus: string;
}

/**
 * Gemini-assisted feedback. It explains the attempt and suggests improvements,
 * but never touches the authoritative score. Failures return available:false.
 */
export async function generateAiFeedback(input: AiFeedbackInput): Promise<AiFeedback> {
  try {
    const prompt = [
      'You are an expert code-debugging mentor for the AETHER placement training platform.',
      'Return ONLY valid JSON with this exact schema:',
      '{"summary": string, "originalBugs": string[], "whatYouFixed": string[], "remainingIssues": string[], "alternativeFixes": string[], "qualitySuggestions": string[], "improvementSuggestions": string[]}',
      'Keep each array to at most 5 short, specific items. Do not invent test results. Do not change or dispute the scores.',
      '',
      `Problem: ${input.title}`,
      `Type: ${input.problemType}`,
      `Language: ${input.language}`,
      `Problem statement:\n${input.statement.slice(0, 2500)}`,
      `Original buggy code:\n${input.originalBuggyCode.slice(0, 3500)}`,
      `Candidate submitted code:\n${input.submittedCode.slice(0, 3500)}`,
      `Test summary: passed=${input.tests.passed}, failed=${input.tests.failed}, hidden passed=${input.tests.hiddenPassed}/${input.tests.hiddenTotal}.`,
      `Runtime status: ${input.runtimeStatus}.`,
      `Criterion scores: ${JSON.stringify(input.criterionScores)}.`,
      '',
      'Explain what the original bugs were, what the candidate fixed, what still fails (if anything), and give alternative fixes and quality improvements.',
    ].join('\n');

    const raw = await generateJson(prompt, 30000);
    const validated = validateAiFeedbackPayload(raw);
    if (!validated) {
      return emptyAiFeedback('AI returned feedback that did not match the required schema.');
    }
    return { available: true, ...validated };
  } catch (err: any) {
    logger.warn('[debugging] AI feedback unavailable:', err?.message || err);
    return emptyAiFeedback(err?.message || 'AI feedback is unavailable.');
  }
}
