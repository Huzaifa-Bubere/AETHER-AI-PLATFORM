import { DebuggingProblem } from '../models/DebuggingProblem';
import { DebuggingAttempt } from '../models/DebuggingAttempt';
import { DebuggingEvaluation } from '../models/DebuggingEvaluation';
import {
  DEBUGGING_LIMITS,
  DEBUGGING_LANGUAGE_MAP,
  DEFAULT_EVALUATION_CONFIG,
} from '../constants';
import { recordActivity } from '../../services/activity.service';
import {
  DebuggingHttpError,
  byteLength,
  clamp,
  isValidObjectId,
  round2,
} from './utils';
import {
  isProblemAvailable,
  publicLanguageTemplates,
  publicTestCases,
  userProblemFilter,
} from './problem.service';
import {
  composeProgram,
  runTests,
  type TestOutcome,
} from './execution.service';
import {
  emptyAiFeedback,
  evaluateDebuggingSubmission,
  generateAiFeedback,
} from './evaluation.service';

function configOf(attemptOrSnapshot: any): any {
  const snapshot = attemptOrSnapshot?.snapshot ?? attemptOrSnapshot ?? {};
  return { ...DEFAULT_EVALUATION_CONFIG, ...(snapshot.evaluationConfig ?? {}) };
}

function templateFor(snapshot: any, language: string) {
  return (snapshot?.languageTemplates || []).find((t: any) => t.language === language) || null;
}

function templateFiles(template: any): Array<{ name: string; content: string }> {
  return (template?.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' }));
}

function templateEntryCode(template: any): string {
  if (!template) return '';
  const entry = (template.files || []).find((f: any) => f.name === template.entryPoint)
    || (template.files || []).find((f: any) => f.isEntry)
    || (template.files || [])[0];
  return entry?.content ?? '';
}

function templateOriginalCode(template: any): string {
  if (!template) return '';
  return composeProgram(templateFiles(template), templateEntryCode(template), template.entryPoint);
}

function nowMs(): number {
  return Date.now();
}

function remainingSeconds(attempt: any, now = nowMs()): number {
  if (attempt.status !== 'IN_PROGRESS') return 0;
  const expires = new Date(attempt.expiresAt).getTime();
  return Math.max(0, Math.floor((expires - now) / 1000));
}

function elapsedSeconds(attempt: any, at = nowMs()): number {
  const started = new Date(attempt.startedAt).getTime();
  return Math.max(0, Math.floor((at - started) / 1000));
}

function publicHints(attempt: any, now = nowMs()) {
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  if (cfg.hintsEnabled === false) return [];
  const revealed = attempt.revealedHints || [];
  const activeHints = (snapshot.hints || [])
    .filter((h: any) => h.isActive !== false)
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
  const elapsedMinutes = elapsedSeconds(attempt, now) / 60;
  return activeHints.map((h: any, index: number) => {
    const hit = revealed.find((r: any) => r.hintIndex === index);
    const previousRevealed = index === 0 || revealed.some((r: any) => r.hintIndex === index - 1);
    return {
      index,
      hintId: h.hintId || `hint-${index + 1}`,
      order: h.order || index + 1,
      availableAfterMinutes: h.availableAfterMinutes || 0,
      penaltyMarks: Number(h.penaltyMarks) > 0 ? Number(h.penaltyMarks) : Number(cfg.hintPenaltyMarks) || 0,
      revealed: Boolean(hit),
      available: attempt.status === 'IN_PROGRESS' && !hit && previousRevealed && elapsedMinutes >= (h.availableAfterMinutes || 0),
      text: hit ? h.text : undefined,
    };
  });
}

function problemSummaryFromSnapshot(snapshot: any) {
  const cfg = configOf(snapshot);
  return {
    id: String(snapshot.problemId ?? ''),
    title: snapshot.title || '',
    shortDescription: snapshot.shortDescription || '',
    problemStatement: snapshot.problemStatement || '',
    expectedBehavior: snapshot.expectedBehavior || '',
    inputFormat: snapshot.inputFormat || '',
    outputFormat: snapshot.outputFormat || '',
    constraints: snapshot.constraints || [],
    instructions: snapshot.instructions || [],
    examples: snapshot.examples || [],
    difficulty: snapshot.difficulty || 'Easy',
    category: snapshot.category || '',
    topic: snapshot.category || '',
    tags: snapshot.tags || [],
    problemType: snapshot.problemType || 'logical',
    estimatedMinutes: snapshot.estimatedMinutes ?? 20,
    durationMinutes: snapshot.durationMinutes ?? 30,
    maxMarks: snapshot.maxMarks ?? 100,
    bugCount: cfg.showBugCount ? (snapshot.bugConfig?.bugs || []).length : null,
    bugCategories: cfg.showBugCategories
      ? Array.from(new Set((snapshot.bugConfig?.bugs || []).map((b: any) => b.category)))
      : [],
    templates: publicLanguageTemplates(snapshot.languageTemplates || []),
    publicTestCases: publicTestCases(snapshot.testCases || []),
  };
}

export function publicAttempt(attempt: any, now = nowMs()) {
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  const problem = problemSummaryFromSnapshot(snapshot);
  return {
    id: String(attempt._id),
    problemId: String(attempt.problemId),
    problemVersion: attempt.problemVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    language: attempt.language,
    sourceCode: attempt.sourceCode ?? '',
    files: (attempt.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' })),
    drafts: (attempt.drafts || []).map((d: any) => ({
      language: d.language,
      sourceCode: d.sourceCode ?? '',
      files: (d.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' })),
      updatedAt: d.updatedAt,
    })),
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt ?? null,
    submittedAt: attempt.submittedAt ?? null,
    expiresAt: attempt.expiresAt,
    serverTime: new Date(now).toISOString(),
    timeRemainingSeconds: remainingSeconds(attempt, now),
    timeLimitSeconds: (Number(snapshot.durationMinutes) || 30) * 60,
    timeSpentSeconds: attempt.timeSpentSeconds ?? 0,
    maxMarks: attempt.maxMarks ?? snapshot.maxMarks ?? 100,
    score: attempt.score ?? null,
    percentage: attempt.percentage ?? null,
    runCount: attempt.runCount ?? 0,
    runLimit: Number(cfg.runLimit) || 20,
    hints: publicHints(attempt, now),
    evaluationId: attempt.evaluationId ? String(attempt.evaluationId) : null,
    problem,
    problemIdForResult: String(attempt.problemId),
  };
}

async function ownedAttempt(userId: string, attemptId: string) {
  if (!isValidObjectId(attemptId)) throw new DebuggingHttpError(404, 'Attempt not found');
  const attempt = await DebuggingAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw new DebuggingHttpError(404, 'Attempt not found');
  return attempt;
}

function buildSnapshot(problem: any): any {
  return {
    problemId: problem._id,
    version: problem.version ?? 1,
    title: problem.title,
    shortDescription: problem.shortDescription || '',
    problemStatement: problem.problemStatement || '',
    expectedBehavior: problem.expectedBehavior || '',
    inputFormat: problem.inputFormat || '',
    outputFormat: problem.outputFormat || '',
    constraints: problem.constraints || [],
    instructions: problem.instructions || [],
    examples: problem.examples || [],
    difficulty: problem.difficulty,
    category: problem.category,
    tags: problem.tags || [],
    problemType: problem.problemType,
    estimatedMinutes: problem.estimatedMinutes ?? 20,
    durationMinutes: problem.durationMinutes ?? 30,
    maxMarks: problem.maxMarks ?? 100,
    maxAttempts: problem.maxAttempts ?? 5,
    evaluationConfig: { ...DEFAULT_EVALUATION_CONFIG, ...(problem.evaluationConfig || {}) },
    hints: (problem.hints || []).map((h: any) => (typeof h.toObject === 'function' ? h.toObject() : h)),
    languageTemplates: (problem.languageTemplates || []).map((t: any) => (typeof t.toObject === 'function' ? t.toObject() : t)),
    testCases: (problem.testCases || []).map((t: any) => (typeof t.toObject === 'function' ? t.toObject() : t)),
    bugConfig: problem.bugConfig
      ? (typeof problem.bugConfig.toObject === 'function' ? problem.bugConfig.toObject() : problem.bugConfig)
      : { showCount: false, bugs: [] },
  };
}

export async function startAttempt(userId: string, problemId: string, requestedLanguage?: string) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const problem: any = await DebuggingProblem.findOne({ _id: problemId, ...userProblemFilter() }).lean();
  if (!problem) throw new DebuggingHttpError(404, 'Problem not found');
  const availability = isProblemAvailable(problem);
  if (!availability.available) throw new DebuggingHttpError(403, availability.reason || 'Problem is not available.');

  // Resume an in-progress attempt instead of creating a second one.
  const existing = await DebuggingAttempt.findOne({ userId, problemId, status: 'IN_PROGRESS' }).sort({ startedAt: -1 });
  if (existing) {
    if (new Date(existing.expiresAt).getTime() <= nowMs()) {
      await finalizeExpiredAttempt(existing);
      const refreshed = await DebuggingAttempt.findById(existing._id);
      return { attempt: publicAttempt(refreshed), resumed: true, expired: true };
    }
    return { attempt: publicAttempt(existing), resumed: true, expired: false };
  }

  const maxAttempts = Math.max(1, Number(problem.maxAttempts) || 5);
  const usedAttempts = await DebuggingAttempt.countDocuments({
    userId,
    problemId,
    status: { $in: ['EVALUATED', 'SUBMITTED', 'IN_PROGRESS'] },
  });
  if (usedAttempts >= maxAttempts) {
    throw new DebuggingHttpError(403, `Maximum attempts reached (${maxAttempts}).`);
  }

  const last = await DebuggingAttempt.findOne({ userId, problemId }).sort({ attemptNumber: -1 }).select('attemptNumber').lean();
  const attemptNumber = (Number((last as any)?.attemptNumber) || 0) + 1;

  const templateList = problem.languageTemplates || [];
  if (!templateList.length) throw new DebuggingHttpError(400, 'This problem has no language templates.');
  const language = (requestedLanguage && templateList.some((t: any) => t.language === requestedLanguage))
    ? requestedLanguage
    : templateList[0].language;
  const template = templateFor({ languageTemplates: templateList }, language);
  const files = templateFiles(template);
  const sourceCode = templateEntryCode(template);

  const startedAt = new Date();
  const durationMinutes = Math.max(1, Number(problem.durationMinutes) || 30);
  const expiresAt = new Date(startedAt.getTime() + durationMinutes * 60 * 1000);
  const snapshot = buildSnapshot(problem);
  const cfg = snapshot.evaluationConfig;

  const attempt = await DebuggingAttempt.create({
    userId,
    problemId,
    problemVersion: problem.version ?? 1,
    attemptNumber,
    status: 'IN_PROGRESS',
    language,
    sourceCode,
    files,
    drafts: [{ language, sourceCode, files, updatedAt: startedAt }],
    startedAt,
    lastSavedAt: startedAt,
    expiresAt,
    maxMarks: cfg.maxMarks ?? problem.maxMarks ?? 100,
    runCount: 0,
    snapshot,
  });

  return { attempt: publicAttempt(attempt), resumed: false, expired: false };
}

function normalizeSubmissionPayload(attempt: any, payload: any, opts: { keepExisting?: boolean } = {}) {
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  const requestedLanguage = payload?.language ? String(payload.language).toLowerCase() : attempt.language;
  const template = templateFor(snapshot, requestedLanguage);
  if (!template) throw new DebuggingHttpError(400, `Language '${requestedLanguage}' is not supported by this problem.`);

  let files: Array<{ name: string; content: string }> | null = null;
  if (Array.isArray(payload?.files)) {
    files = payload.files.slice(0, DEBUGGING_LIMITS.maxFilesPerTemplate).map((f: any, i: number) => ({
      name: String(f?.name || `file${i}`).slice(0, 60),
      content: typeof f?.content === 'string' ? f.content : '',
    }));
    const total = files.reduce((s, f) => s + byteLength(f.content), 0);
    const maxBytes = Math.max(Number(cfg.maxSourceBytes) || DEBUGGING_LIMITS.maxSourceBytes, DEBUGGING_LIMITS.maxSourceBytes);
    if (total > maxBytes) throw new DebuggingHttpError(400, 'Source code exceeds the size limit.');
  }

  let sourceCode: string | undefined;
  if (typeof payload?.sourceCode === 'string') sourceCode = payload.sourceCode;
  if (!files && sourceCode === undefined && opts.keepExisting) {
    return {
      language: requestedLanguage,
      sourceCode: attempt.sourceCode ?? '',
      files: (attempt.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' })),
      template,
    };
  }

  const languageSwitched = requestedLanguage !== attempt.language;
  if (!files && sourceCode === undefined && languageSwitched) {
    // Switching language with no explicit code loads that language's buggy template.
    files = templateFiles(template);
    sourceCode = templateEntryCode(template);
  }
  if (!files) {
    const currentFiles = (attempt.files || []).length && !languageSwitched
      ? (attempt.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' }))
      : templateFiles(template);
    if (currentFiles.length > 1) {
      const code = sourceCode ?? attempt.sourceCode ?? '';
      files = currentFiles.map((f: any) => (
        f.name === template.entryPoint ? { name: f.name, content: code } : f
      ));
    } else {
      files = [{
        name: currentFiles[0]?.name || template.entryPoint || 'main.txt',
        content: sourceCode ?? attempt.sourceCode ?? '',
      }];
    }
  }
  if (sourceCode === undefined) {
    const entry = files.find(f => f.name === template.entryPoint) || files[files.length - 1];
    sourceCode = entry?.content ?? '';
  }
  const maxBytes = Math.max(Number(cfg.maxSourceBytes) || DEBUGGING_LIMITS.maxSourceBytes, DEBUGGING_LIMITS.maxSourceBytes);
  if (byteLength(sourceCode) > maxBytes || files.reduce((s, f) => s + byteLength(f.content), 0) > maxBytes) {
    throw new DebuggingHttpError(400, 'Source code exceeds the size limit.');
  }
  return { language: requestedLanguage, sourceCode, files, template };
}

function composedSubmissionCode(attempt: any, sourceCode: string, files: Array<{ name: string; content: string }>) {
  const template = templateFor(attempt.snapshot, attempt.language);
  if (files && files.length > 1) return composeProgram(files, sourceCode, template?.entryPoint);
  return sourceCode;
}

function rememberDraft(attempt: any, next: { language: string; sourceCode: string; files: Array<{ name: string; content: string }> }) {
  const at = new Date();
  const drafts = (attempt.drafts || []).filter((d: any) => d.language !== next.language);
  drafts.push({ language: next.language, sourceCode: next.sourceCode, files: next.files, updatedAt: at });
  return drafts;
}

export async function saveAttempt(userId: string, attemptId: string, payload: any) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new DebuggingHttpError(409, 'This attempt is already submitted and cannot be changed.');
  }
  if (new Date(attempt.expiresAt).getTime() <= nowMs()) {
    await finalizeExpiredAttempt(attempt);
    throw new DebuggingHttpError(409, 'Time is up. Your saved code was submitted.');
  }
  const next = normalizeSubmissionPayload(attempt, payload);
  const drafts = rememberDraft(attempt, next);
  const savedAt = new Date();
  await DebuggingAttempt.updateOne(
    { _id: attempt._id, status: 'IN_PROGRESS' },
    {
      $set: {
        language: next.language,
        sourceCode: next.sourceCode,
        files: next.files,
        drafts,
        lastSavedAt: savedAt,
      },
    },
  );
  return {
    savedAt,
    serverTime: savedAt.toISOString(),
    timeRemainingSeconds: remainingSeconds(attempt, savedAt.getTime()),
    language: next.language,
  };
}

export async function getAttempt(userId: string, attemptId: string) {
  let attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status === 'IN_PROGRESS' && new Date(attempt.expiresAt).getTime() <= nowMs()) {
    await finalizeExpiredAttempt(attempt);
    attempt = await DebuggingAttempt.findById(attempt._id) as any;
  }
  return { attempt: publicAttempt(attempt) };
}

/** Claim an IN_PROGRESS attempt for evaluation and finalize it with its saved code. */
async function evaluateClaimedAttempt(attempt: any, opts: { timedOut?: boolean; submittedAt?: Date } = {}) {
  const submittedAt = opts.submittedAt || new Date();
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  const template = templateFor(snapshot, attempt.language);
  const sourceCode = attempt.sourceCode ?? '';
  const files = (attempt.files || []).map((f: any) => ({ name: f.name, content: f.content ?? '' }));
  const programCode = composedSubmissionCode(attempt, sourceCode, files);
  const originalCode = templateOriginalCode(template);
  const timeoutMs = Number(cfg.timeoutMs) || 5000;

  // Run ALL tests (public + hidden) on the server. Hidden data stays in the snapshot.
  const orderedTests = [
    ...(snapshot.testCases || []).filter((t: any) => t.visibility === 'public'),
    ...(snapshot.testCases || []).filter((t: any) => t.visibility !== 'public'),
  ].map((t: any) => ({
    label: t.label || '',
    group: t.group || 'normal',
    visibility: t.visibility || 'public',
    input: t.input ?? '',
    expectedOutput: t.expectedOutput ?? '',
    validationMode: t.validationMode || 'exact',
    weight: t.weight ?? 1,
    timeoutMs: t.timeoutMs ?? 0,
  }));

  const outcomes = await runTests({
    language: attempt.language,
    sourceCode: programCode,
    tests: orderedTests,
    timeoutMs,
  });
  if (outcomes.some(o => o.status === 'provider_error')) {
    throw new DebuggingHttpError(503, 'The code execution service is unavailable. Your work is saved; please try again.');
  }

  const durationSeconds = Math.max(1, (Number(snapshot.durationMinutes) || 30) * 60);
  const spent = opts.timedOut
    ? durationSeconds
    : clamp(Math.round((submittedAt.getTime() - new Date(attempt.startedAt).getTime()) / 1000), 0, durationSeconds);
  const hintPenalty = (attempt.revealedHints || []).reduce((s: number, h: any) => s + (Number(h.penaltyMarks) || 0), 0);

  const evaluation = evaluateDebuggingSubmission({
    snapshot,
    language: attempt.language,
    submittedCode: programCode,
    originalBuggyCode: originalCode,
    outcomes,
    elapsedSeconds: spent,
    hintPenalty,
  });

  let aiFeedback = emptyAiFeedback('AI feedback is disabled for this problem.');
  if (cfg.aiFeedbackEnabled !== false) {
    aiFeedback = await generateAiFeedback({
      title: snapshot.title || 'Debugging problem',
      statement: snapshot.problemStatement || snapshot.shortDescription || '',
      language: attempt.language,
      problemType: snapshot.problemType || 'logical',
      originalBuggyCode: originalCode,
      submittedCode: programCode,
      tests: {
        passed: evaluation.testSummary.passed,
        failed: evaluation.testSummary.failed,
        hiddenPassed: evaluation.testSummary.hiddenPassed,
        hiddenTotal: evaluation.testSummary.hiddenTotal,
      },
      criterionScores: evaluation.criterionScores.map(c => ({ label: c.label, earned: c.earned, maxMarks: c.maxMarks })),
      runtimeStatus: evaluation.runtimeStatus,
    });
  }

  const persisted = await DebuggingEvaluation.create({
    attemptId: attempt._id,
    problemId: attempt.problemId,
    userId: attempt.userId,
    engineVersion: evaluation.engineVersion,
    language: attempt.language,
    submittedCode: programCode,
    compilationStatus: evaluation.compilationStatus,
    runtimeStatus: evaluation.runtimeStatus,
    testResults: outcomes.map((o: TestOutcome) => ({
      index: o.index,
      label: o.label,
      group: o.group,
      visibility: o.visibility,
      passed: o.passed,
      status: o.status,
      input: o.input,
      expectedOutput: o.expectedOutput,
      actualOutput: o.actualOutput,
      error: o.error,
      runtimeMs: o.runtimeMs,
      memoryKb: o.memoryKb,
      weight: o.weight,
    })),
    testSummary: evaluation.testSummary,
    criterionScores: evaluation.criterionScores,
    performance: evaluation.performance,
    codeQuality: evaluation.codeQuality,
    hintPenalty: evaluation.hintPenalty,
    aiFeedback,
    finalScore: evaluation.finalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    evaluatedAt: new Date(),
  });

  await DebuggingAttempt.updateOne(
    { _id: attempt._id },
    {
      $set: {
        status: 'EVALUATED',
        submittedAt,
        timeSpentSeconds: spent,
        score: evaluation.finalScore,
        percentage: evaluation.percentage,
        maxMarks: evaluation.maxMarks,
        evaluationId: persisted._id,
      },
    },
  );

  // Activity is recorded once per attempt. Never fail the submission if logging fails.
  try {
    const fresh = await DebuggingAttempt.findById(attempt._id);
    if (fresh && !(fresh as any).activityRecorded) {
      await recordActivity({
        userId: String(attempt.userId),
        eventType: 'DEBUGGING_SUBMITTED',
        entityType: 'DEBUGGING_ATTEMPT',
        entityId: String(attempt._id),
        entityLabel: snapshot.title || 'Debugging problem',
        metadata: {
          problemId: String(attempt.problemId),
          language: attempt.language,
          score: evaluation.finalScore,
          maxMarks: evaluation.maxMarks,
          percentage: evaluation.percentage,
          passed: evaluation.passed,
        },
      });
      if (evaluation.passed) {
        await recordActivity({
          userId: String(attempt.userId),
          eventType: 'DEBUGGING_SOLVED',
          entityType: 'DEBUGGING_ATTEMPT',
          entityId: String(attempt._id),
          entityLabel: snapshot.title || 'Debugging problem',
          metadata: {
            problemId: String(attempt.problemId),
            language: attempt.language,
            percentage: evaluation.percentage,
          },
        });
      }
      await DebuggingAttempt.updateOne({ _id: attempt._id }, { $set: { activityRecorded: true } });
    }
  } catch {
    /* activity logging must never break evaluation */
  }

  return persisted;
}

async function revertClaim(attemptId: any) {
  await DebuggingAttempt.updateOne(
    { _id: attemptId, status: 'SUBMITTED' },
    { $set: { status: 'IN_PROGRESS', submittedAt: null } },
  );
}

/** Atomically claim and evaluate an in-progress attempt. Duplicate requests get 409. */
async function claimAndEvaluate(attempt: any, opts: { timedOut?: boolean; payload?: any } = {}) {
  const next = opts.payload ? normalizeSubmissionPayload(attempt, opts.payload, { keepExisting: true }) : null;
  const update: any = { status: 'SUBMITTED', submittedAt: new Date() };
  if (next) {
    update.language = next.language;
    update.sourceCode = next.sourceCode;
    update.files = next.files;
    update.drafts = rememberDraft(attempt, next);
  }
  const claimed = await DebuggingAttempt.findOneAndUpdate(
    { _id: attempt._id, userId: attempt.userId, status: 'IN_PROGRESS' },
    { $set: update },
    { new: true },
  );
  if (!claimed) {
    const current = await DebuggingAttempt.findById(attempt._id).lean();
    if (current && current.status === 'EVALUATED') {
      throw new DebuggingHttpError(409, 'This attempt was already submitted.');
    }
    throw new DebuggingHttpError(409, 'This attempt is being submitted or is no longer in progress.');
  }
  try {
    const evaluation = await evaluateClaimedAttempt(claimed, { timedOut: opts.timedOut, submittedAt: update.submittedAt });
    return evaluation;
  } catch (err) {
    await revertClaim(attempt._id);
    throw err;
  }
}

async function finalizeExpiredAttempt(attempt: any) {
  try {
    await claimAndEvaluate(attempt, { timedOut: true });
  } catch (err) {
    // Another request may have finalized it already; otherwise leave it in progress.
    if (!(err instanceof DebuggingHttpError && err.status === 409)) {
      // eslint-disable-next-line no-console
      console.warn('[debugging] auto-finalize on expiry failed:', (err as any)?.message);
    }
  }
}

export async function revealHint(userId: string, attemptId: string, hintIndexRaw: number) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw new DebuggingHttpError(409, 'Hints are not available after submission.');
  if (new Date(attempt.expiresAt).getTime() <= nowMs()) {
    await finalizeExpiredAttempt(attempt);
    throw new DebuggingHttpError(409, 'Time is up. Your saved code was submitted.');
  }
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  if (cfg.hintsEnabled === false) throw new DebuggingHttpError(400, 'Hints are disabled for this problem.');
  const hintIndex = Math.floor(Number(hintIndexRaw));
  const activeHints = (snapshot.hints || [])
    .filter((h: any) => h.isActive !== false)
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
  if (!Number.isFinite(hintIndex) || hintIndex < 0 || hintIndex >= activeHints.length) {
    throw new DebuggingHttpError(400, 'Invalid hint.');
  }
  if (hintIndex >= DEBUGGING_LIMITS.maxHintsPerAttempt) {
    throw new DebuggingHttpError(400, 'Maximum hints for this attempt reached.');
  }
  const already = (attempt.revealedHints || []).find((r: any) => r.hintIndex === hintIndex);
  if (already) {
    return {
      hintIndex,
      hintId: activeHints[hintIndex].hintId,
      text: activeHints[hintIndex].text,
      penaltyMarks: already.penaltyMarks,
      alreadyRevealed: true,
      hints: publicHints(attempt),
    };
  }
  const revealedCount = (attempt.revealedHints || []).length;
  if (hintIndex !== revealedCount) {
    throw new DebuggingHttpError(400, 'Reveal hints in order, one at a time.');
  }
  const hint: any = activeHints[hintIndex];
  const elapsedMinutes = elapsedSeconds(attempt) / 60;
  if (elapsedMinutes < (hint.availableAfterMinutes || 0)) {
    throw new DebuggingHttpError(400, `This hint unlocks after ${hint.availableAfterMinutes} minutes.`);
  }
  const penaltyMarks = Number(hint.penaltyMarks) > 0 ? Number(hint.penaltyMarks) : Number(cfg.hintPenaltyMarks) || 0;
  const entry = {
    hintIndex,
    hintId: hint.hintId || `hint-${hintIndex + 1}`,
    revealedAt: new Date(),
    penaltyMarks,
  };
  const updated = await DebuggingAttempt.findOneAndUpdate(
    { _id: attempt._id, userId, status: 'IN_PROGRESS' },
    { $push: { revealedHints: entry } },
    { new: true },
  );
  if (!updated) throw new DebuggingHttpError(409, 'This attempt is no longer in progress.');
  return {
    hintIndex,
    hintId: entry.hintId,
    text: hint.text,
    penaltyMarks,
    alreadyRevealed: false,
    hints: publicHints(updated),
  };
}

export interface RunResultPayload {
  results: Array<{
    index: number;
    label: string;
    group: string;
    input: string;
    expectedOutput: string;
    actualOutput: string;
    passed: boolean;
    status: string;
    error: string;
    runtimeMs: number;
    memoryKb: number | null;
  }>;
  summary: { passed: number; total: number; compileStatus: string; runtimeStatus: string };
  runCount: number;
  runLimit: number;
  executionId: string;
}

export async function runAttemptCode(userId: string, attemptId: string, payload: any) {
  let attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new DebuggingHttpError(409, 'This attempt is already submitted and cannot be run.');
  }
  if (new Date(attempt.expiresAt).getTime() <= nowMs()) {
    await finalizeExpiredAttempt(attempt);
    throw new DebuggingHttpError(409, 'Time is up. Your saved code was submitted.');
  }
  const cfg = configOf(attempt);
  const runLimit = Math.max(1, Number(cfg.runLimit) || 20);
  const next = normalizeSubmissionPayload(attempt, payload ?? {}, { keepExisting: true });
  const drafts = rememberDraft(attempt, next);

  // Save code before execution so a provider failure never loses work.
  const updated = await DebuggingAttempt.findOneAndUpdate(
    { _id: attempt._id, userId, status: 'IN_PROGRESS', runCount: { $lt: runLimit } },
    {
      $set: {
        language: next.language,
        sourceCode: next.sourceCode,
        files: next.files,
        drafts,
        lastSavedAt: new Date(),
      },
      $inc: { runCount: 1 },
    },
    { new: true },
  );
  if (!updated) {
    const fresh = await DebuggingAttempt.findById(attempt._id).lean();
    if (fresh && fresh.status !== 'IN_PROGRESS') throw new DebuggingHttpError(409, 'This attempt is already submitted.');
    throw new DebuggingHttpError(429, `Run limit reached (${runLimit} runs per attempt).`);
  }
  attempt = updated;

  try {
    const snapshot = attempt.snapshot || {};
    const publicTests = (snapshot.testCases || []).filter((t: any) => t.visibility === 'public');
    if (publicTests.length === 0) throw new DebuggingHttpError(400, 'This problem has no visible test cases.');
    const programCode = next.files.length > 1
      ? composeProgram(next.files, next.sourceCode, next.template?.entryPoint)
      : next.sourceCode;

    const outcomes = await runTests({
      language: next.language,
      sourceCode: programCode,
      tests: publicTests.map((t: any) => ({
        label: t.label || '',
        group: t.group || 'normal',
        visibility: 'public',
        input: t.input ?? '',
        expectedOutput: t.expectedOutput ?? '',
        validationMode: t.validationMode || 'exact',
        weight: t.weight ?? 1,
        timeoutMs: t.timeoutMs ?? 0,
      })),
      timeoutMs: Number(cfg.timeoutMs) || 5000,
    });

    if (outcomes.some(o => o.status === 'provider_error')) {
      // Refund the run count: the provider failed, not the candidate.
      await DebuggingAttempt.updateOne({ _id: attempt._id }, { $inc: { runCount: -1 } });
      throw new DebuggingHttpError(503, 'The code execution service is unavailable. Your code is saved; please try again.');
    }

    const passed = outcomes.filter(o => o.passed).length;
    const compileFailed = outcomes.some(o => o.status === 'compile_error');
    const timedOut = outcomes.some(o => o.status === 'timeout');
    const runtimeFailed = outcomes.some(o => o.status === 'runtime_error' || o.status === 'memory_limit');
    const compileStatus = compileFailed ? 'FAILED' : 'PASSED';
    const runtimeStatus = compileFailed ? 'COMPILE_ERROR' : timedOut ? 'TIMEOUT' : runtimeFailed ? 'RUNTIME_ERROR' : 'OK';
    const maxRuntime = outcomes.reduce((m, o) => Math.max(m, o.runtimeMs || 0), 0);
    const memories = outcomes.map(o => o.memoryKb).filter((m): m is number => typeof m === 'number' && m > 0);
    const entry = {
      at: new Date(),
      language: next.language,
      status: compileFailed ? 'compile_error' : passed === outcomes.length ? 'passed' : 'failed',
      passed,
      total: outcomes.length,
      runtimeMs: maxRuntime,
      memoryKb: memories.length ? Math.max(...memories) : null,
      error: outcomes.find(o => o.error)?.error?.slice(0, 300) || '',
    };
    await DebuggingAttempt.updateOne(
      { _id: attempt._id },
      {
        $push: {
          executionHistory: {
            $each: [entry],
            $slice: -DEBUGGING_LIMITS.maxExecutionHistory,
          },
        },
      },
    );

    const executionId = `${String(attempt._id)}-run-${attempt.runCount}`;
    const data: RunResultPayload = {
      results: outcomes.map(o => ({
        index: o.index,
        label: o.label,
        group: o.group,
        input: o.input,
        expectedOutput: o.expectedOutput,
        actualOutput: o.actualOutput,
        passed: o.passed,
        status: o.status,
        error: o.error,
        runtimeMs: o.runtimeMs,
        memoryKb: o.memoryKb,
      })),
      summary: { passed, total: outcomes.length, compileStatus, runtimeStatus },
      runCount: attempt.runCount,
      runLimit,
      executionId,
    };
    return data;
  } catch (err) {
    if (!(err instanceof DebuggingHttpError && err.status === 503)) {
      await DebuggingAttempt.updateOne({ _id: attempt._id }, { $inc: { runCount: -1 } });
    }
    throw err;
  }
}

export async function submitAttempt(userId: string, attemptId: string, payload: any) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status === 'EVALUATED') {
    throw new DebuggingHttpError(409, 'This attempt was already submitted.');
  }
  if (attempt.status === 'SUBMITTED') {
    throw new DebuggingHttpError(409, 'This attempt is already being submitted.');
  }
  if (attempt.status !== 'IN_PROGRESS') {
    throw new DebuggingHttpError(409, 'This attempt can no longer be submitted.');
  }
  if (new Date(attempt.expiresAt).getTime() <= nowMs()) {
    await finalizeExpiredAttempt(attempt);
    const result = await getResult(userId, attemptId);
    return { ...result, autoSubmitted: true };
  }
  // Validate the payload before claiming so an invalid body cannot lock the attempt.
  normalizeSubmissionPayload(attempt, payload ?? {}, { keepExisting: true });
  await claimAndEvaluate(attempt, { timedOut: false, payload: payload ?? {} });
  return { ...(await getResult(userId, attemptId)), autoSubmitted: false };
}

function publicTestResult(t: any) {
  return {
    index: t.index,
    label: t.label || `Test ${t.index + 1}`,
    group: t.group || 'normal',
    input: t.input ?? '',
    expectedOutput: t.expectedOutput ?? '',
    actualOutput: t.actualOutput ?? '',
    passed: Boolean(t.passed),
    status: t.status || 'failed',
    error: t.error || '',
    runtimeMs: t.runtimeMs ?? 0,
    memoryKb: t.memoryKb ?? null,
  };
}

function hiddenTestResult(t: any, hiddenIndex: number) {
  // Hidden inputs, expected outputs and actual outputs are never exposed.
  return {
    index: hiddenIndex,
    label: t.label && !/input|expected/i.test(t.label) ? `Hidden test ${hiddenIndex + 1}` : `Hidden test ${hiddenIndex + 1}`,
    group: t.group || 'hidden',
    visibility: 'hidden',
    passed: Boolean(t.passed),
    status: t.status === 'passed' ? 'passed' : t.status === 'compile_error' ? 'compile_error' : t.status === 'timeout' ? 'timeout' : t.status === 'runtime_error' ? 'runtime_error' : 'failed',
    runtimeMs: t.runtimeMs ?? 0,
    memoryKb: t.memoryKb ?? null,
  };
}

export function buildResultPayload(attempt: any, evaluation: any) {
  const snapshot = attempt.snapshot || {};
  const cfg = configOf(attempt);
  const results = evaluation.testResults || [];
  const publicTests = results.filter((t: any) => t.visibility === 'public').map(publicTestResult);
  const hiddenTests = results.filter((t: any) => t.visibility !== 'public').map(hiddenTestResult);
  const template = templateFor(snapshot, attempt.language);

  const bugs = (snapshot.bugConfig?.bugs || []).map((b: any, i: number) => ({
    bugId: b.bugId || `bug-${i + 1}`,
    category: b.category,
    severity: b.severity,
    description: b.description || '',
    expectedCorrection: b.expectedCorrection || '',
    file: b.file || '',
    lineStart: b.lineStart ?? 0,
    lineEnd: b.lineEnd ?? 0,
  }));

  const activeHints = (snapshot.hints || [])
    .filter((h: any) => h.isActive !== false)
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

  return {
    attemptId: String(attempt._id),
    problemId: String(attempt.problemId),
    title: snapshot.title || '',
    shortDescription: snapshot.shortDescription || '',
    difficulty: snapshot.difficulty || 'Easy',
    category: snapshot.category || '',
    topic: snapshot.category || '',
    problemType: snapshot.problemType || 'logical',
    language: attempt.language,
    languageLabel: DEBUGGING_LANGUAGE_MAP[attempt.language]?.label || attempt.language,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    submittedAt: evaluation.evaluatedAt || attempt.submittedAt,
    timeTakenSeconds: attempt.timeSpentSeconds ?? 0,
    timeLimitMinutes: snapshot.durationMinutes ?? 30,
    score: evaluation.finalScore,
    maxMarks: evaluation.maxMarks,
    percentage: evaluation.percentage,
    passed: evaluation.passed,
    compilationStatus: evaluation.compilationStatus,
    runtimeStatus: evaluation.runtimeStatus,
    performance: evaluation.performance,
    testSummary: evaluation.testSummary,
    hintPenalty: evaluation.hintPenalty,
    evaluationBreakdown: evaluation.criterionScores || [],
    codeQuality: {
      scorePercent: evaluation.codeQuality?.scorePercent ?? 0,
      notes: evaluation.codeQuality?.notes ?? [],
      metrics: evaluation.codeQuality?.metrics ?? {},
    },
    aiFeedback: evaluation.aiFeedback || emptyAiFeedback(),
    evaluationEngineVersion: evaluation.engineVersion,
    engineVersion: evaluation.engineVersion,
    hiddenTestResults: hiddenTests,
    visibleTestResults: publicTests,
    testResults: publicTests,
    hiddenSummary: {
      total: evaluation.testSummary?.hiddenTotal ?? 0,
      passed: evaluation.testSummary?.hiddenPassed ?? 0,
    },
    // Conditional disclosures controlled by the admin configuration.
    originalBuggyCode: cfg.showBuggyCodeAfterSubmit ? templateOriginalCode(template) : null,
    userCode: cfg.showUserCodeAfterSubmit ? (evaluation.submittedCode || attempt.sourceCode || '') : null,
    bugs: cfg.showBugDescriptionsAfterSubmit ? bugs : [],
    bugCount: cfg.showBugCount || snapshot.bugConfig?.showCount ? (snapshot.bugConfig?.bugs || []).length : null,
    referenceSolution: cfg.showReferenceSolutionAfterSubmit
      ? {
          language: attempt.language,
          code: template?.referenceSolution || '',
        }
      : null,
    hints: cfg.hintsVisibleAfterSubmission !== false
      ? activeHints.map((h: any) => ({
          hintId: h.hintId,
          order: h.order,
          text: h.text,
          penaltyMarks: h.penaltyMarks ?? 0,
        }))
      : [],
    disclosure: {
      showBuggyCodeAfterSubmit: cfg.showBuggyCodeAfterSubmit !== false,
      showUserCodeAfterSubmit: cfg.showUserCodeAfterSubmit !== false,
      showBugDescriptionsAfterSubmit: cfg.showBugDescriptionsAfterSubmit !== false,
      showReferenceSolutionAfterSubmit: Boolean(cfg.showReferenceSolutionAfterSubmit),
    },
  };
}

export async function getResult(userId: string, attemptId: string, opts: { isAdmin?: boolean } = {}) {
  let attempt: any;
  if (opts.isAdmin) {
    if (!isValidObjectId(attemptId)) throw new DebuggingHttpError(404, 'Attempt not found');
    attempt = await DebuggingAttempt.findById(attemptId);
    if (!attempt) throw new DebuggingHttpError(404, 'Attempt not found');
  } else {
    attempt = await ownedAttempt(userId, attemptId);
  }
  if (attempt.status === 'IN_PROGRESS' || attempt.status === 'SUBMITTED') {
    if (!opts.isAdmin && new Date(attempt.expiresAt).getTime() <= nowMs()) {
      await finalizeExpiredAttempt(attempt);
      attempt = await DebuggingAttempt.findById(attempt._id);
    } else {
      throw new DebuggingHttpError(409, 'This attempt has not been evaluated yet.');
    }
  }
  if (attempt.status !== 'EVALUATED') throw new DebuggingHttpError(409, 'This attempt was not evaluated.');
  const evaluation: any = attempt.evaluationId
    ? await DebuggingEvaluation.findById(attempt.evaluationId).lean()
    : await DebuggingEvaluation.findOne({ attemptId: attempt._id }).lean();
  if (!evaluation) throw new DebuggingHttpError(404, 'Evaluation not found');
  return buildResultPayload(attempt, evaluation);
}

export async function getHistory(userId: string, limit = 30) {
  const attempts = await DebuggingAttempt.find({ userId })
    .select('problemId attemptNumber language status startedAt submittedAt score maxMarks percentage timeSpentSeconds snapshot.title snapshot.difficulty snapshot.category')
    .sort({ startedAt: -1 })
    .limit(Math.min(100, Math.max(1, limit)))
    .lean();
  const items = (attempts as any[]).map(a => ({
    attemptId: String(a._id),
    problemId: String(a.problemId),
    title: a.snapshot?.title || 'Debugging problem',
    difficulty: a.snapshot?.difficulty || '',
    category: a.snapshot?.category || '',
    language: a.language,
    attemptNumber: a.attemptNumber,
    status: a.status,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt ?? null,
    score: a.score ?? null,
    maxMarks: a.maxMarks ?? 100,
    percentage: a.percentage ?? null,
    timeSpentSeconds: a.timeSpentSeconds ?? 0,
  }));
  const evaluated = items.filter(i => i.status === 'EVALUATED' && typeof i.percentage === 'number');
  return {
    attempts: items,
    statistics: {
      totalAttempts: attempts.length,
      completedAttempts: evaluated.length,
      averagePercentage: evaluated.length
        ? round2(evaluated.reduce((s, i) => s + (i.percentage as number), 0) / evaluated.length)
        : null,
      bestPercentage: evaluated.length ? Math.max(...evaluated.map(i => i.percentage as number)) : null,
    },
  };
}

// ── Admin attempts + analytics ───────────────────────────────────────────────

export async function listAdminAttempts(filters: { problemId?: string; status?: string; userId?: string; page?: number; limit?: number } = {}) {
  const query: any = {};
  if (filters.problemId && isValidObjectId(filters.problemId)) query.problemId = filters.problemId;
  if (filters.userId && isValidObjectId(filters.userId)) query.userId = filters.userId;
  if (filters.status) query.status = filters.status;
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
  const [docs, total] = await Promise.all([
    DebuggingAttempt.find(query)
      .select('userId problemId problemVersion attemptNumber language status startedAt submittedAt score maxMarks percentage timeSpentSeconds runCount snapshot.title snapshot.difficulty snapshot.category')
      .sort({ startedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DebuggingAttempt.countDocuments(query),
  ]);
  const attempts = (docs as any[]).map(a => ({
    id: String(a._id),
    userId: String(a.userId),
    problemId: String(a.problemId),
    title: a.snapshot?.title || '',
    difficulty: a.snapshot?.difficulty || '',
    category: a.snapshot?.category || '',
    problemVersion: a.problemVersion,
    attemptNumber: a.attemptNumber,
    language: a.language,
    status: a.status,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt ?? null,
    score: a.score ?? null,
    maxMarks: a.maxMarks ?? 100,
    percentage: a.percentage ?? null,
    timeSpentSeconds: a.timeSpentSeconds ?? 0,
    runCount: a.runCount ?? 0,
  }));
  return { attempts, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function getAdminAttempt(attemptId: string) {
  if (!isValidObjectId(attemptId)) throw new DebuggingHttpError(404, 'Attempt not found');
  const attempt: any = await DebuggingAttempt.findById(attemptId).lean();
  if (!attempt) throw new DebuggingHttpError(404, 'Attempt not found');
  const evaluation: any = attempt.evaluationId
    ? await DebuggingEvaluation.findById(attempt.evaluationId).lean()
    : await DebuggingEvaluation.findOne({ attemptId: attempt._id }).lean();
  return {
    id: String(attempt._id),
    userId: String(attempt.userId),
    problemId: String(attempt.problemId),
    problemVersion: attempt.problemVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    language: attempt.language,
    sourceCode: attempt.sourceCode ?? '',
    files: attempt.files || [],
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    expiresAt: attempt.expiresAt,
    timeSpentSeconds: attempt.timeSpentSeconds ?? 0,
    runCount: attempt.runCount ?? 0,
    revealedHints: attempt.revealedHints || [],
    score: attempt.score,
    maxMarks: attempt.maxMarks,
    percentage: attempt.percentage,
    snapshotProblem: {
      title: attempt.snapshot?.title || '',
      difficulty: attempt.snapshot?.difficulty || '',
      category: attempt.snapshot?.category || '',
      problemType: attempt.snapshot?.problemType || '',
      durationMinutes: attempt.snapshot?.durationMinutes,
      evaluationConfig: attempt.snapshot?.evaluationConfig || {},
      bugConfig: attempt.snapshot?.bugConfig || { bugs: [] },
      languageTemplates: attempt.snapshot?.languageTemplates || [],
    },
    evaluation: evaluation
      ? {
          engineVersion: evaluation.engineVersion,
          compilationStatus: evaluation.compilationStatus,
          runtimeStatus: evaluation.runtimeStatus,
          testSummary: evaluation.testSummary,
          testResults: evaluation.testResults,
          criterionScores: evaluation.criterionScores,
          performance: evaluation.performance,
          codeQuality: evaluation.codeQuality,
          hintPenalty: evaluation.hintPenalty,
          aiFeedback: evaluation.aiFeedback,
          finalScore: evaluation.finalScore,
          maxMarks: evaluation.maxMarks,
          percentage: evaluation.percentage,
          passed: evaluation.passed,
          evaluatedAt: evaluation.evaluatedAt,
        }
      : null,
  };
}

export async function getAdminAnalytics() {
  const [problems, attempts, evaluations] = await Promise.all([
    DebuggingProblem.find({}).select('title difficulty category isPublished archived supportedLanguages version').lean(),
    DebuggingAttempt.find({})
      .select('userId problemId language status startedAt submittedAt score maxMarks percentage timeSpentSeconds snapshot.durationMinutes')
      .lean(),
    DebuggingEvaluation.find({})
      .select('problemId userId language finalScore maxMarks percentage passed testResults testSummary evaluatedAt')
      .lean(),
  ]);

  const problemMap = new Map<string, any>((problems as any[]).map(p => [String(p._id), p]));
  const evaluated = (attempts as any[]).filter(a => a.status === 'EVALUATED' && typeof a.percentage === 'number');
  const completedAttempts = (attempts as any[]).filter(a => a.status === 'EVALUATED');
  const avg = (list: number[]) => (list.length ? round2(list.reduce((a, b) => a + b, 0) / list.length) : null);

  // Per-problem stats
  const byProblem = new Map<string, { attempts: number; completed: number; percentages: number[]; passed: number }>();
  for (const a of attempts as any[]) {
    const key = String(a.problemId);
    const cur = byProblem.get(key) ?? { attempts: 0, completed: 0, percentages: [], passed: 0 };
    cur.attempts += 1;
    if (a.status === 'EVALUATED') {
      cur.completed += 1;
      if (typeof a.percentage === 'number') cur.percentages.push(a.percentage);
      if (typeof a.percentage === 'number' && a.percentage >= 40) cur.passed += 1;
    }
    byProblem.set(key, cur);
  }
  const problemStats = (problems as any[]).map(p => {
    const s = byProblem.get(String(p._id)) ?? { attempts: 0, completed: 0, percentages: [], passed: 0 };
    return {
      id: String(p._id),
      title: p.title,
      difficulty: p.difficulty,
      category: p.category,
      isPublished: Boolean(p.isPublished),
      attempts: s.attempts,
      completed: s.completed,
      averagePercentage: avg(s.percentages),
      passRate: s.completed ? round2((s.passed / s.completed) * 100) : null,
    };
  });
  const attemptedProblems = problemStats.filter(p => p.completed > 0);
  const mostDifficult = [...attemptedProblems].sort((a, b) => (a.averagePercentage ?? 101) - (b.averagePercentage ?? 101)).slice(0, 5);
  const mostFailed = [...attemptedProblems].sort((a, b) => (a.passRate ?? 101) - (b.passRate ?? 101)).slice(0, 5);

  // Language stats
  const langMap = new Map<string, { attempts: number; percentages: number[] }>();
  for (const a of attempts as any[]) {
    const cur = langMap.get(a.language) ?? { attempts: 0, percentages: [] };
    cur.attempts += 1;
    if (a.status === 'EVALUATED' && typeof a.percentage === 'number') cur.percentages.push(a.percentage);
    langMap.set(a.language, cur);
  }
  const byLanguage = Array.from(langMap.entries()).map(([language, s]) => ({
    language,
    label: DEBUGGING_LANGUAGE_MAP[language]?.label || language,
    attempts: s.attempts,
    averagePercentage: avg(s.percentages),
  })).sort((a, b) => b.attempts - a.attempts);

  // Topic stats
  const topicMap = new Map<string, { attempts: number; percentages: number[] }>();
  for (const a of attempts as any[]) {
    const topic = problemMap.get(String(a.problemId))?.category || 'Unknown';
    const cur = topicMap.get(topic) ?? { attempts: 0, percentages: [] };
    cur.attempts += 1;
    if (a.status === 'EVALUATED' && typeof a.percentage === 'number') cur.percentages.push(a.percentage);
    topicMap.set(topic, cur);
  }
  const byTopic = Array.from(topicMap.entries()).map(([topic, s]) => ({
    topic,
    attempts: s.attempts,
    averagePercentage: avg(s.percentages),
  })).sort((a, b) => b.attempts - a.attempts);

  // User-wise performance
  const userMap = new Map<string, { attempts: number; completed: number; percentages: number[]; time: number[] }>();
  for (const a of attempts as any[]) {
    const key = String(a.userId);
    const cur = userMap.get(key) ?? { attempts: 0, completed: 0, percentages: [], time: [] };
    cur.attempts += 1;
    if (a.status === 'EVALUATED') {
      cur.completed += 1;
      if (typeof a.percentage === 'number') cur.percentages.push(a.percentage);
      cur.time.push(Number(a.timeSpentSeconds) || 0);
    }
    userMap.set(key, cur);
  }

  // Test-case failure statistics (grouped by visibility and group)
  const testStats: Record<string, { passed: number; failed: number }> = {};
  for (const e of evaluations as any[]) {
    for (const t of e.testResults || []) {
      const key = `${t.visibility || 'public'}:${t.group || 'normal'}`;
      const cur = testStats[key] ?? { passed: 0, failed: 0 };
      if (t.passed) cur.passed += 1; else cur.failed += 1;
      testStats[key] = cur;
    }
  }
  const testCaseStats = Object.entries(testStats).map(([key, s]) => {
    const [visibility, group] = key.split(':');
    return { visibility, group, passed: s.passed, failed: s.failed, total: s.passed + s.failed };
  });

  const averageTimeSeconds = avg(completedAttempts.map(a => Number(a.timeSpentSeconds) || 0));
  const userRows = Array.from(userMap.entries()).map(([userId, s]) => ({
    userId,
    attempts: s.attempts,
    completed: s.completed,
    averagePercentage: avg(s.percentages),
    averageTimeSeconds: avg(s.time),
  }));

  return {
    totals: {
      totalProblems: problems.length,
      publishedProblems: problems.filter((p: any) => p.isPublished && !p.archived).length,
      archivedProblems: problems.filter((p: any) => p.archived).length,
      totalAttempts: attempts.length,
      completedAttempts: completedAttempts.length,
      inProgressAttempts: (attempts as any[]).filter(a => a.status === 'IN_PROGRESS').length,
      completionRate: attempts.length ? round2((completedAttempts.length / attempts.length) * 100) : null,
      averageScorePercentage: avg(evaluated.map(a => a.percentage)),
      averageScore: avg(evaluated.map(a => Number(a.score) || 0)),
      averageTimeSeconds,
      evaluationCount: evaluations.length,
    },
    mostDifficult,
    mostFailed,
    byLanguage,
    byTopic,
    byUser: userRows.sort((a, b) => b.attempts - a.attempts).slice(0, 50),
    testCaseStats,
    problems: problemStats,
  };
}
