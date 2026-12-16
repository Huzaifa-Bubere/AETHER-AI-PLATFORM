import mongoose from 'mongoose';
import { DebuggingProblem } from '../models/DebuggingProblem';
import { DebuggingAttempt } from '../models/DebuggingAttempt';
import {
  BUG_CATEGORIES,
  BUG_SEVERITIES,
  DEBUGGING_DIFFICULTIES,
  DEBUGGING_LANGUAGE_KEYS,
  DEBUGGING_LANGUAGE_MAP,
  DEBUGGING_LIMITS,
  DEBUGGING_PROBLEM_TYPES,
  DEBUGGING_TEST_GROUPS,
  DEBUGGING_TEST_VISIBILITIES,
  DEBUGGING_TOPICS,
  DEFAULT_CRITERIA,
  DEFAULT_EVALUATION_CONFIG,
  EVALUATION_CRITERIA_KEYS,
} from '../constants';
import {
  DebuggingHttpError,
  byteLength,
  escapeRegex,
  isValidObjectId,
  pickString,
  round2,
  slugify,
  toStringArray,
} from './utils';
import { normalizeOutput } from './utils';

const FILE_NAME_RE = /^[A-Za-z0-9._-]{1,60}$/;

function bad(message: string): never {
  throw new DebuggingHttpError(400, message);
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

function toNumber(value: unknown, fallback: number, min: number, max: number, field: string): number {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    bad(`${field} must be a number between ${min} and ${max}`);
  }
  return n;
}

function parseDate(value: unknown, field: string): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) bad(`${field} must be a valid date`);
  return d;
}

function normalizeFiles(rawTemplate: any, language: string, fallbackFileName: string): Array<{ name: string; content: string; isEntry: boolean }> {
  let rawFiles = Array.isArray(rawTemplate?.files) ? rawTemplate.files : [];
  if (rawFiles.length === 0 && typeof rawTemplate?.buggyCode === 'string') {
    rawFiles = [{ name: rawTemplate.entryPoint || fallbackFileName, content: rawTemplate.buggyCode, isEntry: true }];
  }
  if (rawFiles.length === 0) bad(`Language ${language} needs at least one source file.`);
  if (rawFiles.length > DEBUGGING_LIMITS.maxFilesPerTemplate) {
    bad(`Language ${language} has too many files (max ${DEBUGGING_LIMITS.maxFilesPerTemplate}).`);
  }
  const seen = new Set<string>();
  const files = rawFiles.map((f: any, i: number) => {
    const name = String(f?.name || (i === 0 ? fallbackFileName : `file${i}`)).trim();
    if (!FILE_NAME_RE.test(name)) bad(`Invalid file name '${name}' for language ${language}.`);
    if (seen.has(name)) bad(`Duplicate file name '${name}' for language ${language}.`);
    seen.add(name);
    const content = typeof f?.content === 'string' ? f.content : '';
    if (!content.trim()) bad(`File '${name}' for language ${language} is empty.`);
    if (byteLength(content) > DEBUGGING_LIMITS.maxFileBytes) {
      bad(`File '${name}' for language ${language} exceeds the size limit.`);
    }
    return { name, content, isEntry: Boolean(f?.isEntry) };
  });
  const entryMarks = files.filter(f => f.isEntry);
  if (entryMarks.length === 0) files[0].isEntry = true;
  else if (entryMarks.length > 1) entryMarks.forEach((f, i) => { f.isEntry = i === 0; });
  return files;
}

function normalizeTemplates(rawTemplates: any, supportedLanguages: string[]): any[] {
  if (!Array.isArray(rawTemplates)) bad('languageTemplates must be an array.');
  if (rawTemplates.length === 0) bad('At least one language template is required.');
  if (rawTemplates.length > DEBUGGING_LIMITS.maxTemplates) bad('Too many language templates.');
  const seen = new Set<string>();
  const templates = rawTemplates.map((t: any) => {
    const language = String(t?.language || '').trim().toLowerCase();
    const def = DEBUGGING_LANGUAGE_MAP[language];
    if (!def) bad(`Unsupported language in languageTemplates: '${language}'.`);
    if (seen.has(language)) bad(`Duplicate language template for '${language}'.`);
    seen.add(language);
    if (supportedLanguages.length && !supportedLanguages.includes(language)) {
      bad(`Language '${language}' has a template but is not in supportedLanguages.`);
    }
    const files = normalizeFiles(t, language, def.fileName);
    const entry = files.find(f => f.isEntry)!;
    const entryPoint = String(t?.entryPoint || entry.name).trim();
    if (!files.some(f => f.name === entryPoint)) {
      bad(`Entry point '${entryPoint}' does not match any file for language '${language}'.`);
    }
    const referenceSolution = typeof t?.referenceSolution === 'string' ? t.referenceSolution : '';
    if (byteLength(referenceSolution) > DEBUGGING_LIMITS.maxFileBytes) {
      bad(`Reference solution for '${language}' exceeds the size limit.`);
    }
    const starterCodeVersion = Math.max(1, Math.floor(Number(t?.starterCodeVersion) || 1));
    return {
      language,
      runtimeVersion: pickString(t?.runtimeVersion).slice(0, 60),
      entryPoint,
      starterCodeVersion,
      files,
      referenceSolution,
    };
  });
  if (supportedLanguages.length) {
    for (const lang of supportedLanguages) {
      if (!seen.has(lang)) bad(`Missing language template for supported language '${lang}'.`);
    }
  }
  return templates;
}

function normalizeTestCases(rawTests: any): any[] {
  if (rawTests === undefined || rawTests === null) return [];
  if (!Array.isArray(rawTests)) bad('testCases must be an array.');
  return rawTests.map((raw: any, i: number) => {
    const visibility = String(raw?.visibility || 'public').toLowerCase();
    if (!DEBUGGING_TEST_VISIBILITIES.includes(visibility as any)) bad(`Invalid test visibility on test ${i + 1}.`);
    const group = String(raw?.group || 'normal').toLowerCase();
    if (!DEBUGGING_TEST_GROUPS.includes(group as any)) bad(`Invalid test group on test ${i + 1}.`);
    const validationMode = ['exact', 'json', 'custom'].includes(String(raw?.validationMode))
      ? String(raw.validationMode)
      : 'exact';
    const input = typeof raw?.input === 'string' ? raw.input : String(raw?.input ?? '');
    const expectedOutput = typeof raw?.expectedOutput === 'string' ? raw.expectedOutput : String(raw?.expectedOutput ?? '');
    if (byteLength(input) > DEBUGGING_LIMITS.maxTestInputBytes) bad(`Test ${i + 1} input is too large.`);
    if (byteLength(expectedOutput) > DEBUGGING_LIMITS.maxTestOutputBytes) bad(`Test ${i + 1} expected output is too large.`);
    if (!expectedOutput.trim() && validationMode !== 'custom' && input.trim()) bad(`Test ${i + 1} needs an expected output.`);
    const weight = Math.max(0.1, Math.min(10, Number(raw?.weight) || 1));
    const timeoutMs = Math.max(0, Math.min(30000, Number(raw?.timeoutMs) || 0));
    const label = String(raw?.label || '').trim().slice(0, 80);
    const customValidator = typeof raw?.customValidator === 'string' ? raw.customValidator.slice(0, 2000) : '';
    const doc: any = { label, group, visibility, input, expectedOutput, validationMode, customValidator, weight, timeoutMs };
    if (raw?._id && isValidObjectId(String(raw._id))) doc._id = raw._id;
    return doc;
  });
}

function normalizeHints(rawHints: any): any[] {
  if (rawHints === undefined || rawHints === null) return [];
  if (!Array.isArray(rawHints)) bad('hints must be an array.');
  if (rawHints.length > DEBUGGING_LIMITS.maxHints) bad(`Too many hints (max ${DEBUGGING_LIMITS.maxHints}).`);
  const usedIds = new Set<string>();
  return rawHints
    .map((h: any, i: number) => {
      const text = typeof h?.text === 'string' ? h.text.trim() : '';
      if (!text) bad(`Hint ${i + 1} needs text.`);
      if (text.length > 1500) bad(`Hint ${i + 1} is too long.`);
      let hintId = String(h?.hintId || `hint-${i + 1}`).trim().slice(0, 60);
      if (!hintId || usedIds.has(hintId)) hintId = `hint-${i + 1}-${i}`;
      usedIds.add(hintId);
      return {
        hintId,
        order: i + 1,
        text,
        availableAfterMinutes: Math.max(0, Math.min(600, Number(h?.availableAfterMinutes) || 0)),
        penaltyMarks: Math.max(0, Math.min(100, Number(h?.penaltyMarks) || 0)),
        isActive: h?.isActive !== false,
      };
    })
    .sort((a, b) => a.order - b.order);
}

function normalizeBugConfig(raw: any): { showCount: boolean; bugs: any[] } {
  const input = raw ?? {};
  const bugsRaw = Array.isArray(input.bugs) ? input.bugs : [];
  if (bugsRaw.length > DEBUGGING_LIMITS.maxBugs) bad(`Too many bugs (max ${DEBUGGING_LIMITS.maxBugs}).`);
  const bugs = bugsRaw.map((b: any, i: number) => {
    const category = String(b?.category || 'logic');
    if (!BUG_CATEGORIES.includes(category as any)) bad(`Invalid bug category on bug ${i + 1}.`);
    const severity = String(b?.severity || 'medium');
    if (!BUG_SEVERITIES.includes(severity as any)) bad(`Invalid bug severity on bug ${i + 1}.`);
    const lineStart = Math.max(0, Math.floor(Number(b?.lineStart) || 0));
    const lineEnd = Math.max(0, Math.floor(Number(b?.lineEnd) || 0));
    return {
      bugId: String(b?.bugId || `bug-${i + 1}`).trim().slice(0, 60),
      category,
      severity,
      description: pickString(b?.description).slice(0, 1000),
      internalExplanation: pickString(b?.internalExplanation).slice(0, 3000),
      file: pickString(b?.file).slice(0, 80),
      lineStart,
      lineEnd: lineEnd >= lineStart ? lineEnd : lineStart,
      expectedCorrection: pickString(b?.expectedCorrection).slice(0, 2000),
      marks: Math.max(0, Math.min(500, Number(b?.marks) || 0)),
    };
  });
  return { showCount: toBool(input.showCount, false), bugs };
}

function normalizeEvaluationConfig(raw: any, maxMarksRaw: unknown): any {
  const input = raw && typeof raw === 'object' ? raw : {};
  const maxMarks = toNumber(input.maxMarks ?? maxMarksRaw, DEFAULT_EVALUATION_CONFIG.maxMarks, 1, DEBUGGING_LIMITS.maxMarksCeiling, 'maxMarks');
  const rawCriteria = Array.isArray(input.criteria) && input.criteria.length ? input.criteria : DEFAULT_CRITERIA;
  if (rawCriteria.length > DEBUGGING_LIMITS.maxCriteria) bad(`Too many evaluation criteria (max ${DEBUGGING_LIMITS.maxCriteria}).`);
  const seenKeys = new Set<string>();
  const criteria = rawCriteria.map((c: any, i: number) => {
    const key = String(c?.key || '').trim();
    if (!EVALUATION_CRITERIA_KEYS.includes(key as any)) bad(`Invalid evaluation criterion key on criterion ${i + 1}.`);
    if (seenKeys.has(key)) bad(`Duplicate evaluation criterion '${key}'.`);
    seenKeys.add(key);
    const marks = Number(c?.maxMarks);
    if (!Number.isFinite(marks) || marks < 0 || marks > maxMarks) {
      bad(`Criterion '${key}' maxMarks must be between 0 and ${maxMarks}.`);
    }
    return {
      key,
      label: String(c?.label || DEFAULT_CRITERIA.find(d => d.key === key)?.label || key).slice(0, 120),
      maxMarks: round2(marks),
    };
  });
  const total = round2(criteria.reduce((s, c) => s + c.maxMarks, 0));
  if (Math.abs(total - maxMarks) > 0.01) {
    bad(`Evaluation criteria total (${total}) must equal maxMarks (${maxMarks}).`);
  }
  const hintPenaltyMarks = toNumber(input.hintPenaltyMarks, DEFAULT_EVALUATION_CONFIG.hintPenaltyMarks, 0, maxMarks, 'hintPenaltyMarks');
  return {
    criteria,
    maxMarks,
    hintsEnabled: toBool(input.hintsEnabled, DEFAULT_EVALUATION_CONFIG.hintsEnabled),
    hintPenaltyMarks,
    hintsVisibleAfterSubmission: toBool(input.hintsVisibleAfterSubmission, DEFAULT_EVALUATION_CONFIG.hintsVisibleAfterSubmission),
    showBugCount: toBool(input.showBugCount, DEFAULT_EVALUATION_CONFIG.showBugCount),
    showBugCategories: toBool(input.showBugCategories, DEFAULT_EVALUATION_CONFIG.showBugCategories),
    showBuggyCodeAfterSubmit: toBool(input.showBuggyCodeAfterSubmit, DEFAULT_EVALUATION_CONFIG.showBuggyCodeAfterSubmit),
    showUserCodeAfterSubmit: toBool(input.showUserCodeAfterSubmit, DEFAULT_EVALUATION_CONFIG.showUserCodeAfterSubmit),
    showBugDescriptionsAfterSubmit: toBool(input.showBugDescriptionsAfterSubmit, DEFAULT_EVALUATION_CONFIG.showBugDescriptionsAfterSubmit),
    showReferenceSolutionAfterSubmit: toBool(input.showReferenceSolutionAfterSubmit, DEFAULT_EVALUATION_CONFIG.showReferenceSolutionAfterSubmit),
    aiFeedbackEnabled: toBool(input.aiFeedbackEnabled, DEFAULT_EVALUATION_CONFIG.aiFeedbackEnabled),
    runLimit: Math.floor(toNumber(input.runLimit, DEFAULT_EVALUATION_CONFIG.runLimit, 1, 100, 'runLimit')),
    timeoutMs: Math.floor(toNumber(input.timeoutMs, DEFAULT_EVALUATION_CONFIG.timeoutMs, 500, 30000, 'timeoutMs')),
    maxSourceBytes: Math.floor(toNumber(input.maxSourceBytes, DEFAULT_EVALUATION_CONFIG.maxSourceBytes, 1000, DEBUGGING_LIMITS.maxSourceBytes, 'maxSourceBytes')),
    passingPercentage: toNumber(input.passingPercentage, DEFAULT_EVALUATION_CONFIG.passingPercentage, 0, 100, 'passingPercentage'),
    responseTimeoutMs: Math.floor(toNumber(input.responseTimeoutMs, DEFAULT_EVALUATION_CONFIG.responseTimeoutMs, 0, 10000, 'responseTimeoutMs')),
  };
}

/** Validate and normalize an admin problem payload. Throws DebuggingHttpError(400). */
export function buildProblemPayload(input: any, opts: { existingSlug?: string } = {}): any {
  const raw = input && typeof input === 'object' ? input : {};
  const title = pickString(raw.title).trim();
  if (!title) bad('Title is required.');
  if (title.length > DEBUGGING_LIMITS.maxTitleLength) bad('Title is too long.');
  let slug = slugify(pickString(raw.slug) || title);
  if (!slug) slug = `debugging-problem-${Date.now()}`;
  if (opts.existingSlug === '__duplicate__' && slug) slug = `${slug}-copy`.slice(0, 80);

  const shortDescription = pickString(raw.shortDescription).slice(0, 2000);
  const problemStatement = pickString(raw.problemStatement);
  if (problemStatement.length > DEBUGGING_LIMITS.maxStatementLength) bad('Problem statement is too long.');
  const expectedBehavior = pickString(raw.expectedBehavior).slice(0, 8000);
  const inputFormat = pickString(raw.inputFormat).slice(0, 4000);
  const outputFormat = pickString(raw.outputFormat).slice(0, 4000);
  const constraints = toStringArray(raw.constraints, DEBUGGING_LIMITS.maxConstraints);
  const instructions = toStringArray(raw.instructions, DEBUGGING_LIMITS.maxInstructions);
  const examplesRaw = Array.isArray(raw.examples) ? raw.examples.slice(0, DEBUGGING_LIMITS.maxExamples) : [];
  const examples = examplesRaw.map((e: any) => ({
    input: pickString(e?.input).slice(0, 4000),
    output: pickString(e?.output).slice(0, 4000),
    explanation: pickString(e?.explanation).slice(0, 4000),
  }));

  const difficulty = String(raw.difficulty || 'Easy');
  if (!DEBUGGING_DIFFICULTIES.includes(difficulty as any)) bad(`Difficulty must be one of: ${DEBUGGING_DIFFICULTIES.join(', ')}`);
  const category = String(raw.category || '').trim();
  if (!category) bad('Category (topic) is required.');
  if (!DEBUGGING_TOPICS.includes(category as any)) bad(`Category must be one of: ${DEBUGGING_TOPICS.join(', ')}`);
  const problemType = String(raw.problemType || 'logical');
  if (!DEBUGGING_PROBLEM_TYPES.includes(problemType as any)) bad(`Invalid problemType '${problemType}'.`);
  const tags = toStringArray(raw.tags, DEBUGGING_LIMITS.maxTags).map(t => t.slice(0, 40));

  let supportedLanguages = toStringArray(raw.supportedLanguages, DEBUGGING_LIMITS.maxTemplates).map(l => l.toLowerCase());
  supportedLanguages = Array.from(new Set(supportedLanguages));
  for (const lang of supportedLanguages) {
    if (!DEBUGGING_LANGUAGE_KEYS.includes(lang)) bad(`Unsupported language '${lang}'.`);
  }
  const languageTemplates = normalizeTemplates(raw.languageTemplates, supportedLanguages);
  if (supportedLanguages.length === 0) supportedLanguages = languageTemplates.map(t => t.language);

  const testCases = normalizeTestCases(raw.testCases);
  const publicCount = testCases.filter(t => t.visibility === 'public').length;
  const hiddenCount = testCases.filter(t => t.visibility === 'hidden').length;
  if (publicCount > DEBUGGING_LIMITS.maxPublicTests) bad(`Too many public tests (max ${DEBUGGING_LIMITS.maxPublicTests}).`);
  if (hiddenCount > DEBUGGING_LIMITS.maxHiddenTests) bad(`Too many hidden tests (max ${DEBUGGING_LIMITS.maxHiddenTests}).`);

  const bugConfig = normalizeBugConfig(raw.bugConfig);
  const evaluationConfig = normalizeEvaluationConfig(raw.evaluationConfig, raw.maxMarks);
  if (bugConfig.showCount && bugConfig.bugs.length === 0) {
    // Allowed to hide the count until bugs exist; keep false to avoid showing "0 bugs".
    bugConfig.showCount = false;
  }
  if (bugConfig.showCount) evaluationConfig.showBugCount = true;
  const hints = normalizeHints(raw.hints);

  const estimatedMinutes = Math.floor(toNumber(raw.estimatedMinutes, 20, 1, 600, 'estimatedMinutes'));
  const durationMinutes = Math.floor(toNumber(raw.durationMinutes, 30, 5, DEBUGGING_LIMITS.maxDurationMinutes, 'durationMinutes'));
  const maxAttempts = Math.floor(toNumber(raw.maxAttempts, 5, 1, DEBUGGING_LIMITS.maxAttempts, 'maxAttempts'));
  const availableFrom = parseDate(raw.availableFrom, 'availableFrom');
  const availableUntil = parseDate(raw.availableUntil, 'availableUntil');
  if (availableFrom && availableUntil && availableUntil <= availableFrom) bad('availableUntil must be after availableFrom.');
  const visibility = raw.visibility === 'HIDDEN' ? 'HIDDEN' : 'PUBLIC';

  return {
    title,
    slug,
    shortDescription,
    problemStatement,
    expectedBehavior,
    inputFormat,
    outputFormat,
    constraints,
    instructions,
    examples,
    difficulty,
    category,
    tags,
    problemType,
    supportedLanguages,
    languageTemplates,
    testCases,
    bugConfig,
    evaluationConfig,
    hints,
    estimatedMinutes,
    durationMinutes,
    maxMarks: evaluationConfig.maxMarks,
    maxAttempts,
    isPublished: toBool(raw.isPublished, false),
    visibility,
    availableFrom,
    availableUntil,
  };
}

function publishProblems(problem: any): void {
  if (!Array.isArray(problem.languageTemplates) || problem.languageTemplates.length === 0) {
    throw new DebuggingHttpError(400, 'Cannot publish: add at least one language template.');
  }
  for (const lang of problem.supportedLanguages || []) {
    if (!problem.languageTemplates.some((t: any) => t.language === lang)) {
      throw new DebuggingHttpError(400, `Cannot publish: missing language template for '${lang}'.`);
    }
  }
  const publicTests = (problem.testCases || []).filter((t: any) => t.visibility === 'public');
  const hiddenTests = (problem.testCases || []).filter((t: any) => t.visibility === 'hidden');
  if (publicTests.length === 0) throw new DebuggingHttpError(400, 'Cannot publish: add at least one public test case.');
  if (hiddenTests.length === 0) throw new DebuggingHttpError(400, 'Cannot publish: add at least one hidden test case.');
  for (const t of publicTests) {
    if (!String(t.expectedOutput || '').trim() && t.validationMode !== 'custom') {
      throw new DebuggingHttpError(400, 'Cannot publish: every public test needs an expected output.');
    }
  }
  const cfg = problem.evaluationConfig || {};
  const total = (cfg.criteria || []).reduce((s: number, c: any) => s + (Number(c.maxMarks) || 0), 0);
  if (Math.abs(total - Number(cfg.maxMarks || problem.maxMarks)) > 0.01) {
    throw new DebuggingHttpError(400, 'Cannot publish: evaluation criteria must add up to maxMarks.');
  }
}

// ── Admin service functions ──────────────────────────────────────────────────

export async function listAdminProblems(filters: { search?: string; status?: string; topic?: string } = {}) {
  const query: any = {};
  if (filters.status === 'published') query.isPublished = true;
  if (filters.status === 'draft') { query.isPublished = false; query.archived = { $ne: true }; }
  if (filters.status === 'archived') query.archived = true;
  if (filters.status !== 'archived') query.archived = { $ne: true };
  if (filters.topic) query.category = filters.topic;
  if (filters.search) {
    const safe = escapeRegex(filters.search);
    query.$or = [
      { title: { $regex: safe, $options: 'i' } },
      { shortDescription: { $regex: safe, $options: 'i' } },
      { tags: { $regex: safe, $options: 'i' } },
    ];
  }
  const docs = await DebuggingProblem.find(query).sort({ updatedAt: -1 }).lean();
  const ids = docs.map((d: any) => d._id);
  const attemptCounts = await DebuggingAttempt.aggregate([
    { $match: { problemId: { $in: ids } } },
    { $group: { _id: '$problemId', count: { $sum: 1 } } },
  ]);
  const countMap = new Map<string, number>(attemptCounts.map((a: any) => [String(a._id), a.count]));
  return docs.map((d: any) => ({ ...d, attemptsCount: countMap.get(String(d._id)) ?? 0 }));
}

export async function getAdminProblem(problemId: string) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const doc = await DebuggingProblem.findById(problemId).lean();
  if (!doc) throw new DebuggingHttpError(404, 'Problem not found');
  return doc;
}

async function ensureUniqueSlug(slug: string, excludeId?: string) {
  const query: any = { slug };
  if (excludeId) query._id = { $ne: excludeId };
  const existing = await DebuggingProblem.findOne(query).select('_id').lean();
  if (existing) throw new DebuggingHttpError(409, `A problem with slug '${slug}' already exists.`);
}

export async function createProblemAdmin(payload: any, adminId: string | null) {
  const built = buildProblemPayload(payload);
  await ensureUniqueSlug(built.slug);
  const doc = await DebuggingProblem.create({
    ...built,
    version: 1,
    archived: false,
    createdBy: adminId && isValidObjectId(adminId) ? adminId : null,
    updatedBy: adminId && isValidObjectId(adminId) ? adminId : null,
  });
  return doc.toObject();
}

export async function updateProblemAdmin(problemId: string, payload: any, adminId: string | null) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const existing = await DebuggingProblem.findById(problemId).lean();
  if (!existing) throw new DebuggingHttpError(404, 'Problem not found');
  const built = buildProblemPayload(payload);
  await ensureUniqueSlug(built.slug, problemId);
  if (built.isPublished) publishProblems(built);
  const updated = await DebuggingProblem.findByIdAndUpdate(
    problemId,
    {
      $set: {
        ...built,
        version: Math.max(1, Number(existing.version) || 1) + 1,
        archived: false,
        updatedBy: adminId && isValidObjectId(adminId) ? adminId : null,
      },
    },
    { new: true },
  ).lean();
  return updated;
}

export async function deleteProblemAdmin(problemId: string) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const existing = await DebuggingProblem.findById(problemId).lean();
  if (!existing) throw new DebuggingHttpError(404, 'Problem not found');
  const attempts = await DebuggingAttempt.countDocuments({ problemId });
  if (attempts > 0) {
    await DebuggingProblem.updateOne({ _id: problemId }, { $set: { archived: true, isPublished: false } });
    return { archived: true, deleted: false, message: 'Problem has attempts, so it was archived instead of deleted.' };
  }
  await DebuggingProblem.deleteOne({ _id: problemId });
  return { archived: false, deleted: true, message: 'Problem deleted.' };
}

export async function duplicateProblemAdmin(problemId: string, adminId: string | null) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const existing: any = await DebuggingProblem.findById(problemId).lean();
  if (!existing) throw new DebuggingHttpError(404, 'Problem not found');
  const copyInput = {
    ...existing,
    title: `${existing.title} (Copy)`.slice(0, DEBUGGING_LIMITS.maxTitleLength),
    slug: '',
    isPublished: false,
    version: 1,
  };
  // Slug is derived from the copy title; guarantee uniqueness with a suffix.
  const built = buildProblemPayload({ ...copyInput, slug: `${existing.slug || 'problem'}-copy` });
  let candidateSlug = built.slug;
  let n = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await DebuggingProblem.findOne({ slug: candidateSlug }).select('_id').lean()) {
    candidateSlug = `${built.slug}-${n}`.slice(0, 80);
    n += 1;
  }
  const doc = await DebuggingProblem.create({
    ...built,
    slug: candidateSlug,
    isPublished: false,
    archived: false,
    version: 1,
    createdBy: adminId && isValidObjectId(adminId) ? adminId : null,
    updatedBy: adminId && isValidObjectId(adminId) ? adminId : null,
  });
  return doc.toObject();
}

async function loadProblemOrThrow(problemId: string) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const doc: any = await DebuggingProblem.findById(problemId).lean();
  if (!doc) throw new DebuggingHttpError(404, 'Problem not found');
  return doc;
}

export async function publishProblemAdmin(problemId: string, adminId: string | null) {
  const doc = await loadProblemOrThrow(problemId);
  publishProblems(doc);
  const updated = await DebuggingProblem.findByIdAndUpdate(
    problemId,
    { $set: { isPublished: true, archived: false, updatedBy: adminId && isValidObjectId(adminId) ? adminId : null } },
    { new: true },
  ).lean();
  return updated;
}

export async function unpublishProblemAdmin(problemId: string, adminId: string | null) {
  await loadProblemOrThrow(problemId);
  const updated = await DebuggingProblem.findByIdAndUpdate(
    problemId,
    { $set: { isPublished: false, updatedBy: adminId && isValidObjectId(adminId) ? adminId : null } },
    { new: true },
  ).lean();
  return updated;
}

export async function archiveProblemAdmin(problemId: string, adminId: string | null) {
  await loadProblemOrThrow(problemId);
  const updated = await DebuggingProblem.findByIdAndUpdate(
    problemId,
    { $set: { archived: true, isPublished: false, updatedBy: adminId && isValidObjectId(adminId) ? adminId : null } },
    { new: true },
  ).lean();
  return updated;
}

/** Add test cases to an existing problem (the dedicated admin endpoint). */
export async function addTestCaseAdmin(problemId: string, rawTestCases: any, adminId: string | null) {
  const doc = await loadProblemOrThrow(problemId);
  const incoming = Array.isArray(rawTestCases) ? rawTestCases : [rawTestCases];
  const merged = [...(doc.testCases || []), ...incoming];
  const built = buildProblemPayload({ ...doc, testCases: merged });
  const updated = await DebuggingProblem.findByIdAndUpdate(
    problemId,
    {
      $set: {
        testCases: built.testCases,
        version: Math.max(1, Number(doc.version) || 1) + 1,
        updatedBy: adminId && isValidObjectId(adminId) ? adminId : null,
      },
    },
    { new: true },
  ).lean();
  return updated;
}

/** Preview payload: what a candidate would see before starting (no hidden data). */
export async function previewProblemAdmin(problemId: string) {
  const doc = await loadProblemOrThrow(problemId);
  return publicProblemDetail(doc, null);
}

// ── Candidate-facing service functions ───────────────────────────────────────

export function userProblemFilter(now = new Date()): any {
  return {
    isPublished: true,
    archived: { $ne: true },
    visibility: 'PUBLIC',
    $and: [
      { $or: [{ availableFrom: null }, { availableFrom: { $lte: now } }] },
      { $or: [{ availableUntil: null }, { availableUntil: { $gte: now } }] },
    ],
  };
}

export function isProblemAvailable(problem: any, now = new Date()): { available: boolean; reason?: string } {
  if (!problem || !problem.isPublished || problem.archived) return { available: false, reason: 'This problem is not published.' };
  if (problem.visibility === 'HIDDEN') return { available: false, reason: 'This problem is not available.' };
  if (problem.availableFrom && new Date(problem.availableFrom) > now) return { available: false, reason: 'This problem is not available yet.' };
  if (problem.availableUntil && new Date(problem.availableUntil) < now) return { available: false, reason: 'This problem is no longer available.' };
  return { available: true };
}

export function publicLanguageTemplates(templates: any[]): any[] {
  return (templates || []).map(t => {
    const def = DEBUGGING_LANGUAGE_MAP[t.language];
    return {
      language: t.language,
      label: def?.label || t.language,
      monaco: def?.monaco || 'plaintext',
      runtimeVersion: t.runtimeVersion || '',
      entryPoint: t.entryPoint || (t.files?.[0]?.name ?? def?.fileName ?? ''),
      starterCodeVersion: t.starterCodeVersion || 1,
      files: (t.files || []).map((f: any) => ({
        name: f.name,
        content: f.content,
        isEntry: Boolean(f.isEntry),
      })),
    };
  });
}

export function publicTestCases(tests: any[]): any[] {
  return (tests || [])
    .filter(t => t.visibility === 'public')
    .map((t, i) => ({
      id: t._id ? String(t._id) : `public-${i + 1}`,
      index: i + 1,
      label: t.label || `Test ${i + 1}`,
      group: t.group || 'normal',
      input: t.input ?? '',
      expectedOutput: t.expectedOutput ?? '',
      weight: Number(t.weight) || 1,
    }));
}

function configuredLanguageKeys(problem: any): string[] {
  const templates = Array.isArray(problem.languageTemplates) ? problem.languageTemplates : [];
  const supported = Array.isArray(problem.supportedLanguages) ? problem.supportedLanguages : [];
  const keys = supported.length ? supported : templates.map((t: any) => t.language);
  return keys.filter((k: string) => DEBUGGING_LANGUAGE_KEYS.includes(k));
}

function summarizeDueTo(attempts: any[]) {
  const evaluated = attempts.filter(a => a.status === 'EVALUATED');
  const inProgress = attempts.find(a => a.status === 'IN_PROGRESS');
  const best = evaluated
    .filter(a => typeof a.percentage === 'number')
    .sort((a, b) => b.percentage - a.percentage)[0];
  return {
    attemptsCount: attempts.length,
    completedCount: evaluated.length,
    bestScore: best ? { score: best.score, maxMarks: best.maxMarks, percentage: best.percentage, attemptId: String(best._id) } : null,
    inProgressAttemptId: inProgress ? String(inProgress._id) : null,
    lastAttemptAt: attempts[0]?.startedAt ?? null,
    lastStatus: attempts[0]?.status ?? null,
    progressStatus: inProgress ? 'IN_PROGRESS' : evaluated.length ? 'COMPLETED' : attempts.length ? 'IN_PROGRESS' : 'NOT_STARTED',
  };
}

export async function listUserProblems(userId: string, filters: { difficulty?: string; topic?: string; category?: string; language?: string; search?: string } = {}) {
  const query: any = { ...userProblemFilter() };
  if (filters.difficulty) {
    const d = String(filters.difficulty);
    const normalized = DEBUGGING_DIFFICULTIES.find(x => x.toLowerCase() === d.toLowerCase());
    if (normalized) query.difficulty = normalized;
  }
  const topic = filters.topic || filters.category;
  if (topic && (DEBUGGING_TOPICS as readonly string[]).includes(topic)) query.category = topic;
  if (filters.language) query.supportedLanguages = String(filters.language).toLowerCase();
  if (filters.search) {
    const safe = escapeRegex(filters.search);
    query.$and = [
      ...(query.$and ?? []),
      {
        $or: [
          { title: { $regex: safe, $options: 'i' } },
          { shortDescription: { $regex: safe, $options: 'i' } },
          { tags: { $regex: safe, $options: 'i' } },
        ],
      },
    ];
  }

  const docs = await DebuggingProblem.find(query)
    .select('title slug shortDescription difficulty category tags problemType supportedLanguages estimatedMinutes durationMinutes maxMarks maxAttempts evaluationConfig bugConfig languageTemplates version')
    .sort({ difficulty: 1, createdAt: 1 })
    .lean();
  const ids = docs.map((d: any) => d._id);
  const attempts = await DebuggingAttempt.find({ userId, problemId: { $in: ids } })
    .select('problemId status score maxMarks percentage attemptNumber startedAt submittedAt')
    .sort({ startedAt: -1 })
    .lean();
  const attemptsByProblem = new Map<string, any[]>();
  for (const a of attempts as any[]) {
    const key = String(a.problemId);
    const list = attemptsByProblem.get(key) ?? [];
    list.push(a);
    attemptsByProblem.set(key, list);
  }

  const problems = docs.map((p: any) => {
    const cfg = { ...DEFAULT_EVALUATION_CONFIG, ...(p.evaluationConfig || {}) };
    const showCount = Boolean(cfg.showBugCount || p.bugConfig?.showCount);
    const bugCount = (p.bugConfig?.bugs || []).length;
    const bugCategories = Array.from(new Set((p.bugConfig?.bugs || []).map((b: any) => b.category)));
    return {
      id: String(p._id),
      title: p.title,
      slug: p.slug,
      shortDescription: p.shortDescription || '',
      difficulty: p.difficulty,
      category: p.category,
      topic: p.category,
      tags: p.tags || [],
      problemType: p.problemType,
      languages: configuredLanguageKeys(p),
      estimatedMinutes: p.estimatedMinutes ?? 20,
      durationMinutes: p.durationMinutes ?? 30,
      maxMarks: p.maxMarks ?? 100,
      maxAttempts: p.maxAttempts ?? 5,
      bugCount: showCount ? bugCount : null,
      bugCategories: cfg.showBugCategories ? bugCategories : [],
      version: p.version ?? 1,
      progress: summarizeDueTo(attemptsByProblem.get(String(p._id)) ?? []),
    };
  });

  const evaluated = (attempts as any[]).filter(a => a.status === 'EVALUATED' && typeof a.percentage === 'number');
  const percentages = evaluated.map(a => a.percentage);
  return {
    problems,
    filters: {
      difficulties: DEBUGGING_DIFFICULTIES,
      topics: DEBUGGING_TOPICS,
      languages: DEBUGGING_LANGUAGE_KEYS.map(k => ({ key: k, label: DEBUGGING_LANGUAGE_MAP[k].label })),
    },
    statistics: {
      totalProblems: problems.length,
      attemptedProblems: problems.filter(p => p.progress.attemptsCount > 0).length,
      completedProblems: problems.filter(p => p.progress.completedCount > 0).length,
      totalAttempts: attempts.length,
      averagePercentage: percentages.length
        ? round2(percentages.reduce((a, b) => a + b, 0) / percentages.length)
        : null,
      bestPercentage: percentages.length ? round2(Math.max(...percentages)) : null,
    },
  };
}

/** Candidate-safe problem detail. Hidden tests, bug metadata and reference solutions never leave the server. */
export function publicProblemDetail(problem: any, progress: any, extra: { user?: any } = {}) {
  const cfg = { ...DEFAULT_EVALUATION_CONFIG, ...(problem.evaluationConfig || {}) };
  const bugs = problem.bugConfig?.bugs || [];
  const activeHints = (problem.hints || [])
    .filter((h: any) => h.isActive !== false)
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
  const templates = publicLanguageTemplates(problem.languageTemplates);
  return {
    id: String(problem._id),
    title: problem.title,
    slug: problem.slug,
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
    topic: problem.category,
    tags: problem.tags || [],
    problemType: problem.problemType,
    estimatedMinutes: problem.estimatedMinutes ?? 20,
    durationMinutes: problem.durationMinutes ?? 30,
    maxMarks: problem.maxMarks ?? 100,
    maxAttempts: problem.maxAttempts ?? 5,
    version: problem.version ?? 1,
    languages: templates.map(t => ({
      key: t.language,
      label: t.label,
      monaco: t.monaco,
      runtimeVersion: t.runtimeVersion,
      entryPoint: t.entryPoint,
    })),
    templates,
    publicTestCases: publicTestCases(problem.testCases),
    hintsEnabled: cfg.hintsEnabled !== false && activeHints.length > 0,
    hints: cfg.hintsEnabled !== false
      ? activeHints.map((h: any, i: number) => ({
          index: i,
          hintId: h.hintId,
          order: h.order || i + 1,
          availableAfterMinutes: h.availableAfterMinutes || 0,
          penaltyMarks: Number(h.penaltyMarks) || 0,
        }))
      : [],
    bugCount: (cfg.showBugCount || problem.bugConfig?.showCount) ? bugs.length : null,
    bugCategories: cfg.showBugCategories ? Array.from(new Set(bugs.map((b: any) => b.category))) : [],
    availableFrom: problem.availableFrom ?? null,
    availableUntil: problem.availableUntil ?? null,
    progress: progress ?? null,
  };
}

export async function getUserProblem(userId: string, problemId: string) {
  if (!isValidObjectId(problemId)) throw new DebuggingHttpError(404, 'Problem not found');
  const problem: any = await DebuggingProblem.findOne({ _id: problemId, ...userProblemFilter() }).lean();
  if (!problem) throw new DebuggingHttpError(404, 'Problem not found');
  const attempts = await DebuggingAttempt.find({ userId, problemId })
    .select('status score maxMarks percentage attemptNumber startedAt submittedAt')
    .sort({ startedAt: -1 })
    .lean();
  return publicProblemDetail(problem, summarizeDueTo(attempts as any[]));
}

// Exported for tests.
export { normalizeOutput };
