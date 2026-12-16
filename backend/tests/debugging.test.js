/**
 * AETHER Debugging Round tests.
 *
 * Covers the authoritative server-side rules: problem/test/language validation,
 * evaluation configuration validation, hidden-data protection, deterministic
 * scoring, hint penalties, AI schema validation and fallback, execution adapter
 * orchestration, ownership and duplicate-submission protection, and role
 * authorization on the candidate/admin routes.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'dbg-test-access-only';
process.env.JWT_REFRESH_SECRET = 'dbg-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const { SAMPLE_PROBLEMS } = require('../dist/debugging/seed/sampleProblems');
const { DEFAULT_CRITERIA, DEFAULT_EVALUATION_CONFIG } = require('../dist/debugging/constants');
const {
  buildProblemPayload,
  publicProblemDetail,
  previewProblemAdmin,
  listUserProblems,
} = require('../dist/debugging/services/problem.service');
const {
  evaluateDebuggingSubmission,
  validateAiFeedbackPayload,
  generateAiFeedback,
  analyzeCodeQuality,
} = require('../dist/debugging/services/evaluation.service');
const {
  composeProgram,
  runTests,
  runProgram,
} = require('../dist/debugging/services/execution.service');
const attemptService = require('../dist/debugging/services/attempt.service');
const problemService = require('../dist/debugging/services/problem.service');
const { normalizeOutput } = require('../dist/debugging/services/utils');
const { codeExecutionService } = require('../dist/services/codeExecution');
const provider = require('../dist/services/ai/provider');
const { DebuggingProblem } = require('../dist/debugging/models/DebuggingProblem');
const { DebuggingAttempt } = require('../dist/debugging/models/DebuggingAttempt');
const { DebuggingEvaluation } = require('../dist/debugging/models/DebuggingEvaluation');

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';
const OTHER_ID = '507f1f77bcf86cd799439013';

afterEach(() => {
  jest.restoreAllMocks();
});

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-dbg@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

const sample = JSON.parse(JSON.stringify(SAMPLE_PROBLEMS[0]));
const builtSample = () => buildProblemPayload(sample);

function outlineFor(snapshot) {
  const cfg = { ...DEFAULT_EVALUATION_CONFIG, ...snapshot.evaluationConfig };
  return cfg;
}

function makeOutcome(overrides = {}) {
  return {
    index: 0,
    label: 'Test',
    group: 'normal',
    visibility: 'public',
    passed: true,
    status: 'passed',
    input: 'input-secret',
    expectedOutput: 'expected-secret',
    actualOutput: 'expected-secret',
    error: '',
    runtimeMs: 20,
    memoryKb: 1024,
    weight: 1,
    ...overrides,
  };
}

function snapshotFor(built, overrides = {}) {
  return {
    problemId: '507f1f77bcf86cd799439099',
    version: 1,
    title: built.title,
    difficulty: built.difficulty,
    category: built.category,
    problemType: built.problemType,
    durationMinutes: built.durationMinutes,
    maxMarks: built.maxMarks,
    evaluationConfig: built.evaluationConfig,
    hints: built.hints,
    languageTemplates: built.languageTemplates,
    testCases: built.testCases,
    bugConfig: built.bugConfig,
    ...overrides,
  };
}

function allPassingOutcomes(built) {
  return built.testCases.map((t, i) => makeOutcome({
    index: i,
    label: t.label || `Test ${i + 1}`,
    group: t.group,
    visibility: t.visibility,
    input: t.input,
    expectedOutput: t.expectedOutput,
    actualOutput: t.expectedOutput,
    passed: true,
    status: 'passed',
    weight: t.weight,
  }));
}

// ── Problem payload validation ───────────────────────────────────────────────

describe('problem payload validation', () => {
  test('normalizes a valid problem and derives supported languages', () => {
    const built = buildProblemPayload({
      ...sample,
      slug: 'Custom Slug!',
      supportedLanguages: undefined,
    });
    expect(built.slug).toBe('custom-slug');
    expect(built.supportedLanguages).toEqual(['python']);
    expect(built.languageTemplates[0].entryPoint).toBe('main.py');
    expect(built.languageTemplates[0].files).toHaveLength(1);
    expect(built.maxMarks).toBe(100);
    expect(built.evaluationConfig.criteria.reduce((s, c) => s + c.maxMarks, 0)).toBe(100);
  });

  test('rejects evaluation criteria that do not add up to maxMarks', () => {
    const payload = {
      ...sample,
      evaluationConfig: {
        ...sample.evaluationConfig,
        criteria: DEFAULT_CRITERIA.map(c => ({ ...c, maxMarks: c.key === 'hidden_tests' ? 40 : c.maxMarks })),
        maxMarks: 100,
      },
    };
    expect(() => buildProblemPayload(payload)).toThrow(/must equal maxMarks/i);
  });

  test('rejects unknown criteria keys, unsupported languages and missing templates', () => {
    expect(() => buildProblemPayload({
      ...sample,
      evaluationConfig: {
        ...sample.evaluationConfig,
        criteria: [{ key: 'made_up', maxMarks: 100 }],
        maxMarks: 100,
      },
    })).toThrow(/Invalid evaluation criterion/i);

    expect(() => buildProblemPayload({ ...sample, languageTemplates: [] })).toThrow(/At least one language template/i);

    expect(() => buildProblemPayload({
      ...sample,
      supportedLanguages: ['python', 'cpp'],
    })).toThrow(/Missing language template/i);

    expect(() => buildProblemPayload({
      ...sample,
      languageTemplates: [{ language: 'cobol', files: [{ name: 'main.cob', content: 'x' }] }],
      supportedLanguages: ['cobol'],
    })).toThrow(/Unsupported language/i);
  });

  test('rejects malformed test cases and empty expected outputs for non-empty input', () => {
    expect(() => buildProblemPayload({
      ...sample,
      testCases: [{ visibility: 'secret', input: '1', expectedOutput: '1' }],
    })).toThrow(/Invalid test visibility/i);

    expect(() => buildProblemPayload({
      ...sample,
      testCases: [{ visibility: 'public', input: '[1,2]', expectedOutput: '' }],
    })).toThrow(/needs an expected output/i);

    expect(() => buildProblemPayload({
      ...sample,
      testCases: [{ visibility: 'public', group: 'weird', input: '1', expectedOutput: '1' }],
    })).toThrow(/Invalid test group/i);

    // Empty input with empty expected output is allowed (e.g. reverse empty string).
    const ok = buildProblemPayload({
      ...sample,
      testCases: [{ visibility: 'public', input: '', expectedOutput: '' }],
    });
    expect(ok.testCases[0].expectedOutput).toBe('');
  });

  test('rejects invalid evaluation limits and hints without text', () => {
    expect(() => buildProblemPayload({
      ...sample,
      evaluationConfig: { ...sample.evaluationConfig, runLimit: 0 },
    })).toThrow(/runLimit/i);

    expect(() => buildProblemPayload({
      ...sample,
      evaluationConfig: { ...sample.evaluationConfig, passingPercentage: 120 },
    })).toThrow(/passingPercentage/i);

    expect(() => buildProblemPayload({
      ...sample,
      hints: [{ text: '   ' }],
    })).toThrow(/needs text/i);
  });
});

// ── Hidden-data protection ───────────────────────────────────────────────────

describe('candidate payload protection', () => {
  test('public detail never exposes hidden tests, bug internals or reference solutions', () => {
    const built = builtSample();
    const detail = publicProblemDetail({ ...built, _id: '507f1f77bcf86cd799439099' }, null);
    const text = JSON.stringify(detail);
    expect(detail.publicTestCases).toHaveLength(2);
    expect(text).not.toContain('Single distinct value');
    expect(text).not.toContain('Empty array');
    expect(text).not.toContain('arr.sort() reorders');
    expect(text).not.toContain('set(arr)');
    expect(text).not.toContain('referenceSolution');
    expect(detail.bugCount).toBe(3);
    expect(detail.templates[0].files[0].content).toContain('def second_largest');
  });

  test('bug count and categories are hidden unless the admin enables them', () => {
    const built = builtSample();
    built.evaluationConfig = { ...built.evaluationConfig, showBugCount: false, showBugCategories: false };
    built.bugConfig = { ...built.bugConfig, showCount: false };
    const detail = publicProblemDetail({ ...built, _id: '507f1f77bcf86cd799439099' }, null);
    expect(detail.bugCount).toBeNull();
    expect(detail.bugCategories).toEqual([]);
    expect(detail.hints.every(h => !('text' in h))).toBe(true);

    built.evaluationConfig = { ...built.evaluationConfig, showBugCategories: true };
    const detail2 = publicProblemDetail({ ...built, _id: '507f1f77bcf86cd799439099' }, null);
    expect(detail2.bugCategories.length).toBeGreaterThan(0);
  });

  test('preview uses the candidate-safe shape', async () => {
    const built = builtSample();
    jest.spyOn(DebuggingProblem, 'findById').mockReturnValue({ lean: () => Promise.resolve({ ...built, _id: '507f1f77bcf86cd799439099' }) });
    const preview = await previewProblemAdmin('507f1f77bcf86cd799439099');
    expect(JSON.stringify(preview)).not.toContain('expectedOutput":"1"');
    expect(preview.publicTestCases).toHaveLength(2);
  });

  test('user listing filters out archived and unpublished problems via query', async () => {
    const findChain = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    };
    const problemSpy = jest.spyOn(DebuggingProblem, 'find').mockReturnValue(findChain);
    jest.spyOn(DebuggingAttempt, 'find').mockReturnValue({
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    });
    const res = await listUserProblems(USER_ID, { difficulty: 'Easy', topic: 'Arrays', language: 'python' });
    const query = problemSpy.mock.calls[0][0];
    expect(query.isPublished).toBe(true);
    expect(query.archived).toEqual({ $ne: true });
    expect(query.difficulty).toBe('Easy');
    expect(query.category).toBe('Arrays');
    expect(query.supportedLanguages).toBe('python');
    expect(res.problems).toEqual([]);
  });
});

// ── Evaluation engine ────────────────────────────────────────────────────────

describe('evaluation engine', () => {
  test('a fully correct solution scores full marks and every criterion sums to maxMarks', () => {
    const built = builtSample();
    const result = evaluateDebuggingSubmission({
      snapshot: snapshotFor(built),
      language: 'python',
      submittedCode: built.languageTemplates[0].referenceSolution,
      originalBuggyCode: built.languageTemplates[0].files[0].content,
      outcomes: allPassingOutcomes(built),
      elapsedSeconds: 60,
    });
    expect(result.finalScore).toBe(100);
    expect(result.percentage).toBe(100);
    expect(result.passed).toBe(true);
    expect(result.criterionScores.reduce((s, c) => s + c.earned, 0)).toBe(100);
    expect(result.compilationStatus).toBe('PASSED');
    expect(result.runtimeStatus).toBe('OK');
  });

  test('failing hidden tests reduce the hidden criterion and keep the score authoritative', () => {
    const built = builtSample();
    const outcomes = allPassingOutcomes(built).map(o => (
      o.visibility === 'hidden' ? { ...o, passed: false, status: 'failed', actualOutput: 'wrong' } : o
    ));
    const result = evaluateDebuggingSubmission({
      snapshot: snapshotFor(built),
      language: 'python',
      submittedCode: built.languageTemplates[0].referenceSolution,
      originalBuggyCode: built.languageTemplates[0].files[0].content,
      outcomes,
      elapsedSeconds: 60,
    });
    const hidden = result.criterionScores.find(c => c.key === 'hidden_tests');
    const visible = result.criterionScores.find(c => c.key === 'visible_tests');
    expect(hidden.earned).toBe(0);
    expect(visible.earned).toBe(10);
    expect(result.finalScore).toBeLessThan(100);
    expect(result.testSummary.hiddenPassed).toBe(0);
    expect(result.testSummary.publicPassed).toBe(2);
  });

  test('hint penalties subtract from the total and never go below zero', () => {
    const built = builtSample();
    const base = {
      snapshot: snapshotFor(built),
      language: 'python',
      submittedCode: built.languageTemplates[0].referenceSolution,
      originalBuggyCode: built.languageTemplates[0].files[0].content,
      outcomes: allPassingOutcomes(built),
      elapsedSeconds: 60,
    };
    const penalized = evaluateDebuggingSubmission({ ...base, hintPenalty: 25 });
    expect(penalized.finalScore).toBe(75);
    expect(penalized.hintPenalty).toBe(25);
    const excessive = evaluateDebuggingSubmission({ ...base, hintPenalty: 500 });
    expect(excessive.finalScore).toBe(0);
    expect(excessive.percentage).toBe(0);
  });

  test('timeouts remove performance marks and set runtime status', () => {
    const built = builtSample();
    const outcomes = allPassingOutcomes(built).map((o, i) => (i === 0 ? { ...o, passed: false, status: 'timeout', runtimeMs: 5000 } : o));
    const result = evaluateDebuggingSubmission({
      snapshot: snapshotFor(built),
      language: 'python',
      submittedCode: built.languageTemplates[0].referenceSolution,
      originalBuggyCode: built.languageTemplates[0].files[0].content,
      outcomes,
      elapsedSeconds: 60,
    });
    expect(result.runtimeStatus).toBe('TIMEOUT');
    expect(result.criterionScores.find(c => c.key === 'performance').earned).toBe(0);
  });

  test('superficial edits to the buggy code earn no quality marks and no hidden marks', () => {
    const built = builtSample();
    const buggy = built.languageTemplates[0].files[0].content;
    const outcomes = built.testCases.map((t, i) => makeOutcome({
      index: i,
      group: t.group,
      visibility: t.visibility,
      passed: t.visibility === 'public',
      status: t.visibility === 'public' ? 'passed' : 'failed',
      weight: t.weight,
    }));
    const identical = evaluateDebuggingSubmission({
      snapshot: snapshotFor(built),
      language: 'python',
      submittedCode: buggy,
      originalBuggyCode: buggy,
      outcomes,
      elapsedSeconds: 60,
    });
    expect(identical.criterionScores.find(c => c.key === 'code_quality').earned).toBe(0);
    expect(identical.criterionScores.find(c => c.key === 'hidden_tests').earned).toBe(0);

    const quality = analyzeCodeQuality({
      submittedCode: `${buggy}\n# TODO fix later\n`,
      originalCode: buggy,
      outcomes,
    });
    expect(quality.metrics.hasTodo).toBe(true);
    expect(quality.changedFromOriginal).toBe(true);
    // scaled by functional pass ratio (2 of 7 tests pass)
    expect(quality.ratio).toBeLessThan(0.3);
  });

  test('AI output is schema-validated and cannot alter scores', async () => {
    expect(validateAiFeedbackPayload(null)).toBeNull();
    expect(validateAiFeedbackPayload('not json')).toBeNull();
    expect(validateAiFeedbackPayload({})).toBeNull();
    expect(validateAiFeedbackPayload({ summary: 'ok' })).toBeNull();

    const validated = validateAiFeedbackPayload({
      summary: 'You fixed the duplicate handling.',
      originalBugs: ['Returned arr[-2]', 42, ''],
      whatYouFixed: ['Used a set'],
      remainingIssues: ['Mutated input'],
      alternativeFixes: ['Use heapq.nlargest'],
      qualitySuggestions: ['Avoid sorting the input'],
      improvementSuggestions: ['Handle empty arrays early'],
      injected: { totalScore: 9999 },
    });
    expect(validated).not.toBeNull();
    expect(validated.summary).toContain('duplicate');
    expect(validated.originalBugs).toEqual(['Returned arr[-2]']);
    expect(validated.injected).toBeUndefined();

    // Without GEMINI_API_KEY the feedback service falls back cleanly.
    const fallback = await generateAiFeedback({
      title: 't', statement: 's', language: 'python', problemType: 'logical',
      originalBuggyCode: 'a', submittedCode: 'b', tests: { passed: 0, failed: 1, hiddenPassed: 0, hiddenTotal: 1 },
      criterionScores: [], runtimeStatus: 'OK',
    });
    expect(fallback.available).toBe(false);

    // Successful AI response is schema-validated.
    const aiSpy = jest.spyOn(provider, 'generateJson').mockResolvedValue({
      summary: 'Good fix.',
      originalBugs: ['Wrong boundary'],
      whatYouFixed: ['Fixed the boundary'],
      remainingIssues: [],
      alternativeFixes: ['Use a set'],
      qualitySuggestions: ['Add a comment'],
      improvementSuggestions: ['Add edge tests'],
    });
    const ok = await generateAiFeedback({
      title: 't', statement: 's', language: 'python', problemType: 'logical',
      originalBuggyCode: 'a', submittedCode: 'b', tests: { passed: 7, failed: 0, hiddenPassed: 5, hiddenTotal: 5 },
      criterionScores: [], runtimeStatus: 'OK',
    });
    expect(aiSpy).toHaveBeenCalled();
    expect(ok.available).toBe(true);
    expect(ok.summary).toBe('Good fix.');
  });
});

// ── Execution adapter ────────────────────────────────────────────────────────

describe('execution adapter', () => {
  test('composeProgram puts helper files before the entry file', () => {
    const files = [
      { name: 'helper.py', content: 'HELPER' },
      { name: 'main.py', content: 'MAIN' },
    ];
    expect(composeProgram(files, 'MAIN', 'main.py')).toBe('HELPER\n\nMAIN');
    expect(composeProgram([], 'SINGLE')).toBe('SINGLE');
  });

  test('normalizeOutput compares JSON, whitespace and Python literals consistently', () => {
    expect(normalizeOutput('[1, 2, 3]')).toBe(normalizeOutput('[1,2,3]'));
    expect(normalizeOutput('None')).toBe('null');
    expect(normalizeOutput('True')).toBe('true');
    expect(normalizeOutput(' hello ')).toBe('hello');
  });

  test('runTests classifies passed, failed, compile errors and provider failures', async () => {
    const tests = [
      { input: '1', expectedOutput: '1', visibility: 'public' },
      { input: '2', expectedOutput: '4', visibility: 'hidden' },
    ];
    jest.spyOn(codeExecutionService, 'execute').mockResolvedValueOnce({ success: true, output: '1', executionTime: 10 })
      .mockResolvedValueOnce({ success: true, output: '3', executionTime: 12 });
    const partial = await runTests({ language: 'python', sourceCode: 'print(1)', tests });
    expect(partial[0].passed).toBe(true);
    expect(partial[1].passed).toBe(false);
    expect(partial[1].status).toBe('failed');

    jest.spyOn(codeExecutionService, 'execute').mockResolvedValue({ success: false, error: 'SyntaxError: invalid syntax' });
    const compile = await runTests({ language: 'python', sourceCode: 'bad', tests });
    expect(compile[0].status).toBe('compile_error');
    expect(compile[1].status).toBe('compile_error');
    expect(compile[1].passed).toBe(false);

    jest.spyOn(codeExecutionService, 'execute').mockResolvedValue({ success: false, error: 'The isolated code execution service is unavailable. Please try again later.' });
    const providerFail = await runTests({ language: 'python', sourceCode: 'print(1)', tests });
    expect(providerFail[0].status).toBe('provider_error');
    expect(providerFail).toHaveLength(1);
  });

  test('SQL problems run through the Python sandbox harness, never a real database', async () => {
    const spy = jest.spyOn(codeExecutionService, 'execute').mockResolvedValue({ success: true, output: '[[1]]', executionTime: 5 });
    const result = await runProgram({ language: 'sql', sourceCode: 'SELECT 1;', stdin: 'CREATE TABLE t (x INTEGER);' });
    expect(result.ok).toBe(true);
    const call = spy.mock.calls[0][0];
    expect(call.language).toBe('python');
    expect(call.code).toContain("sqlite3.connect(':memory:')");
    expect(call.code).toContain('SELECT 1;');
    expect(call.code).toContain('CREATE TABLE t (x INTEGER);');
  });

  test('empty source code is rejected without calling the execution service', async () => {
    const spy = jest.spyOn(codeExecutionService, 'execute').mockResolvedValue({ success: true, output: 'x' });
    const result = await runProgram({ language: 'python', sourceCode: '   ', stdin: '' });
    expect(result.status).toBe('compile_error');
    expect(spy).not.toHaveBeenCalled();
  });
});

// ── Result payload protection ────────────────────────────────────────────────

describe('result payload', () => {
  const built = builtSample();
  const attempt = {
    _id: '507f1f77bcf86cd799439011',
    problemId: '507f1f77bcf86cd799439099',
    attemptNumber: 1,
    language: 'python',
    status: 'EVALUATED',
    sourceCode: 'MY_CODE',
    submittedAt: new Date(),
    timeSpentSeconds: 120,
    snapshot: snapshotFor(built),
  };
  const evaluation = {
    evaluatedAt: new Date(),
    engineVersion: 'dbg-eval-v1',
    finalScore: 80,
    maxMarks: 100,
    percentage: 80,
    passed: true,
    compilationStatus: 'PASSED',
    runtimeStatus: 'OK',
    performance: { avgRuntimeMs: 10, maxRuntimeMs: 20, maxMemoryKb: 1024, timeLimitMs: 5000 },
    testSummary: { total: 7, passed: 6, failed: 1, publicTotal: 2, publicPassed: 2, hiddenTotal: 5, hiddenPassed: 4 },
    criterionScores: [],
    codeQuality: { scorePercent: 50, notes: [], metrics: {} },
    hintPenalty: 5,
    aiFeedback: { available: false, reason: 'no key', summary: '', originalBugs: [], whatYouFixed: [], remainingIssues: [], alternativeFixes: [], qualitySuggestions: [], improvementSuggestions: [] },
    submittedCode: 'MY_CODE',
    testResults: [
      { index: 0, label: 'Normal array', group: 'normal', visibility: 'public', passed: true, status: 'passed', input: 'PUBLIC_INPUT', expectedOutput: 'PUBLIC_EXPECTED', actualOutput: 'PUBLIC_EXPECTED', error: '', runtimeMs: 10, memoryKb: 100, weight: 1 },
      { index: 1, label: 'Hidden secret', group: 'edge', visibility: 'hidden', passed: false, status: 'failed', input: 'HIDDEN_INPUT_SECRET', expectedOutput: 'HIDDEN_OUTPUT_SECRET', actualOutput: 'HIDDEN_ACTUAL_SECRET', error: 'HIDDEN_ERROR_SECRET', runtimeMs: 12, memoryKb: 100, weight: 1 },
    ],
  };

  test('hidden inputs, expected outputs and actual outputs are stripped from the candidate result', () => {
    const payload = attemptService.buildResultPayload(attempt, evaluation);
    const text = JSON.stringify(payload);
    expect(text).not.toContain('HIDDEN_INPUT_SECRET');
    expect(text).not.toContain('HIDDEN_OUTPUT_SECRET');
    expect(text).not.toContain('HIDDEN_ACTUAL_SECRET');
    expect(text).not.toContain('HIDDEN_ERROR_SECRET');
    expect(payload.visibleTestResults[0].expectedOutput).toBe('PUBLIC_EXPECTED');
    expect(payload.hiddenTestResults).toHaveLength(1);
    expect(payload.hiddenTestResults[0].passed).toBe(false);
    expect(payload.hiddenTestResults[0].label).toBe('Hidden test 1');
    expect(payload.testSummary.hiddenPassed).toBe(4);
  });

  test('disclosure flags hide buggy code, user code, bugs and reference solution when disabled', () => {
    const snapshot = snapshotFor(built);
    snapshot.evaluationConfig = {
      ...snapshot.evaluationConfig,
      showBuggyCodeAfterSubmit: false,
      showUserCodeAfterSubmit: false,
      showBugDescriptionsAfterSubmit: false,
      showReferenceSolutionAfterSubmit: false,
    };
    const payload = attemptService.buildResultPayload({ ...attempt, snapshot }, evaluation);
    expect(payload.originalBuggyCode).toBeNull();
    expect(payload.userCode).toBeNull();
    expect(payload.bugs).toEqual([]);
    expect(payload.referenceSolution).toBeNull();
    expect(payload.disclosure.showBugDescriptionsAfterSubmit).toBe(false);
  });

  test('public attempt view hides snapshot and hidden test data until a hint is revealed', () => {
    const snap = snapshotFor(built);
    const fakeAttempt = {
      _id: '507f1f77bcf86cd799439011',
      problemId: '507f1f77bcf86cd799439099',
      problemVersion: 1,
      attemptNumber: 1,
      status: 'IN_PROGRESS',
      language: 'python',
      sourceCode: 'CODE',
      files: [{ name: 'main.py', content: 'CODE' }],
      drafts: [],
      startedAt: new Date(Date.now() - 30_000),
      lastSavedAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
      maxMarks: 100,
      runCount: 1,
      revealedHints: [{ hintIndex: 0, hintId: 'hint-1', revealedAt: new Date(), penaltyMarks: 5 }],
      snapshot: snap,
    };
    const view = attemptService.publicAttempt(fakeAttempt);
    expect(view.hints[0].revealed).toBe(true);
    expect(view.hints[0].text).toBe(snap.hints[0].text);
    expect(view.hints[1].text).toBeUndefined();
    expect(view.hints[1].available).toBe(false);
    expect(JSON.stringify(view)).not.toContain('single distinct value');
    expect(JSON.stringify(view)).not.toContain('referenceSolution');
    expect(view.timeRemainingSeconds).toBeGreaterThan(0);
  });
});

// ── Attempt service protections ──────────────────────────────────────────────

describe('attempt service protections', () => {
  test('getAttempt returns 404 for another user (ownership enforced in the query)', async () => {
    const spy = jest.spyOn(DebuggingAttempt, 'findOne').mockResolvedValue(null);
    await expect(attemptService.getAttempt(OTHER_ID, '507f1f77bcf86cd799439055')).rejects.toMatchObject({ statusCode: 404 });
    expect(spy).toHaveBeenCalledWith({ _id: '507f1f77bcf86cd799439055', userId: OTHER_ID });
  });

  test('saveAttempt refuses changes after submission', async () => {
    jest.spyOn(DebuggingAttempt, 'findOne').mockResolvedValue({
      _id: '507f1f77bcf86cd799439055',
      userId: USER_ID,
      status: 'EVALUATED',
      expiresAt: new Date(Date.now() + 600_000),
    });
    await expect(attemptService.saveAttempt(USER_ID, '507f1f77bcf86cd799439055', { sourceCode: 'x' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test('submitAttempt rejects a duplicate submission', async () => {
    jest.spyOn(DebuggingAttempt, 'findOne').mockResolvedValue({
      _id: '507f1f77bcf86cd799439055',
      userId: USER_ID,
      status: 'EVALUATED',
      expiresAt: new Date(Date.now() + 600_000),
    });
    await expect(attemptService.submitAttempt(USER_ID, '507f1f77bcf86cd799439055', { sourceCode: 'x' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test('startAttempt enforces the attempt limit', async () => {
    const built = builtSample();
    jest.spyOn(DebuggingProblem, 'findOne').mockReturnValue({ lean: () => Promise.resolve({ ...built, _id: '507f1f77bcf86cd799439099' }) });
    jest.spyOn(DebuggingAttempt, 'findOne').mockReturnValue({ sort: () => Promise.resolve(null) });
    jest.spyOn(DebuggingAttempt, 'countDocuments').mockResolvedValue(built.maxAttempts);
    await expect(attemptService.startAttempt(USER_ID, '507f1f77bcf86cd799439099'))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  test('startAttempt snapshots hidden tests server-side and returns only public data', async () => {
    const built = builtSample();
    jest.spyOn(DebuggingProblem, 'findOne').mockReturnValue({ lean: () => Promise.resolve({ ...built, _id: '507f1f77bcf86cd799439099' }) });
    const emptySort = { sort: () => ({ select: () => ({ lean: () => Promise.resolve(null) }), then: (resolve) => resolve(null) }) };
    jest.spyOn(DebuggingAttempt, 'findOne').mockReturnValue(emptySort);
    jest.spyOn(DebuggingAttempt, 'countDocuments').mockResolvedValue(0);
    let createdDoc;
    jest.spyOn(DebuggingAttempt, 'create').mockImplementation(async (doc) => {
      createdDoc = { ...doc, _id: '507f1f77bcf86cd799439011' };
      return createdDoc;
    });
    const result = await attemptService.startAttempt(USER_ID, '507f1f77bcf86cd799439099');
    expect(createdDoc.snapshot.testCases.length).toBe(built.testCases.length);
    expect(createdDoc.snapshot.testCases.some(t => t.visibility === 'hidden')).toBe(true);
    expect(result.attempt.problem.publicTestCases).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain('Single distinct value');
    expect(result.resumed).toBe(false);
  });

  test('revealHint enforces sequential reveal order and records the penalty', async () => {
    const built = builtSample();
    const snap = snapshotFor(built);
    const baseAttempt = {
      _id: '507f1f77bcf86cd799439055',
      userId: USER_ID,
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 120_000),
      expiresAt: new Date(Date.now() + 600_000),
      revealedHints: [],
      snapshot: snap,
    };
    jest.spyOn(DebuggingAttempt, 'findOne').mockResolvedValue(baseAttempt);
    await expect(attemptService.revealHint(USER_ID, '507f1f77bcf86cd799439055', 1))
      .rejects.toMatchObject({ statusCode: 400 });

    jest.spyOn(DebuggingAttempt, 'findOneAndUpdate').mockResolvedValue({
      ...baseAttempt,
      revealedHints: [{ hintIndex: 0, hintId: 'hint-1', penaltyMarks: 5 }],
    });
    const revealed = await attemptService.revealHint(USER_ID, '507f1f77bcf86cd799439055', 0);
    expect(revealed.text).toBe(snap.hints[0].text);
    expect(revealed.penaltyMarks).toBe(5);
    expect(revealed.alreadyRevealed).toBe(false);
  });

  test('runAttemptCode refuses runs after the configured limit', async () => {
    const built = builtSample();
    jest.spyOn(DebuggingAttempt, 'findOne').mockResolvedValue({
      _id: '507f1f77bcf86cd799439055',
      userId: USER_ID,
      status: 'IN_PROGRESS',
      language: 'python',
      sourceCode: 'x',
      files: [{ name: 'main.py', content: 'x' }],
      startedAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 600_000),
      runCount: 20,
      revealedHints: [],
      snapshot: snapshotFor(built),
    });
    jest.spyOn(DebuggingAttempt, 'findOneAndUpdate').mockResolvedValue(null);
    jest.spyOn(DebuggingAttempt, 'findById').mockReturnValue({ lean: () => Promise.resolve({ status: 'IN_PROGRESS' }) });
    await expect(attemptService.runAttemptCode(USER_ID, '507f1f77bcf86cd799439055', { sourceCode: 'x' }))
      .rejects.toMatchObject({ statusCode: 429 });
  });
});

// ── Route authorization ──────────────────────────────────────────────────────

describe('debugging routes', () => {
  test('candidate routes require a candidate token and expose the listing', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(problemService, 'listUserProblems').mockResolvedValue({ problems: [], filters: {}, statistics: {} });
    const res = await request(app).get('/api/debugging/problems').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/debugging/problems').set('Authorization', adminToken);
    expect(denied.status).toBe(403);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(problemService, 'listAdminProblems').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/debugging/problems').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/debugging/problems').set('Authorization', userToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/admin/debugging/problems');
    expect(anon.status).toBe(401);
  });

  test('route errors map service status codes (404 hidden ownership, 409 duplicate submit)', async () => {
    const token = signInAs('user');
    jest.spyOn(attemptService, 'submitAttempt').mockRejectedValue(Object.assign(new Error('already submitted'), { statusCode: 409 }));
    const res = await request(app)
      .post('/api/debugging/attempts/507f1f77bcf86cd799439055/submit')
      .set('Authorization', token)
      .send({ sourceCode: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);

    jest.spyOn(attemptService, 'getResult').mockRejectedValue(Object.assign(new Error('Attempt not found'), { statusCode: 404 }));
    const notFound = await request(app)
      .get('/api/debugging/attempts/507f1f77bcf86cd799439055/result')
      .set('Authorization', token);
    expect(notFound.status).toBe(404);
  });

  test('hidden test protection is enforced on the route response', async () => {
    const token = signInAs('user');
    const built = builtSample();
    const fakeResult = attemptService.buildResultPayload(
      {
        _id: '507f1f77bcf86cd799439055',
        problemId: '507f1f77bcf86cd799439099',
        attemptNumber: 1,
        language: 'python',
        status: 'EVALUATED',
        sourceCode: 'X',
        submittedAt: new Date(),
        timeSpentSeconds: 5,
        snapshot: snapshotFor(built),
      },
      {
        evaluatedAt: new Date(),
        engineVersion: 'dbg-eval-v1',
        finalScore: 10,
        maxMarks: 100,
        percentage: 10,
        passed: false,
        compilationStatus: 'PASSED',
        runtimeStatus: 'OK',
        performance: {},
        testSummary: { total: 1, passed: 0, failed: 1, publicTotal: 0, publicPassed: 0, hiddenTotal: 1, hiddenPassed: 0 },
        criterionScores: [],
        codeQuality: {},
        hintPenalty: 0,
        aiFeedback: { available: false, summary: '', originalBugs: [], whatYouFixed: [], remainingIssues: [], alternativeFixes: [], qualitySuggestions: [], improvementSuggestions: [] },
        submittedCode: 'X',
        testResults: [{ index: 0, visibility: 'hidden', passed: false, status: 'failed', input: 'ROUTE_HIDDEN_INPUT', expectedOutput: 'ROUTE_HIDDEN_OUTPUT', actualOutput: 'ROUTE_HIDDEN_ACTUAL', error: '', runtimeMs: 1, memoryKb: null, weight: 1 }],
      },
    );
    jest.spyOn(attemptService, 'getResult').mockResolvedValue(fakeResult);
    const res = await request(app)
      .get('/api/debugging/attempts/507f1f77bcf86cd799439055/result')
      .set('Authorization', token);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('ROUTE_HIDDEN_INPUT');
    expect(JSON.stringify(res.body)).not.toContain('ROUTE_HIDDEN_OUTPUT');
    expect(JSON.stringify(res.body)).not.toContain('ROUTE_HIDDEN_ACTUAL');
  });
});
