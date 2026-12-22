/**
 * Sample AI Coding Round projects (Easy, Medium, Hard).
 *
 * Every project is a small multi-file Node.js application. The starter source
 * contains intentional defects (Stage 1). The Stage 2 feature is evaluated on
 * the candidate's repaired project. All records are normal editable database
 * records created by the seeder; nothing is hardcoded in the frontend.
 */

const ALLOWED_COMMANDS = ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'];

function pkgJson(name: string, description: string): string {
  return JSON.stringify(
    {
      name,
      version: '1.0.0',
      description,
      private: true,
      scripts: {
        build: "node -e \"require('./src/server'); console.log('build ok')\"",
        test: 'node tests/run.js',
        dev: 'node src/server.js',
        'test:repair': 'node tests/repair.hidden.test.js',
        'test:feature': 'node tests/feature.hidden.test.js',
        'test:regression': 'node tests/regression.test.js',
      },
    },
    null,
    2,
  );
}

function serverSource(modulePath: string, label: string): string {
  return `const http = require('http');
const app = require('${modulePath}');

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/health') {
    res.end(JSON.stringify({ ok: true, service: '${label}' }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '127.0.0.1', () => console.log('listening on ' + port));
}

module.exports = server;
`;
}

function hiddenTest(requirePath: string, checks: string, ids: string[]): string {
  return `const assert = require('assert');
const m = require('${requirePath}');
const results = {};
function check(id, fn) {
  try {
    fn();
    results[id] = true;
  } catch (err) {
    results[id] = false;
    console.log('FAIL ' + id + ' - ' + (err && err.message ? err.message : 'failed'));
  }
}
${checks}
let ok = true;
for (const id of ${JSON.stringify(ids)}) {
  if (results[id]) console.log('PASS ' + id);
  else ok = false;
}
process.exit(ok ? 0 : 1);
`;
}

function readme(title: string, existing: string[], feature: string): string {
  return `# ${title}

## Existing functionality
${existing.map((x) => `- ${x}`).join('\n')}

## Stage 2 feature
${feature}

## Commands
- Build: npm run build
- Tests: npm test
- Preview: npm run dev (listens on 127.0.0.1 using PORT)
`;
}

function makeTemplatePayload(s: SampleDef) {
  return {
    name: s.title,
    description: s.description,
    technologyStack: s.technologyStack,
    runtime: 'node',
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    previewCommand: 'npm run dev',
    startCommand: 'npm run dev',
    allowedCommands: ALLOWED_COMMANDS,
    dependencyConfiguration: { installPolicy: 'locked', approvedDependencies: [], lockfile: false },
    environmentConfiguration: { requiredEnvVars: [] },
    databaseRequirements: s.databaseRequirements || { engine: 'in-memory', notes: 'No external database required for the sample project.' },
    files: [
      { path: 'package.json', content: pkgJson(s.key, s.description) },
      ...s.sourceFiles.map((f) => ({ path: f.path, content: f.content, isEntry: f.path === s.entry })),
      { path: 'src/server.js', content: serverSource(`./${s.entry.replace(/^src\//, '').replace(/\.js$/, '')}`, s.key), isEntry: true },
      { path: 'tests/run.js', content: s.visibleTest },
      { path: 'README.md', content: readme(s.title, s.existing, s.featureDescription) },
    ],
  };
}

function makeStage1(s: SampleDef) {
  return {
    enabled: true,
    title: 'Stage 1: Project Repair and Debugging',
    instructions:
      'The starter project contains intentional bugs. Run the visible tests, inspect the source files, and repair every broken behaviour without breaking functionality that already works. ' +
      'Build the project, run the tests, and submit Stage 1 when the project works correctly.',
    durationMinutes: s.difficulty === 'Easy' ? 30 : s.difficulty === 'Medium' ? 45 : 75,
    objectives: [
      'Run the project build and the visible tests.',
      'Identify and repair the broken behaviour in the starter code.',
      'Keep existing functionality working and submit the repaired project.',
    ],
    visibleClues: s.clues || ['Start by reading tests/run.js and the project README.'],
    defects: s.defects.map((d) => ({
      defectId: d.defectId,
      title: d.title,
      description: d.description,
      category: d.category,
      difficulty: s.difficulty,
      affectedFiles: d.affectedFiles,
      expectedBehavior: d.expectedBehavior,
      hiddenTests: [],
      hiddenTestIds: [d.defectId],
      marks: Math.round(50 / s.defects.length),
      hints: d.hint ? [d.hint] : [],
      timeAllocationMinutes: Math.round((s.difficulty === 'Easy' ? 30 : s.difficulty === 'Medium' ? 45 : 75) / s.defects.length),
      requiredRegressionChecks: ['regression-test'],
    })),
    visibleTests: [],
    hiddenTests: [{ path: 'tests/repair.hidden.test.js', content: hiddenTest(`../${s.entry}`, s.repairChecks, s.repairIds) }],
    regressionTests: [{ path: 'tests/regression.test.js', content: s.regressionTest }],
    transitionConfiguration: { mode: s.transitionMode || 'after_evaluation' },
  };
}

function makeStage2(s: SampleDef) {
  return {
    enabled: true,
    title: 'Stage 2: New Feature Implementation',
    instructions:
      'Continue in the same project you repaired in Stage 1. Implement the new feature described below, follow the existing code conventions, handle validation and error cases, ' +
      'and make sure the Stage 1 repairs continue to work.',
    durationMinutes: s.difficulty === 'Easy' ? 30 : s.difficulty === 'Medium' ? 45 : 75,
    objectives: s.functionalRequirements,
    requirements: s.requirements.map((r, i) => ({
      requirementId: r.id || `req-${i + 1}`,
      title: r.title,
      description: r.description,
      category: r.category || 'functional',
      mandatory: true,
      weight: 1,
      validationCriteria: r.validationCriteria || '',
      testIds: [r.id || `req-${i + 1}`],
    })),
    acceptanceCriteria: s.acceptanceCriteria,
    defects: [],
    visibleTests: [],
    hiddenTests: [{ path: 'tests/feature.hidden.test.js', content: hiddenTest(`../${s.entry}`, s.featureChecks, s.featureIds) }],
    regressionTests: [{ path: 'tests/regression.test.js', content: s.regressionTest }],
    transitionConfiguration: { mode: 'after_evaluation' },
  };
}

function makeAssessmentPayload(s: SampleDef, template: any) {
  return {
    title: s.title,
    description: s.description,
    problemDescription: s.problemDescription,
    existingFunctionality: s.existing,
    category: s.category,
    difficulty: s.difficulty,
    technologyStack: s.technologyStack,
    projectTemplateId: '', // filled by the seeder
    templateVersion: template.version || 1,
    totalMarks: 100,
    stage1Marks: 50,
    stage2Marks: 50,
    stage2Enabled: true,
    attemptLimit: 5,
    allowReset: false,
    aiAssistancePolicy: {
      mode: s.difficulty === 'Easy' ? 'concepts' : s.difficulty === 'Medium' ? 'error_explanation' : 'code_review',
      maxRequests: 20,
      recordUsage: true,
    },
    evaluationConfiguration: {
      passingPercentage: 40,
      aiFeedbackEnabled: true,
    },
    testConfiguration: {
      buildCommand: 'npm run build',
      testCommand: 'npm test',
      stage1: {
        buildCommand: 'npm run build',
        testCommand: 'npm test',
        hiddenTestCommand: 'node tests/repair.hidden.test.js',
        regressionTestCommand: 'node tests/regression.test.js',
      },
      stage2: {
        buildCommand: 'npm run build',
        testCommand: 'npm test',
        hiddenTestCommand: 'node tests/feature.hidden.test.js',
        regressionTestCommand: 'node tests/regression.test.js',
      },
    },
    stage1: makeStage1(s),
    stage2: makeStage2(s),
    status: 'DRAFT',
  };
}

interface DefectDef {
  defectId: string;
  title: string;
  description: string;
  category: string;
  affectedFiles: string[];
  expectedBehavior: string;
  hint?: string;
}

interface RequirementDef {
  id?: string;
  title: string;
  description: string;
  category?: string;
  validationCriteria?: string;
}

interface SampleDef {
  key: string;
  title: string;
  description: string;
  problemDescription: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  technologyStack: string[];
  entry: string;
  sourceFiles: Array<{ path: string; content: string }>;
  visibleTest: string;
  regressionTest: string;
  repairChecks: string;
  repairIds: string[];
  featureChecks: string;
  featureIds: string[];
  existing: string[];
  defects: DefectDef[];
  clues?: string[];
  featureDescription: string;
  functionalRequirements: string[];
  acceptanceCriteria: string[];
  requirements: RequirementDef[];
  transitionMode?: 'auto_after_submit' | 'after_evaluation' | 'manual_approval';
  databaseRequirements?: any;
}

// ============================================================================
// EASY 1 — Form validation
// ============================================================================
const formBroken = `function validateForm(values) {
  const input = values || {};
  const errors = {};
  const name = String(input.name || '').trim();
  if (!name) errors.name = 'Name is required';
  const email = String(input.email || '').trim();
  if (!/^[^@]+@[^@]+$/.test(email)) errors.email = 'Email is invalid';
  const age = input.age;
  if (!age || Number(age) < 18) errors.age = 'Age must be 18 or older';
  return { valid: Object.keys(errors).length === 0, errors, values: { name, email, age: Number(age) } };
}

module.exports = { validateForm };
`;

const formVisible = `const assert = require('assert');
const { validateForm } = require('../src/form');

const ok = validateForm({ name: 'Ada', email: 'ada@example.com', age: 30 });
assert.equal(ok.valid, true);
assert.equal(validateForm({ name: 'Ada', email: 'not-an-email', age: 30 }).valid, false);
assert.equal(validateForm({ name: 'Ada', email: 'ada@example.com', age: 12 }).valid, false);
assert.equal(validateForm({ name: 'Ada', email: 'ada@example.com', age: 'abc' }).valid, false);
console.log('visible form tests passed');
`;

const formRegression = `const assert = require('assert');
const { validateForm } = require('../src/form');
const base = { name: 'Ada', email: 'ada@example.com', age: 25 };
assert.equal(validateForm(base).valid, true);
assert.equal(validateForm({ ...base, name: '   ' }).errors.name, 'Name is required');
assert.equal(validateForm({ ...base, age: 20 }).values.age, 20);
console.log('regression tests passed');
`;

const formRepairChecks = `
check('defect-1', () => {
  assert.equal(m.validateForm({ name: 'Ada', email: 'ada@example.com', age: 25 }).valid, true);
  assert.equal(m.validateForm({ name: 'Ada', email: 'ada@example', age: 25 }).valid, false);
  assert.equal(m.validateForm({ name: 'Ada', email: 'ada @example.com', age: 25 }).valid, false);
});
check('defect-2', () => {
  const badType = m.validateForm({ name: 'Ada', email: 'ada@example.com', age: 'abc' });
  assert.equal(badType.valid, false);
  assert.ok(badType.errors.age);
  const tooOld = m.validateForm({ name: 'Ada', email: 'ada@example.com', age: 200 });
  assert.equal(tooOld.valid, false);
  const decimal = m.validateForm({ name: 'Ada', email: 'ada@example.com', age: 25.5 });
  assert.equal(decimal.valid, false);
});
`;
const formRepairIds = ['defect-1', 'defect-2'];

const formFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.validateSignup, 'function');
  const ok = m.validateSignup({ name: 'Ada', email: 'ada@example.com', age: 25, password: 'abcd1234', confirmPassword: 'abcd1234' });
  assert.equal(ok.valid, true);
  const weak = m.validateSignup({ name: 'Ada', email: 'ada@example.com', age: 25, password: 'abcdefgh', confirmPassword: 'abcdefgh' });
  assert.equal(weak.valid, false);
  assert.ok(weak.errors.password);
  const short = m.validateSignup({ name: 'Ada', email: 'ada@example.com', age: 25, password: 'ab12', confirmPassword: 'ab12' });
  assert.equal(short.valid, false);
});
check('req-2', () => {
  const mismatch = m.validateSignup({ name: 'Ada', email: 'ada@example.com', age: 25, password: 'abcd1234', confirmPassword: 'abcd12345' });
  assert.equal(mismatch.valid, false);
  assert.ok(mismatch.errors.confirmPassword);
  const sameAsEmail = m.validateSignup({ name: 'Ada', email: 'secret@example.com', age: 25, password: 'secret12', confirmPassword: 'secret12' });
  assert.equal(sameAsEmail.valid, false);
  assert.ok(sameAsEmail.errors.password);
});
check('req-3', () => {
  const badBase = m.validateSignup({ name: '', email: 'bad-email', age: 12, password: 'abcd1234', confirmPassword: 'abcd1234' });
  assert.equal(badBase.valid, false);
  assert.ok(badBase.errors.name && badBase.errors.email && badBase.errors.age);
  const existing = m.validateForm({ name: 'Ada', email: 'ada@example.com', age: 30 });
  assert.equal(existing.valid, true);
});
`;
const formFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleForm: SampleDef = {
  key: 'broken-form',
  title: 'Fix a Broken Form Validation Module',
  description: 'A React-ready form validation module with broken email and age checks.',
  problemDescription: 'The starter project validates a signup form (name, email, age). Some validation rules are broken or missing, allowing invalid input.',
  category: 'Frontend',
  difficulty: 'Easy',
  technologyStack: ['JavaScript', 'Node.js', 'React'],
  entry: 'src/form.js',
  sourceFiles: [{ path: 'src/form.js', content: formBroken }],
  visibleTest: formVisible,
  regressionTest: formRegression,
  repairChecks: formRepairChecks,
  repairIds: formRepairIds,
  featureChecks: formFeatureChecks,
  featureIds: formFeatureIds,
  existing: ['Validate name, email, and age for a signup form', 'Return field-level error messages'],
  defects: [
    { defectId: 'defect-1', title: 'Email validation accepts invalid email addresses', description: 'The email rule accepts addresses without a domain suffix and addresses containing spaces.', category: 'validation', affectedFiles: ['src/form.js'], expectedBehavior: 'Reject emails without a dot in the domain and emails with whitespace.', hint: 'Check the email regular expression.' },
    { defectId: 'defect-2', title: 'Age validation accepts non-numeric and out-of-range values', description: 'Non-numeric strings bypass the age check and ages above 120 are accepted.', category: 'validation', affectedFiles: ['src/form.js'], expectedBehavior: 'Accept only integer ages from 18 to 120.', hint: 'Number("abc") is NaN, and NaN comparisons are false.' },
  ],
  clues: ['Start with tests/run.js; failures point to the email and age rules.'],
  featureDescription: 'Add a validateSignup function that validates the existing form fields plus password and confirmPassword.',
  functionalRequirements: [
    'validateSignup(values) validates name, email, and age with the existing rules.',
    'password must be at least 8 characters and contain at least one letter and one digit.',
    'password must not equal the email local part (or the full email).',
    'confirmPassword must equal password; otherwise errors.confirmPassword is set.',
    'Existing validateForm behaviour must remain unchanged.',
  ],
  acceptanceCriteria: ['Signup validation works for password strength and confirmation', 'Existing form validation still works'],
  requirements: [
    { id: 'req-1', title: 'Password strength rules', description: 'Enforce minimum length, letter, and digit requirements.', validationCriteria: 'Weak and short passwords are rejected.' },
    { id: 'req-2', title: 'Confirmation and email reuse checks', description: 'Reject mismatched confirmation and passwords derived from the email.', validationCriteria: 'Mismatch sets confirmPassword error; password reuse of email local part is rejected.' },
    { id: 'req-3', title: 'Combined validation and regression', description: 'Signup validation includes base field errors and validateForm still works.', validationCriteria: 'Base field errors are returned together; validateForm unchanged.' },
  ],
};

// ============================================================================
// EASY 2 — API response handling
// ============================================================================
const apiBroken = `function normalizeResponse(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid response');
  const status = Number(raw.status);
  const body = raw.body;
  const ok = status >= 200 && status < 300;
  if (!ok) {
    const error = body && body.error && body.error.message ? body.error.message : 'Request failed';
    return { ok: false, status, data: null, error };
  }
  return { ok: true, status, data: body, error: null };
}

function extractPagination(raw) {
  const body = raw && raw.body ? raw.body : {};
  const meta = body.pagination || body.meta || {};
  return {
    page: meta.page || 1,
    pageSize: meta.pageSize || 10,
    total: meta.total || 0,
    totalPages: Math.ceil((meta.total || 0) / (meta.pageSize || 10)),
  };
}

module.exports = { normalizeResponse, extractPagination };
`;

const apiVisible = `const assert = require('assert');
const { normalizeResponse, extractPagination } = require('../src/apiResponse');

const ok = normalizeResponse({ status: 200, body: { data: { id: 7 } } });
assert.equal(ok.ok, true);
assert.deepEqual(ok.data, { id: 7 });

const failed = normalizeResponse({ status: 404, body: { error: 'Not found' } });
assert.equal(failed.ok, false);
assert.equal(failed.error, 'Not found');

assert.equal(normalizeResponse({ status: 204, body: null }).data, null);
const page = extractPagination({ body: { data: [], pagination: { page: 2, pageSize: 5, total: 12 } } });
assert.equal(page.totalPages, 3);
console.log('visible api tests passed');
`;

const apiRegression = `const assert = require('assert');
const { normalizeResponse, extractPagination } = require('../src/apiResponse');
const success = normalizeResponse({ status: 200, body: { data: { ok: true } } });
assert.equal(success.ok, true);
assert.equal(success.status, 200);
const failure = normalizeResponse({ status: 500, body: { message: 'Boom' } });
assert.equal(failure.ok, false);
const defaults = extractPagination({ body: { data: [] } });
assert.equal(defaults.page, 1);
assert.equal(defaults.pageSize, 10);
assert.equal(defaults.totalPages, 0);
console.log('regression tests passed');
`;

const apiRepairChecks = `
check('defect-1', () => {
  const stringErr = m.normalizeResponse({ status: 404, body: { error: 'Not found' } });
  assert.equal(stringErr.error, 'Not found');
  const messageErr = m.normalizeResponse({ status: 422, body: { message: 'Validation failed' } });
  assert.equal(messageErr.error, 'Validation failed');
});
check('defect-2', () => {
  const wrapped = m.normalizeResponse({ status: 200, body: { data: { id: 10 } } });
  assert.deepEqual(wrapped.data, { id: 10 });
  const plain = m.normalizeResponse({ status: 200, body: { id: 11 } });
  assert.deepEqual(plain.data, { id: 11 });
  const empty = m.normalizeResponse({ status: 204, body: null });
  assert.equal(empty.data, null);
});
`;
const apiRepairIds = ['defect-1', 'defect-2'];

const apiFeatureChecks = `
check('req-1', () => {
  const parsed = m.extractPagination({ status: 200, body: { data: [], pagination: { page: '3', pageSize: '5', total: '12' } } });
  assert.deepEqual(parsed, { page: 3, pageSize: 5, total: 12, totalPages: 3 });
  const empty = m.extractPagination({ status: 200, body: { data: [] } });
  assert.deepEqual(empty, { page: 1, pageSize: 10, total: 0, totalPages: 0 });
});
check('req-2', () => {
  assert.throws(() => m.extractPagination(null), /response/i);
  assert.throws(() => m.extractPagination({ status: 200, body: { pagination: { page: 0, pageSize: 5, total: 5 } } }), /page/i);
  assert.throws(() => m.extractPagination({ status: 200, body: { pagination: { page: 1, pageSize: -1, total: 5 } } }), /pageSize/i);
  assert.throws(() => m.extractPagination({ status: 200, body: { pagination: { page: 1, pageSize: 5, total: -2 } } }), /total/i);
});
check('req-3', () => {
  const normalized = m.normalizeResponse({ status: 200, body: { data: { items: [1] } } });
  assert.equal(normalized.ok, true);
  assert.deepEqual(m.extractPagination({ status: 200, body: { pagination: { page: 1, pageSize: 10, total: 0 } } }).totalPages, 0);
  const failed = m.normalizeResponse({ status: 400, body: { error: { message: 'Bad request' } } });
  assert.equal(failed.error, 'Bad request');
});
`;
const apiFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleApi: SampleDef = {
  key: 'api-response',
  title: 'Repair Incorrect API Response Handling',
  description: 'A response-normalization helper with broken error and envelope handling.',
  problemDescription: 'The starter project normalizes HTTP responses for a web client. Error messages and wrapped response bodies are handled incorrectly.',
  category: 'API Development',
  difficulty: 'Easy',
  technologyStack: ['JavaScript', 'Node.js'],
  entry: 'src/apiResponse.js',
  sourceFiles: [{ path: 'src/apiResponse.js', content: apiBroken }],
  visibleTest: apiVisible,
  regressionTest: apiRegression,
  repairChecks: apiRepairChecks,
  repairIds: apiRepairIds,
  featureChecks: apiFeatureChecks,
  featureIds: apiFeatureIds,
  existing: ['Normalize HTTP status, body, and errors into a consistent shape', 'Extract pagination metadata with defaults'],
  defects: [
    { defectId: 'defect-1', title: 'String error responses lose their message', description: 'Error extraction only handles body.error.message objects, so string errors and body.message are replaced with a generic message.', category: 'incorrect_api_response', affectedFiles: ['src/apiResponse.js'], expectedBehavior: 'Use body.message, then a string body.error, then body.error.message, then a default message.', hint: 'Support both string and object error shapes.' },
    { defectId: 'defect-2', title: 'Successful envelope responses are not unwrapped', description: 'When the body is an envelope object with a data property, normalizeResponse returns the whole envelope.', category: 'incorrect_api_response', affectedFiles: ['src/apiResponse.js'], expectedBehavior: 'Return body.data when the key exists; otherwise return the body. Keep 204 as null.', hint: 'Check for a data key and preserve falsy data values.' },
  ],
  clues: ['Run tests/run.js to see the failing response cases.'],
  featureDescription: 'Harden extractPagination and validate its inputs; keep normalizeResponse compatible.',
  functionalRequirements: [
    'extractPagination accepts only an object response with a body object.',
    'page and pageSize must be positive integers; total must be a non-negative integer when provided.',
    'Coerce numeric strings and apply defaults page=1, pageSize=10, total=0.',
    'totalPages is 0 when total is 0; otherwise ceil(total / pageSize).',
    'Invalid input throws an Error with a clear message.',
  ],
  acceptanceCriteria: ['Pagination metadata is correct for normal responses', 'Invalid responses throw clear validation errors'],
  requirements: [
    { id: 'req-1', title: 'Pagination extraction and defaults', description: 'Return normalized numeric pagination fields.', validationCriteria: 'Numeric strings are coerced; defaults apply.' },
    { id: 'req-2', title: 'Pagination validation', description: 'Reject missing or invalid response and pagination values.', validationCriteria: 'Null, page 0, negative pageSize, negative total throw.' },
    { id: 'req-3', title: 'Response compatibility', description: 'Existing normalization behaviour remains intact.', validationCriteria: 'Envelope unwrapping and nested error messages still work.' },
  ],
};

// ============================================================================
// EASY 3 — Calculation service
// ============================================================================
const calcBroken = `function average(numbers) {
  let sum = 0;
  for (const n of numbers) sum += n;
  return sum / numbers.length;
}

function compoundInterest(principal, annualRate, years) {
  if (typeof principal !== 'number' || principal <= 0) throw new Error('Invalid principal');
  if (typeof annualRate !== 'number' || annualRate < 0) throw new Error('Invalid rate');
  if (typeof years !== 'number' || years < 0) throw new Error('Invalid years');
  return Math.round(principal * (1 + annualRate * years) * 100) / 100;
}

module.exports = { average, compoundInterest };
`;

const calcVisible = `const assert = require('assert');
const { average, compoundInterest } = require('../src/calc');

assert.equal(average([10, 20, 30]), 20);
assert.throws(() => average([]), /array|empty/i);
assert.throws(() => average([1, '2']), /number/i);
assert.equal(compoundInterest(1000, 0.1, 2), 1210);
console.log('visible calculation tests passed');
`;

const calcRegression = `const assert = require('assert');
const { average, compoundInterest } = require('../src/calc');
assert.equal(average([2, 4, 6]), 4);
assert.equal(compoundInterest(1000, 0, 5), 1000);
assert.throws(() => compoundInterest(-1, 0.1, 1), /principal/i);
assert.throws(() => compoundInterest(1000, -0.1, 1), /rate/i);
console.log('regression tests passed');
`;

const calcRepairChecks = `
check('defect-1', () => {
  assert.throws(() => m.average([]), /empty|array|number/i);
  assert.throws(() => m.average('not-an-array'), /array|number/i);
  assert.throws(() => m.average([1, '2', 3]), /number/i);
  assert.throws(() => m.average([1, NaN]), /number/i);
  assert.equal(m.average([1, 2, 3, 4]), 2.5);
});
check('defect-2', () => {
  assert.equal(m.compoundInterest(1000, 0.1, 2), 1210);
  assert.equal(m.compoundInterest(1500, 0.05, 3), 1736.44);
  assert.equal(m.compoundInterest(1000, 0.1, 0), 1000);
});
`;
const calcRepairIds = ['defect-1', 'defect-2'];

const calcFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.describe, 'function');
  const summary = m.describe([4, 8, 6]);
  assert.equal(summary.count, 3);
  assert.equal(summary.sum, 18);
  assert.equal(summary.min, 4);
  assert.equal(summary.max, 8);
  assert.equal(summary.average, 6);
});
check('req-2', () => {
  assert.throws(() => m.describe([]), /empty|array|number/i);
  assert.throws(() => m.describe('abc'), /array|number/i);
  assert.throws(() => m.describe([1, Infinity]), /number/i);
  const single = m.describe([5]);
  assert.equal(single.count, 1);
  assert.equal(single.average, 5);
  assert.equal(single.min, 5);
});
check('req-3', () => {
  assert.equal(m.average([10, 20, 30]), 20);
  assert.equal(m.compoundInterest(1000, 0.1, 1), 1100);
  assert.throws(() => m.compoundInterest(1000, -0.5, 1), /rate/i);
});
`;
const calcFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleCalc: SampleDef = {
  key: 'calculation-service',
  title: 'Fix a Calculation Service',
  description: 'A small numeric calculation service with broken averaging and interest calculations.',
  problemDescription: 'The starter project provides average() and compoundInterest(). The input validation for average is missing and compoundInterest uses the wrong formula.',
  category: 'Python',
  difficulty: 'Easy',
  technologyStack: ['JavaScript', 'Node.js', 'Python'],
  entry: 'src/calc.js',
  sourceFiles: [{ path: 'src/calc.js', content: calcBroken }],
  visibleTest: calcVisible,
  regressionTest: calcRegression,
  repairChecks: calcRepairChecks,
  repairIds: calcRepairIds,
  featureChecks: calcFeatureChecks,
  featureIds: calcFeatureIds,
  existing: ['Calculate the average of a list of numbers', 'Calculate compound interest with validation'],
  defects: [
    { defectId: 'defect-1', title: 'average() does not validate its input', description: 'Empty arrays return NaN and non-numeric values produce invalid results instead of throwing.', category: 'validation', affectedFiles: ['src/calc.js'], expectedBehavior: 'Throw an Error for non-arrays, empty arrays, and values that are not finite numbers.', hint: 'Reject empty input and typeof/value checks before summing.' },
    { defectId: 'defect-2', title: 'compoundInterest() uses a simple-interest formula', description: 'The function multiplies principal by (1 + rate * years) instead of compounding each year.', category: 'calculation', affectedFiles: ['src/calc.js'], expectedBehavior: 'Use principal * (1 + annualRate) ** years, rounded to two decimals.', hint: 'Look at how the rate is applied over the years.' },
  ],
  clues: ['The visible tests show the expected results for both functions.'],
  featureDescription: 'Add a describe(numbers) summary function that returns count, sum, min, max, and average using the validated average() logic.',
  functionalRequirements: [
    'describe(numbers) returns { count, sum, min, max, average }.',
    'It validates input the same way as average(): non-array, empty array, non-finite values throw an Error.',
    'average is computed with the existing average() function.',
    'Single-element arrays return min = max = average = that value.',
  ],
  acceptanceCriteria: ['describe returns correct summary statistics', 'Invalid input throws clear errors', 'Existing functions still work'],
  requirements: [
    { id: 'req-1', title: 'Summary statistics', description: 'Return count, sum, min, max, and average.', validationCriteria: 'Correct values for a sample list.' },
    { id: 'req-2', title: 'Input validation', description: 'Reject empty, non-array, and non-finite input.', validationCriteria: 'Throws for invalid input; single value works.' },
    { id: 'req-3', title: 'Existing calculations preserved', description: 'average and compoundInterest keep their repaired behavior.', validationCriteria: 'Known values match and invalid rate throws.' },
  ],
};

// ============================================================================
// EASY 4 — Auth flow
// ============================================================================
const authBroken = `const crypto = require('crypto');

function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 6) throw new Error('Password too short');
  return crypto.createHash('sha256').update(password).digest('hex');
}

function verifyPassword(password, storedHash) {
  return hashPassword(password) === storedHash;
}

function createSession(user, ttlMs = 3600000, now = Date.now()) {
  if (!user || !user.id) throw new Error('User is required');
  return {
    userId: user.id,
    token: crypto.randomBytes(12).toString('hex'),
    createdAt: now,
    expiresAt: now + ttlMs,
  };
}

function isSessionValid(session, now = Date.now()) {
  return Boolean(session && session.token && session.userId);
}

function login(users, email, password) {
  const user = (users || []).find((u) => u.email === email);
  if (!user) throw new Error('Invalid credentials');
  if (!verifyPassword(password, user.passwordHash)) throw new Error('Invalid credentials');
  return createSession(user);
}

module.exports = { hashPassword, verifyPassword, createSession, isSessionValid, login };
`;

const authVisible = `const assert = require('assert');
const { hashPassword, verifyPassword, createSession, isSessionValid } = require('../src/auth');

const hash = hashPassword('secret123');
assert.equal(verifyPassword('secret123', hash), true);
assert.equal(verifyPassword('wrongpassword', hash), false);
assert.equal(verifyPassword('abc', hash), false);

const session = createSession({ id: 'u1' }, 1000, 1000);
assert.equal(isSessionValid(session, 1500), true);
assert.equal(isSessionValid(session, 3000), false);
console.log('visible auth tests passed');
`;

const authRegression = `const assert = require('assert');
const { hashPassword, verifyPassword, createSession, isSessionValid } = require('../src/auth');
const hash = hashPassword('secret123');
assert.equal(verifyPassword('secret123', hash), true);
assert.throws(() => hashPassword('abc'), /too short/i);
const s = createSession({ id: 'u9' }, 5000, 100);
assert.equal(s.userId, 'u9');
assert.equal(s.expiresAt, 5100);
assert.equal(isSessionValid(null, 100), false);
console.log('regression tests passed');
`;

const authRepairChecks = `
check('defect-1', () => {
  const hash = m.hashPassword('secret123');
  assert.equal(m.verifyPassword('abc', hash), false);
  assert.equal(m.verifyPassword('', hash), false);
  assert.equal(m.verifyPassword(123, hash), false);
  let session;
  assert.throws(() => { session = m.login([{ id: 'u1', email: 'a@b.com', passwordHash: hash }], 'a@b.com', 'abc'); }, /credentials/i);
});
check('defect-2', () => {
  const session = m.createSession({ id: 'u1' }, 1000, 5000);
  assert.equal(m.isSessionValid(session, 5500), true);
  assert.equal(m.isSessionValid(session, 6000), false);
  assert.equal(m.isSessionValid(session, 7000), false);
  assert.equal(m.isSessionValid({ userId: 'u1', token: 't' }, 1), false);
});
`;
const authRepairIds = ['defect-1', 'defect-2'];

const authFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.refreshSession, 'function');
  const session = m.createSession({ id: 'u1' }, 1000, 1000);
  const refreshed = m.refreshSession(session, 5000, 1500);
  assert.equal(refreshed.userId, 'u1');
  assert.equal(refreshed.expiresAt, 6500);
  assert.notEqual(refreshed.token, session.token);
  assert.equal(m.isSessionValid(refreshed, 6000), true);
});
check('req-2', () => {
  const session = m.createSession({ id: 'u1' }, 1000, 1000);
  assert.equal(m.refreshSession(session, 5000, 3000), null);
  assert.equal(m.refreshSession(null, 5000, 3000), null);
  assert.throws(() => m.refreshSession(session, -5, 1500), /ttl/i);
});
check('req-3', () => {
  assert.equal(typeof m.revokeSession, 'function');
  const a = m.createSession({ id: 'u1' }, 5000, 1000);
  const b = m.createSession({ id: 'u2' }, 5000, 1000);
  const remaining = m.revokeSession([a, b], a.token);
  assert.deepEqual(remaining.map((s) => s.token), [b.token]);
  assert.equal(m.revokeSession([a, b], 'missing'), null);
  const hash = m.hashPassword('secret123');
  assert.equal(m.login([{ id: 'u1', email: 'a@b.com', passwordHash: hash }], 'a@b.com', 'secret123').userId, 'u1');
});
`;
const authFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleAuth: SampleDef = {
  key: 'auth-flow',
  title: 'Correct a Broken Node.js Authentication Flow',
  description: 'A session-based authentication module with broken password verification and expiry checks.',
  problemDescription: 'The starter project hashes passwords, verifies them, creates sessions, and validates sessions. Some security checks are broken.',
  category: 'Authentication',
  difficulty: 'Easy',
  technologyStack: ['Node.js', 'JavaScript'],
  entry: 'src/auth.js',
  sourceFiles: [{ path: 'src/auth.js', content: authBroken }],
  visibleTest: authVisible,
  regressionTest: authRegression,
  repairChecks: authRepairChecks,
  repairIds: authRepairIds,
  featureChecks: authFeatureChecks,
  featureIds: authFeatureIds,
  existing: ['Hash and verify passwords', 'Create sessions with expiry', 'Log in users with email and password'],
  defects: [
    { defectId: 'defect-1', title: 'verifyPassword throws for short or non-string passwords', description: 'Invalid input to hashPassword throws, so verifyPassword and login throw instead of returning false / invalid credentials.', category: 'auth_logic', affectedFiles: ['src/auth.js'], expectedBehavior: 'verifyPassword returns false for any input that does not hash, without throwing.', hint: 'Catch or pre-check invalid passwords inside verifyPassword.' },
    { defectId: 'defect-2', title: 'Session expiry is ignored', description: 'isSessionValid checks only for a token and user id and accepts expired sessions.', category: 'auth_logic', affectedFiles: ['src/auth.js'], expectedBehavior: 'A session is valid only when token and userId exist and expiresAt is in the future.', hint: 'Compare expiresAt with the now argument.' },
  ],
  clues: ['The visible tests show the expected password and expiry behaviour.'],
  featureDescription: 'Add session refresh and revocation helpers: refreshSession(session, ttlMs, now) and revokeSession(sessions, token).',
  functionalRequirements: [
    'refreshSession returns a new session for the same user with a new token and expiresAt = now + ttlMs when the session is valid.',
    'refreshSession returns null when the session is missing or expired.',
    'refreshSession throws for a TTL that is not a positive finite number.',
    'revokeSession(sessions, token) removes matching sessions and returns the remaining list, or null when the token is not found or the list is invalid.',
    'Existing hashing, session validation, and login behaviour must keep working.',
  ],
  acceptanceCriteria: ['Valid sessions refresh with a new token and expiry', 'Expired sessions cannot refresh', 'Session revocation removes only the matching token'],
  requirements: [
    { id: 'req-1', title: 'Refresh a valid session', description: 'Return a new token and extended expiry.', validationCriteria: 'New expiry equals now + ttlMs; token differs; refreshed session is valid.' },
    { id: 'req-2', title: 'Reject expired or invalid refresh', description: 'Return null for expired or missing sessions; reject invalid TTL.', validationCriteria: 'Expired and null sessions return null; negative TTL throws.' },
    { id: 'req-3', title: 'Revoke sessions and preserve login', description: 'Remove matching token and keep other sessions; login still works.', validationCriteria: 'Only matching tokens are removed; unknown token returns null; login returns a session.' },
  ],
};

// ============================================================================
// MEDIUM 1 — E-commerce wishlist
// ============================================================================
const storeBroken = `const products = [
  { id: 1, name: 'Laptop', price: 1200 },
  { id: 2, name: 'Headphones', price: 150 },
  { id: 3, name: 'Keyboard', price: 80 },
];
const cart = [];

function listProducts() {
  return products.slice();
}

function findProduct(productId) {
  return products.find((p) => p.id === productId) || null;
}

function addToCart(productId, quantity = 1) {
  const product = findProduct(productId);
  if (!product) throw new Error('Product not found');
  const item = cart.find((c) => c.productId === productId);
  if (item) item.quantity += quantity;
  else cart.push({ productId, quantity });
  return cart.slice();
}

function removeFromCart(productId) {
  const index = cart.findIndex((c) => c.productId === productId);
  if (index !== -1) {
    cart.splice(index, 1);
    return false;
  }
  return true;
}

function getCart() {
  return cart.map((item) => {
    const product = findProduct(item.productId);
    return { ...item, name: product ? product.name : 'Unknown', price: product ? product.price : 0, subtotal: (product ? product.price : 0) * item.quantity };
  });
}

function cartTotal() {
  return cart.reduce((sum, item) => sum + item.quantity * 100, 0);
}

module.exports = { products, cart, listProducts, findProduct, addToCart, removeFromCart, getCart, cartTotal };
`;

const storeVisible = `const assert = require('assert');
const m = require('../src/store');

assert.equal(m.listProducts().length, 3);
m.cart.length = 0;
m.addToCart(1, 2);
assert.equal(m.getCart()[0].quantity, 2);
assert.equal(m.cartTotal(), 2400);
assert.throws(() => m.addToCart(1, 0), /quantity/i);
assert.throws(() => m.addToCart(1, 1.5), /quantity/i);
assert.equal(m.removeFromCart(1), true);
assert.equal(m.cart.length, 0);
assert.equal(m.removeFromCart(99), false);
console.log('visible store tests passed');
`;

const storeRegression = `const assert = require('assert');
const m = require('../src/store');
assert.equal(m.listProducts().length, 3);
assert.equal(m.findProduct(2).name, 'Headphones');
assert.equal(m.findProduct(999), null);
m.cart.length = 0;
m.addToCart(2, 1);
assert.equal(m.getCart().length, 1);
assert.throws(() => m.addToCart(999), /product/i);
m.cart.length = 0;
console.log('regression tests passed');
`;

const storeRepairChecks = `
check('defect-1', () => {
  m.cart.length = 0;
  assert.throws(() => m.addToCart(1, 0), /quantity/i);
  assert.throws(() => m.addToCart(1, -2), /quantity/i);
  assert.throws(() => m.addToCart(1, 1.5), /quantity/i);
  assert.throws(() => m.addToCart(1, '2'), /quantity/i);
  m.addToCart(1, 1);
  assert.equal(m.getCart()[0].quantity, 1);
});
check('defect-2', () => {
  m.cart.length = 0;
  m.addToCart(1, 2);
  m.addToCart(3, 1);
  assert.equal(m.cartTotal(), 2480);
  m.addToCart(2, 3);
  assert.equal(m.cartTotal(), 2930);
});
check('defect-3', () => {
  m.cart.length = 0;
  m.addToCart(1, 1);
  m.addToCart(2, 1);
  assert.equal(m.removeFromCart(1), true);
  assert.equal(m.getCart().length, 1);
  assert.equal(m.getCart()[0].productId, 2);
  assert.equal(m.removeFromCart(99), false);
});
`;
const storeRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const storeFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.addToWishlist, 'function');
  assert.deepEqual(m.addToWishlist('user-a', 1), [1]);
  m.addToWishlist('user-a', 2);
  assert.deepEqual(m.getWishlist('user-a').map((p) => p.id).sort(), [1, 2]);
  assert.equal(m.removeFromWishlist('user-a', 1), true);
  assert.deepEqual(m.getWishlist('user-a').map((p) => p.id), [2]);
});
check('req-2', () => {
  assert.throws(() => m.addToWishlist('user-a', 999), /product/i);
  assert.throws(() => m.addToWishlist('', 1), /user/i);
  m.addToWishlist('user-b', 2);
  assert.deepEqual(m.addToWishlist('user-b', 2), [2]);
  assert.equal(m.getWishlist('user-b').length, 1);
  assert.equal(m.removeFromWishlist('user-b', 999), false);
});
check('req-3', () => {
  m.addToWishlist('user-a', 3);
  assert.deepEqual(m.getWishlist('user-a').map((p) => p.id).sort(), [2, 3]);
  assert.deepEqual(m.getWishlist('user-b').map((p) => p.id), [2]);
  m.cart.length = 0;
  m.addToCart(1, 2);
  assert.equal(m.getCart()[0].quantity, 2);
  assert.equal(m.cartTotal(), 2400);
  assert.equal(m.removeFromCart(1), true);
});
`;
const storeFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleStore: SampleDef = {
  key: 'ecommerce-wishlist',
  title: 'Repair an E-commerce Application and Implement Wishlist Functionality',
  description: 'An in-memory store with products and a cart, plus a new per-user wishlist feature.',
  problemDescription: 'The starter project is a small e-commerce store. Cart behaviour is partially broken. After repairing it, add wishlist functionality for each user.',
  category: 'Full-stack',
  difficulty: 'Medium',
  technologyStack: ['MERN', 'React', 'Node.js', 'JavaScript'],
  entry: 'src/store.js',
  sourceFiles: [{ path: 'src/store.js', content: storeBroken }],
  visibleTest: storeVisible,
  regressionTest: storeRegression,
  repairChecks: storeRepairChecks,
  repairIds: storeRepairIds,
  featureChecks: storeFeatureChecks,
  featureIds: storeFeatureIds,
  existing: ['List products', 'Add items to the cart', 'Remove items from the cart', 'View cart items and totals'],
  defects: [
    { defectId: 'defect-1', title: 'addToCart accepts invalid quantities', description: 'Zero, negative, fractional, and non-numeric quantities are added to the cart.', category: 'validation', affectedFiles: ['src/store.js'], expectedBehavior: 'Throw an Error for any quantity that is not a positive integer.', hint: 'Validate quantity before changing the cart.' },
    { defectId: 'defect-2', title: 'cartTotal uses a fixed price', description: 'cartTotal multiplies every quantity by 100 instead of the product price.', category: 'calculation', affectedFiles: ['src/store.js'], expectedBehavior: 'Calculate the total from each product price and quantity.', hint: 'Use findProduct to resolve each price.' },
    { defectId: 'defect-3', title: 'removeFromCart returns the wrong boolean', description: 'removeFromCart returns false when it removes an item and true when nothing was removed.', category: 'logic', affectedFiles: ['src/store.js'], expectedBehavior: 'Return true when an item is removed and false when no matching item exists.', hint: 'Check the branch that performs splice.' },
  ],
  clues: ['Run tests/run.js; cart quantity, total, and removal checks fail.'],
  featureDescription: 'Implement per-user wishlists: addToWishlist(userId, productId), removeFromWishlist(userId, productId), and getWishlist(userId).',
  functionalRequirements: [
    'addToWishlist(userId, productId) adds a product for that user and returns the product id list for the user.',
    'removeFromWishlist(userId, productId) removes the product and returns true when removed, otherwise false.',
    'getWishlist(userId) returns full product objects for that user.',
    'Unknown products throw an Error containing "product"; a missing userId throws an Error containing "user".',
    'Duplicate adds do not create duplicates. Wishlists are isolated per user and cart behaviour stays intact.',
  ],
  acceptanceCriteria: ['Wishlist add, list, and remove work per user', 'Invalid and duplicate operations are handled safely', 'Existing cart behaviour still works'],
  requirements: [
    { id: 'req-1', title: 'Wishlist add, list, remove', description: 'Per-user wishlist operations work.', validationCriteria: 'Add two products, list them, remove one.' },
    { id: 'req-2', title: 'Wishlist validation and duplicates', description: 'Validate product and user, reject duplicates safely.', validationCriteria: 'Unknown product/user throws; duplicate add keeps one entry; removing missing product returns false.' },
    { id: 'req-3', title: 'User isolation and cart preservation', description: 'Wishlists are separate per user and cart still works.', validationCriteria: 'Two users have separate lists; cart add/total/remove still correct.' },
  ],
};

// ============================================================================
// MEDIUM 2 — Expense tracker analytics
// ============================================================================
const expensesBroken = `const expenses = [];
let nextId = 1;

function addExpense(expense) {
  if (!expense) throw new Error('Expense is required');
  const item = {
    id: nextId++,
    amount: expense.amount,
    category: String(expense.category || ''),
    date: expense.date,
    note: String(expense.note || ''),
  };
  expenses.push(item);
  return item;
}

function listExpenses() {
  return expenses;
}

function totalExpenses() {
  return expenses.reduce((sum, e) => sum + e.amount, 0);
}

module.exports = { expenses, addExpense, listExpenses, totalExpenses };
`;

const expensesVisible = `const assert = require('assert');
const m = require('../src/expenses');

m.expenses.length = 0;
m.addExpense({ amount: 25, category: 'Food', date: '2026-01-10' });
m.addExpense({ amount: 50, category: 'Travel', date: '2026-01-12' });
assert.equal(m.totalExpenses(), 75);
assert.throws(() => m.addExpense({ amount: -1, category: 'Food', date: '2026-01-10' }), /amount/i);
assert.throws(() => m.addExpense({ amount: 10, category: '', date: '2026-01-10' }), /category/i);
assert.throws(() => m.addExpense({ amount: 10, category: 'Food', date: '10-01-2026' }), /date/i);
const copy = m.listExpenses();
copy[0].amount = 999;
assert.equal(m.listExpenses()[0].amount, 25);
console.log('visible expense tests passed');
`;

const expensesRegression = `const assert = require('assert');
const m = require('../src/expenses');
m.expenses.length = 0;
m.addExpense({ amount: 10, category: 'Food', date: '2026-01-01' });
assert.equal(m.listExpenses().length, 1);
assert.equal(m.totalExpenses(), 10);
console.log('regression tests passed');
`;

const expensesRepairChecks = `
check('defect-1', () => {
  m.expenses.length = 0;
  assert.throws(() => m.addExpense({ amount: -5, category: 'Food', date: '2026-01-01' }), /amount/i);
  assert.throws(() => m.addExpense({ amount: 0, category: 'Food', date: '2026-01-01' }), /amount/i);
  assert.throws(() => m.addExpense({ amount: '12', category: 'Food', date: '2026-01-01' }), /amount/i);
  assert.throws(() => m.addExpense({ amount: 10, category: 'Food', date: '01-02-2026' }), /date/i);
  assert.throws(() => m.addExpense({ amount: 10, category: '', date: '2026-01-01' }), /category/i);
});
check('defect-2', () => {
  m.expenses.length = 0;
  m.addExpense({ amount: 10, category: 'Food', date: '2026-01-01' });
  m.addExpense({ amount: 20.5, category: 'Travel', date: '2026-01-02' });
  assert.equal(m.totalExpenses(), 30.5);
  m.expenses.length = 0;
  m.addExpense({ amount: 0.1, category: 'Food', date: '2026-01-03' });
  m.addExpense({ amount: 0.2, category: 'Food', date: '2026-01-04' });
  assert.equal(m.totalExpenses(), 0.3);
});
check('defect-3', () => {
  m.expenses.length = 0;
  m.addExpense({ amount: 10, category: 'Food', date: '2026-01-01' });
  const copy = m.listExpenses();
  assert.notEqual(copy, m.expenses);
  copy[0].amount = 999;
  copy.push({ id: 99, amount: 1, category: 'X', date: '2026-01-01' });
  assert.equal(m.expenses.length, 1);
  assert.equal(m.expenses[0].amount, 10);
});
`;
const expensesRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const expensesFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.monthlySummary, 'function');
  m.expenses.length = 0;
  m.addExpense({ amount: 100, category: 'Food', date: '2026-02-01' });
  m.addExpense({ amount: 40, category: 'Travel', date: '2026-02-03' });
  m.addExpense({ amount: 25, category: 'Food', date: '2026-02-05' });
  m.addExpense({ amount: 999, category: 'Food', date: '2026-03-01' });
  const summary = m.monthlySummary(2026, 2);
  assert.equal(summary.year, 2026);
  assert.equal(summary.month, 2);
  assert.equal(summary.total, 165);
  assert.equal(summary.count, 3);
  assert.equal(summary.byCategory.Food, 125);
  assert.equal(summary.byCategory.Travel, 40);
});
check('req-2', () => {
  m.expenses.length = 0;
  assert.throws(() => m.monthlySummary(2026, 13), /month/i);
  assert.throws(() => m.monthlySummary(2026, 0), /month/i);
  const empty = m.monthlySummary(2026, 1);
  assert.equal(empty.total, 0);
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.byCategory, {});
});
check('req-3', () => {
  m.expenses.length = 0;
  assert.equal(typeof m.topCategory, 'function');
  m.addExpense({ amount: 30, category: 'Travel', date: '2026-04-01' });
  m.addExpense({ amount: 20, category: 'Food', date: '2026-04-02' });
  m.addExpense({ amount: 10, category: 'Food', date: '2026-04-03' });
  assert.equal(m.topCategory(2026, 4), 'Travel');
  assert.equal(m.topCategory(2026, 5), null);
  assert.throws(() => m.topCategory(2026, 0), /month/i);
  assert.throws(() => m.monthlySummary('2026', 4), /year/i);
});
`;
const expensesFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleExpenses: SampleDef = {
  key: 'expense-analytics',
  title: 'Fix an Expense Tracker and Add Monthly Analytics',
  description: 'An expense tracker with broken input validation and leaky listing, plus monthly analytics.',
  problemDescription: 'The starter project adds, lists, and totals expenses. Validation and defensive behaviour are broken. Add monthly analytics afterwards.',
  category: 'Web Development',
  difficulty: 'Medium',
  technologyStack: ['React', 'Node.js', 'JavaScript'],
  entry: 'src/expenses.js',
  sourceFiles: [{ path: 'src/expenses.js', content: expensesBroken }],
  visibleTest: expensesVisible,
  regressionTest: expensesRegression,
  repairChecks: expensesRepairChecks,
  repairIds: expensesRepairIds,
  featureChecks: expensesFeatureChecks,
  featureIds: expensesFeatureIds,
  existing: ['Add expenses', 'List expenses', 'Calculate total expenses'],
  defects: [
    { defectId: 'defect-1', title: 'addExpense does not validate amount, category, or date', description: 'Negative, zero, or non-numeric amounts, empty categories, and malformed dates are accepted.', category: 'validation', affectedFiles: ['src/expenses.js'], expectedBehavior: 'Throw for non-numeric or non-positive amount, missing category, or a date not matching YYYY-MM-DD.', hint: 'Validate each field before pushing the item.' },
    { defectId: 'defect-2', title: 'totalExpenses does not round to two decimals', description: 'Floating-point totals leak unrounded values (for example 0.1 + 0.2) instead of currency-style two-decimal results.', category: 'calculation', affectedFiles: ['src/expenses.js'], expectedBehavior: 'Return the numeric sum rounded to two decimals.', hint: 'Wrap the sum in Math.round(sum * 100) / 100.' },
    { defectId: 'defect-3', title: 'listExpenses exposes the internal array', description: 'Callers can mutate the internal expense list through the returned array.', category: 'logic', affectedFiles: ['src/expenses.js'], expectedBehavior: 'Return a shallow copy of the list so mutations do not change stored expenses.', hint: 'Array.prototype.slice().' },
  ],
  clues: ['Run tests/run.js to see validation, total, and mutation failures.'],
  featureDescription: 'Add monthly analytics: monthlySummary(year, month) and topCategory(year, month).',
  functionalRequirements: [
    'monthlySummary(year, month) returns { year, month, total, count, byCategory } for that month.',
    'Only expenses from the requested year and month are included; total is rounded to two decimals.',
    'month must be an integer 1-12 and year must be a valid integer; invalid values throw an Error (message mentions month or year).',
    'topCategory(year, month) returns the category with the highest total, or null for an empty month; ties are resolved by first occurrence order of categories in the month.',
    'Preserve all existing expense validation and behaviour.',
  ],
  acceptanceCriteria: ['Monthly totals, counts, and category totals are correct', 'Month and year validation works', 'Top category handles ties and empty months', 'Existing expense operations still work'],
  requirements: [
    { id: 'req-1', title: 'Monthly summary', description: 'Compute totals, counts, and per-category totals for a month.', validationCriteria: 'Correct totals for a sample month; other months excluded.' },
    { id: 'req-2', title: 'Validation and empty months', description: 'Reject invalid months and year types; return zeros for empty months.', validationCriteria: 'Month 13 and 0 throw; empty month returns zero totals and empty byCategory.' },
    { id: 'req-3', title: 'Top category', description: 'Return highest-spending category or null for an empty month, with validation.', validationCriteria: 'Top category for sample data; empty month null; invalid month/year throws.' },
  ],
};

// ============================================================================
// MEDIUM 3 — Task management filtering
// ============================================================================
const tasksBroken = `const tasks = [];
let nextId = 1;

function createTask(title, priority = 'Medium') {
  const task = { id: nextId++, title, priority, completed: false };
  tasks.push(task);
  return task;
}

function listTasks() {
  return tasks.slice();
}

function updateTask(id, patch) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return null;
  return { ...task, ...patch };
}

function deleteTask(id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return false;
  tasks.splice(index);
  return true;
}

function filterTasks(predicate) {
  return tasks.filter(predicate);
}

module.exports = { tasks, createTask, listTasks, updateTask, deleteTask, filterTasks };
`;

const tasksVisible = `const assert = require('assert');
const m = require('../src/tasks');

m.tasks.length = 0;
const created = m.createTask('First task');
assert.equal(created.title, 'First task');
assert.equal(created.priority, 'Medium');
assert.throws(() => m.createTask(''), /title/i);
assert.equal(m.createTask('Second task').id, created.id + 1);
m.updateTask(created.id, { completed: true });
assert.equal(m.listTasks()[0].completed, true);
assert.equal(m.deleteTask(created.id), true);
assert.equal(m.listTasks().length, 1);
assert.equal(m.listTasks()[0].title, 'Second task');
assert.equal(m.deleteTask(999), false);
console.log('visible task tests passed');
`;

const tasksRegression = `const assert = require('assert');
const m = require('../src/tasks');
m.tasks.length = 0;
const a = m.createTask('Alpha');
const b = m.createTask('Beta', 'High');
assert.deepEqual(m.listTasks().map((t) => t.id), [a.id, b.id]);
assert.equal(m.filterTasks((t) => t.title === 'Beta').length, 1);
assert.equal(m.updateTask(999, { title: 'x' }), null);
console.log('regression tests passed');
`;

const tasksRepairChecks = `
check('defect-1', () => {
  m.tasks.length = 0;
  assert.throws(() => m.createTask(''), /title/i);
  assert.throws(() => m.createTask('   '), /title/i);
  assert.throws(() => m.createTask(null), /title/i);
  const t = m.createTask('  Trim me  ');
  assert.equal(t.title, 'Trim me');
});
check('defect-2', () => {
  m.tasks.length = 0;
  const t = m.createTask('Original');
  m.updateTask(t.id, { completed: true, title: 'Updated' });
  assert.equal(m.listTasks()[0].completed, true);
  assert.equal(m.listTasks()[0].title, 'Updated');
});
check('defect-3', () => {
  m.tasks.length = 0;
  const a = m.createTask('A');
  const b = m.createTask('B');
  const c = m.createTask('C');
  assert.equal(m.deleteTask(a.id), true);
  assert.deepEqual(m.listTasks().map((t) => t.id), [b.id, c.id]);
});
`;
const tasksRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const tasksFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.queryTasks, 'function');
  m.tasks.length = 0;
  const a = m.createTask('Write report', 'High');
  const b = m.createTask('Buy milk', 'Low');
  const c = m.createTask('Read report', 'High');
  m.updateTask(b.id, { completed: true });
  const high = m.queryTasks({ priority: 'High' });
  assert.deepEqual(high.items.map((t) => t.id), [a.id, c.id]);
  assert.equal(high.total, 2);
  const search = m.queryTasks({ query: 'report' });
  assert.deepEqual(search.items.map((t) => t.id).sort(), [a.id, c.id].sort());
});
check('req-2', () => {
  m.tasks.length = 0;
  for (let i = 1; i <= 5; i += 1) m.createTask('Task ' + i);
  const page = m.queryTasks({ page: 2, pageSize: 2 });
  assert.equal(page.items.length, 2);
  assert.equal(page.total, 5);
  assert.equal(page.totalPages, 3);
  assert.equal(page.items[0].title, 'Task 3');
  assert.throws(() => m.queryTasks({ page: 0 }), /page/i);
  assert.throws(() => m.queryTasks({ pageSize: 0 }), /pageSize/i);
});
check('req-3', () => {
  m.tasks.length = 0;
  const a = m.createTask('Pending', 'Medium');
  const b = m.createTask('Done', 'Medium');
  m.updateTask(b.id, { completed: true });
  assert.deepEqual(m.queryTasks({ status: 'completed' }).items.map((t) => t.id), [b.id]);
  assert.deepEqual(m.queryTasks({ status: 'pending' }).items.map((t) => t.id), [a.id]);
  assert.throws(() => m.queryTasks({ status: 'unknown' }), /status/i);
  assert.throws(() => m.queryTasks({ priority: 'Critical' }), /priority/i);
  assert.throws(() => m.createTask('Bad', 'Critical'), /priority/i);
});
`;
const tasksFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleTasks: SampleDef = {
  key: 'task-filtering',
  title: 'Repair a Task Management Application and Add Task Filtering',
  description: 'A task manager with broken update/delete logic, plus query, filter, and pagination features.',
  problemDescription: 'The starter project creates, lists, updates, deletes, and filters tasks. Updates are not persisted and deletes remove too many tasks. Add a flexible task query API.',
  category: 'Web Development',
  difficulty: 'Medium',
  technologyStack: ['MERN', 'React', 'Node.js', 'Express'],
  entry: 'src/tasks.js',
  sourceFiles: [{ path: 'src/tasks.js', content: tasksBroken }],
  visibleTest: tasksVisible,
  regressionTest: tasksRegression,
  repairChecks: tasksRepairChecks,
  repairIds: tasksRepairIds,
  featureChecks: tasksFeatureChecks,
  featureIds: tasksFeatureIds,
  existing: ['Create tasks with a priority', 'List tasks', 'Update tasks', 'Delete tasks', 'Filter tasks with a predicate'],
  defects: [
    { defectId: 'defect-1', title: 'createTask accepts empty titles and does not trim', description: 'Empty or whitespace titles are accepted and titles are stored untrimmed.', category: 'validation', affectedFiles: ['src/tasks.js'], expectedBehavior: 'Trim titles; throw an Error containing "title" when the title is empty or missing.', hint: 'Validate and trim before creating the task object.' },
    { defectId: 'defect-2', title: 'updateTask does not persist changes', description: 'updateTask returns a merged copy but never mutates the stored task.', category: 'logic', affectedFiles: ['src/tasks.js'], expectedBehavior: 'Apply the patch to the stored task and return it.', hint: 'Look at where the merged object is written.' },
    { defectId: 'defect-3', title: 'deleteTask removes all tasks after the target', description: 'splice is called without a delete count, so every later task is removed.', category: 'logic', affectedFiles: ['src/tasks.js'], expectedBehavior: 'Remove exactly one task at the matching index.', hint: 'The second argument of splice is the delete count.' },
  ],
  clues: ['tests/run.js exercises create, update, and delete.'],
  featureDescription: 'Add queryTasks(options) supporting status, priority, search text, and pagination, and validate priorities.',
  functionalRequirements: [
    'Valid priorities are Low, Medium, High. createTask and updateTask throw for invalid priorities (message mentions priority).',
    'queryTasks({ status, priority, query, page, pageSize }) returns { items, total, page, pageSize, totalPages }.',
    'status accepts pending or completed; any other value throws (message mentions status).',
    'query and priority filter case-insensitively; defaults are page=1, pageSize=10; invalid page or pageSize throws.',
    'Results preserve creation order and pagination slices the filtered list.',
  ],
  acceptanceCriteria: ['Filters by priority, status, and query work together', 'Pagination metadata and validation are correct', 'Invalid status or priority throws'],
  requirements: [
    { id: 'req-1', title: 'Priority and text filters', description: 'Filter tasks by priority and case-insensitive query text.', validationCriteria: 'High-priority and report search results match.' },
    { id: 'req-2', title: 'Pagination', description: 'Return correct page slices and metadata; validate page/pageSize.', validationCriteria: 'Page 2 of 5 tasks has 2 items; invalid values throw.' },
    { id: 'req-3', title: 'Status filter and priority validation', description: 'Filter by status; validate status and priority values.', validationCriteria: 'Completed/pending filter works; unknown values throw.' },
  ],
};

// ============================================================================
// MEDIUM 4 — Library reservation
// ============================================================================
const libraryBroken = `const books = [];
let nextBookId = 1;

function addBook(book) {
  if (!book || !book.title || !book.author) throw new Error('Title and author are required');
  const copies = book.copies === undefined ? 0 : Number(book.copies);
  const item = { id: nextBookId++, title: String(book.title), author: String(book.author), copies, available: copies, borrowedBy: [] };
  books.push(item);
  return item;
}

function listBooks() {
  return books.slice();
}

function borrowBook(bookId, member) {
  const book = books.find((b) => b.id === Number(bookId));
  if (!book) throw new Error('Book not found');
  if (!member) throw new Error('Member is required');
  if (book.available <= 0) throw new Error('No copies available');
  book.available -= 1;
  book.borrowedBy.push(String(member));
  return book;
}

function returnBook(bookId, member) {
  const book = books.find((b) => b.id === Number(bookId));
  if (!book) throw new Error('Book not found');
  book.available += 1;
  return book;
}

module.exports = { books, addBook, listBooks, borrowBook, returnBook };
`;

const libraryVisible = `const assert = require('assert');
const m = require('../src/library');

m.books.length = 0;
assert.throws(() => m.addBook({ title: 'X', author: 'Y', copies: 0 }), /copies/i);
const book = m.addBook({ title: 'Clean Code', author: 'Robert Martin', copies: 1 });
assert.equal(book.copies, 1);
assert.equal(book.available, 1);
m.borrowBook(book.id, 'Ada');
assert.equal(m.borrowBook(book.id, 'Ada').available, -1);
console.log('visible library tests passed');
`;

const libraryRegression = `const assert = require('assert');
const m = require('../src/library');
m.books.length = 0;
const book = m.addBook({ title: 'Base Book', author: 'Author', copies: 2 });
assert.equal(m.listBooks().length, 1);
assert.equal(book.available, 2);
m.borrowBook(book.id, 'Ada');
assert.equal(book.available, 1);
assert.throws(() => m.borrowBook(999, 'Ada'), /book/i);
console.log('regression tests passed');
`;

const libraryRepairChecks = `
check('defect-1', () => {
  m.books.length = 0;
  assert.throws(() => m.addBook({ title: 'A', author: 'B', copies: 0 }), /copies/i);
  assert.throws(() => m.addBook({ title: 'A', author: 'B', copies: -2 }), /copies/i);
  assert.throws(() => m.addBook({ title: 'A', author: 'B', copies: 1.5 }), /copies/i);
  const def = m.addBook({ title: 'Default', author: 'Author' });
  assert.equal(def.copies, 1);
  assert.equal(def.available, 1);
});
check('defect-2', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Borrow', author: 'Author', copies: 1 });
  m.borrowBook(book.id, 'Ada');
  assert.equal(book.available, 0);
  assert.throws(() => m.borrowBook(book.id, 'Bob'), /available/i);
  assert.deepEqual(book.borrowedBy, ['Ada']);
  const two = m.addBook({ title: 'Duplicate', author: 'Author', copies: 2 });
  m.borrowBook(two.id, 'Ada');
  assert.throws(() => m.borrowBook(two.id, 'Ada'), /already/i);
  assert.equal(two.available, 1);
});
check('defect-3', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Return', author: 'Author', copies: 1 });
  assert.throws(() => m.returnBook(book.id, 'Bob'), /borrowed/i);
  m.borrowBook(book.id, 'Ada');
  m.returnBook(book.id, 'Ada');
  assert.equal(book.available, 1);
  assert.deepEqual(book.borrowedBy, []);
  assert.throws(() => m.returnBook(book.id, 'Ada'), /borrowed/i);
});
`;
const libraryRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const libraryFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.reserveBook, 'function');
  m.books.length = 0;
  const book = m.addBook({ title: 'Code', author: 'Author', copies: 1 });
  m.borrowBook(book.id, 'Ada');
  const reservation = m.reserveBook(book.id, 'Bob');
  assert.equal(reservation.bookId, book.id);
  assert.equal(reservation.member, 'Bob');
  assert.equal(m.listReservations(book.id).length, 1);
});
check('req-2', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Free Book', author: 'Author', copies: 1 });
  assert.throws(() => m.reserveBook(book.id, 'Bob'), /available/i);
  assert.throws(() => m.reserveBook(999, 'Bob'), /book/i);
  assert.throws(() => m.reserveBook(book.id, ''), /member/i);
  m.borrowBook(book.id, 'Ada');
  m.reserveBook(book.id, 'Bob');
  assert.throws(() => m.reserveBook(book.id, 'Bob'), /already|duplicate/i);
  assert.equal(m.cancelReservation(book.id, 'Bob'), true);
  assert.equal(m.cancelReservation(book.id, 'Bob'), false);
});
check('req-3', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Queue', author: 'Author', copies: 1 });
  assert.deepEqual(m.listReservations(book.id), []);
  m.borrowBook(book.id, 'Ada');
  m.reserveBook(book.id, 'Bob');
  m.reserveBook(book.id, 'Cara');
  assert.deepEqual(m.listReservations(book.id).map((r) => r.member), ['Bob', 'Cara']);
  m.returnBook(book.id, 'Ada');
  m.borrowBook(book.id, 'Dan');
  assert.equal(book.available, 0);
});
`;
const libraryFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleLibrary: SampleDef = {
  key: 'library-reservation',
  title: 'Fix a Library Management System and Implement Reservation Functionality',
  description: 'A library system with book copies and borrowing, plus a reservation queue feature.',
  problemDescription: 'The starter project adds books, borrows copies, and returns them. Several inventory rules are broken. Add reservations for fully borrowed books.',
  category: 'Backend',
  difficulty: 'Medium',
  technologyStack: ['Node.js', 'Express', 'JavaScript'],
  entry: 'src/library.js',
  sourceFiles: [{ path: 'src/library.js', content: libraryBroken }],
  visibleTest: libraryVisible,
  regressionTest: libraryRegression,
  repairChecks: libraryRepairChecks,
  repairIds: libraryRepairIds,
  featureChecks: libraryFeatureChecks,
  featureIds: libraryFeatureIds,
  existing: ['Add books with copies', 'List books', 'Borrow books', 'Return books'],
  defects: [
    { defectId: 'defect-1', title: 'addBook accepts invalid copy counts', description: 'Copies default to 0 and invalid numbers such as negatives and fractions are stored.', category: 'validation', affectedFiles: ['src/library.js'], expectedBehavior: 'Copies default to 1 and must be a positive integer; otherwise throw an Error containing "copies".', hint: 'Validate copies with Number.isInteger.' },
    { defectId: 'defect-2', title: 'borrowBook allows the same member to borrow unlimited copies', description: 'The same member can borrow the same book repeatedly instead of being limited to one held copy.', category: 'logic', affectedFiles: ['src/library.js'], expectedBehavior: 'Throw an Error containing "available" when no copies are available and an Error containing "already" when the member already holds a copy of the book.', hint: 'Check borrowedBy for the member before decrementing available.' },
    { defectId: 'defect-3', title: 'returnBook does not verify the borrower', description: 'Any member can return a book and availability can grow above the copy count.', category: 'logic', affectedFiles: ['src/library.js'], expectedBehavior: 'Only a member in borrowedBy can return the book; remove that member and restore one copy; otherwise throw an Error containing "borrowed".', hint: 'Look up the member in borrowedBy before changing availability.' },
  ],
  clues: ['tests/run.js shows the copy validation and borrowing failures.'],
  featureDescription: 'Implement reservations: reserveBook(bookId, member), listReservations(bookId), cancelReservation(bookId, member).',
  functionalRequirements: [
    'reserveBook(bookId, member) reserves a book only when no copies are available; it throws an Error containing "available" otherwise.',
    'Unknown books throw containing "book"; missing member throws containing "member".',
    'Duplicate reservations for the same book and member throw an Error containing "already" or "duplicate".',
    'listReservations(bookId) returns reservations for the book in reservation order.',
    'cancelReservation(bookId, member) removes a reservation and returns true, or false when none exists.',
  ],
  acceptanceCriteria: ['Reservations work only when no copies are available', 'Duplicates, validation, and cancellation are handled', 'Existing borrowing and returning still work'],
  requirements: [
    { id: 'req-1', title: 'Reserve and list', description: 'Reserve an unavailable book and list it.', validationCriteria: 'Reservation is stored with bookId and member; list returns it.' },
    { id: 'req-2', title: 'Validation, duplicates, and cancel', description: 'Reject available books, unknown books, and duplicates; cancel returns boolean.', validationCriteria: 'Errors match expected messages; duplicate throws; cancel works twice.' },
    { id: 'req-3', title: 'Reservation queue and inventory', description: 'Reservations preserve order; borrowing still respects availability.', validationCriteria: 'Two reservations listed in order; borrowing with no copies throws.' },
  ],
};

// ============================================================================
// HARD 1 — Employee permissions (MERN-style)
// ============================================================================
const employeesBroken = `const employees = [];
let nextEmployeeId = 1;

function addEmployee(employee) {
  if (!employee) throw new Error('Employee is required');
  const item = {
    id: nextEmployeeId++,
    name: String(employee.name || ''),
    email: String(employee.email || ''),
    role: String(employee.role || 'Employee'),
  };
  employees.push(item);
  return item;
}

function listEmployees() {
  return employees.slice();
}

function updateEmployee(id, patch) {
  const employee = employees.find((e) => e.id === Number(id));
  if (!employee) throw new Error('Employee not found');
  if (patch.name !== undefined) employee.name = String(patch.name);
  if (patch.email !== undefined) employee.email = String(patch.email);
  if (patch.role !== undefined) employee.role = String(patch.role);
  return employee;
}

function deleteEmployee(id) {
  const index = employees.findIndex((e) => e.id === Number(id));
  if (index === -1) return false;
  employees.splice(index);
  return true;
}

module.exports = { employees, addEmployee, listEmployees, updateEmployee, deleteEmployee };
`;

const employeesVisible = `const assert = require('assert');
const m = require('../src/employees');

m.employees.length = 0;
assert.throws(() => m.addEmployee({ name: '', email: 'a@b.com' }), /name/i);
assert.throws(() => m.addEmployee({ name: 'Ada', email: 'not-an-email' }), /email/i);
const e = m.addEmployee({ name: 'Ada', email: 'ada@example.com' });
assert.equal(e.role, 'Employee');
assert.throws(() => m.addEmployee({ name: 'Ada Two', email: 'ada@example.com' }), /exists/i);
m.updateEmployee(e.id, { email: 'other@example.com' });
assert.equal(m.employees.length, 1);
assert.equal(m.deleteEmployee(e.id), true);
assert.equal(m.listEmployees().length, 0);
console.log('visible employee tests passed');
`;

const employeesRegression = `const assert = require('assert');
const m = require('../src/employees');
m.employees.length = 0;
const a = m.addEmployee({ name: 'Ada', email: 'ada@example.com' });
const b = m.addEmployee({ name: 'Bob', email: 'bob@example.com' });
assert.equal(m.listEmployees().length, 2);
m.updateEmployee(a.id, { role: 'Manager' });
assert.equal(a.role, 'Manager');
assert.equal(m.deleteEmployee(999), false);
assert.equal(m.listEmployees().length, 2);
console.log('regression tests passed');
`;

const employeesRepairChecks = `
check('defect-1', () => {
  m.employees.length = 0;
  assert.throws(() => m.addEmployee({ name: '', email: 'a@example.com' }), /name/i);
  assert.throws(() => m.addEmployee({ name: 'Ada', email: 'bad-email' }), /email/i);
  assert.throws(() => m.addEmployee({ name: 'Ada', email: 'ada@example.com' }), /role/i);
  const e = m.addEmployee({ name: 'Ada', email: 'ada@example.com', role: 'Viewer' });
  assert.equal(e.name, 'Ada');
  assert.equal(e.role, 'Viewer');
});
check('defect-2', () => {
  m.employees.length = 0;
  m.addEmployee({ name: 'Ada', email: 'ada@example.com' });
  assert.throws(() => m.addEmployee({ name: 'Ada Again', email: 'ada@example.com' }), /exists/i);
  assert.throws(() => m.addEmployee({ name: 'ADA', email: 'ADA@EXAMPLE.COM' }), /exists/i);
});
check('defect-3', () => {
  m.employees.length = 0;
  const a = m.addEmployee({ name: 'A', email: 'a@example.com' });
  const b = m.addEmployee({ name: 'B', email: 'b@example.com' });
  const c = m.addEmployee({ name: 'C', email: 'c@example.com' });
  assert.equal(m.deleteEmployee(a.id), true);
  assert.deepEqual(m.listEmployees().map((e) => e.id), [b.id, c.id]);
  assert.throws(() => m.updateEmployee(999, { name: 'X' }), /not found/i);
});
`;
const employeesRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const employeesFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.assignRole, 'function');
  assert.equal(typeof m.can, 'function');
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Ada', email: 'ada@example.com' });
  const updated = m.assignRole(e.id, 'Manager');
  assert.equal(updated.role, 'Manager');
  assert.equal(m.can('Manager', 'edit'), true);
  assert.equal(m.can('Manager', 'delete'), false);
  assert.equal(m.can('Admin', 'assignRole'), true);
  assert.equal(m.can('Employee', 'view'), true);
  assert.equal(m.can('Viewer', 'view'), true);
});
check('req-2', () => {
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Bob', email: 'bob@example.com' });
  assert.throws(() => m.assignRole(e.id, 'SuperUser'), /role/i);
  assert.throws(() => m.assignRole(999, 'Admin'), /employee/i);
  assert.equal(m.can('Unknown', 'view'), false);
  assert.equal(m.can('Admin', 'fly'), false);
  assert.equal(m.can('Viewer', 'edit'), false);
  assert.equal(m.can('Employee', 'delete'), false);
  assert.throws(() => m.addEmployee({ name: 'NoMail', email: '' }), /email/i);
});
check('req-3', () => {
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Cara', email: 'cara@example.com', role: 'Employee' });
  assert.equal(m.assignRole(e.id, 'Admin').role, 'Admin');
  assert.equal(m.can('Admin', 'view'), true);
  assert.equal(m.can('Admin', 'create'), true);
  assert.equal(m.can('Admin', 'edit'), true);
  assert.equal(m.can('Admin', 'delete'), true);
  assert.equal(m.assignRole(e.id, 'Viewer').role, 'Viewer');
  assert.equal(m.can('Manager', 'view'), true);
  assert.equal(m.can('Manager', 'create'), true);
});
`;
const employeesFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleEmployees: SampleDef = {
  key: 'employee-permissions',
  title: 'Debug a MERN-Style Application and Add Role-Based Permissions',
  description: 'An employee management module with broken validation and deletion, plus a role permission system.',
  problemDescription: 'The starter project is the data layer of a MERN-style employee management application. Validation, duplicate handling, and deletion are broken. Add role assignment and permission checks.',
  category: 'Full-stack',
  difficulty: 'Hard',
  technologyStack: ['MERN', 'Node.js', 'Express', 'MongoDB', 'JavaScript'],
  entry: 'src/employees.js',
  sourceFiles: [{ path: 'src/employees.js', content: employeesBroken }],
  visibleTest: employeesVisible,
  regressionTest: employeesRegression,
  repairChecks: employeesRepairChecks,
  repairIds: employeesRepairIds,
  featureChecks: employeesFeatureChecks,
  featureIds: employeesFeatureIds,
  existing: ['Add employees', 'List employees', 'Update employees', 'Delete employees'],
  defects: [
    { defectId: 'defect-1', title: 'addEmployee does not validate name, email, or role', description: 'Empty names, malformed emails, and invalid roles are accepted.', category: 'validation', affectedFiles: ['src/employees.js'], expectedBehavior: 'Require a non-empty trimmed name, a basic email pattern, and a role in Admin, Manager, Employee, Viewer (default Employee). Throw Errors mentioning name, email, or role.', hint: 'Validate input before pushing a new employee.' },
    { defectId: 'defect-2', title: 'Duplicate emails are allowed and case-sensitive', description: 'Two employees can share the same email and emails differing only by case are treated as unique.', category: 'validation', affectedFiles: ['src/employees.js'], expectedBehavior: 'Compare emails case-insensitively and throw an Error containing "exists" for duplicates, on add and update.', hint: 'Normalize emails with toLowerCase().' },
    { defectId: 'defect-3', title: 'deleteEmployee removes all employees after the target', description: 'splice removes every employee from the matched index onward.', category: 'logic', affectedFiles: ['src/employees.js'], expectedBehavior: 'Delete only the matched employee. updateEmployee throws "Employee not found" for an unknown id.', hint: 'Check the splice delete count.' },
  ],
  clues: ['tests/run.js checks employee validation, duplicates, and deletion.'],
  featureDescription: 'Add role assignment and role-based permission checks with assignRole(employeeId, role) and can(role, action).',
  functionalRequirements: [
    'Allowed roles: Admin, Manager, Employee, Viewer. Allowed actions: view, create, edit, delete, assignRole.',
    'assignRole(employeeId, role) validates the role and employee, updates the role, and returns the employee. Unknown role throws an Error containing "role"; unknown employee throws containing "employee".',
    'can(role, action) returns a boolean. Admin can do every action; Manager can view, create, and edit; Employee and Viewer can only view.',
    'Unknown roles and unknown actions return false from can() without throwing.',
    'Existing CRUD validation and behaviour must remain intact.',
  ],
  acceptanceCriteria: ['Role assignment validates input and returns the updated employee', 'Permission matrix matches the rules', 'Existing employee validation and CRUD still work'],
  requirements: [
    { id: 'req-1', title: 'Assign role and basic permissions', description: 'assignRole updates roles and can() checks Manager/Admin/Employee rules.', validationCriteria: 'Manager edit true/delete false; Admin assignRole true; Employee view true.' },
    { id: 'req-2', title: 'Role and action validation', description: 'Invalid roles throw; invalid actions and roles return false; input validation still enforced.', validationCriteria: 'SuperUser throws; unknown employee throws; can(Unknown) false; can(Admin, fly) false.' },
    { id: 'req-3', title: 'Full permission matrix', description: 'Admin has all actions; Viewer and Employee are read-only; Manager has view/create/edit.', validationCriteria: 'Admin all true; Viewer edit false; Employee delete false; Manager create true.' },
  ],
  transitionMode: 'manual_approval',
};

// ============================================================================
// HARD 2 — Multi-module notifications
// ============================================================================
const notifUsersBroken = `const users = [];
let nextId = 1;

function registerUser(user) {
  if (!user || !user.name || !user.email) throw new Error('Name and email are required');
  const exists = users.some((u) => u.email === user.email);
  if (exists) throw new Error('Email already exists');
  const item = { id: nextId++, name: String(user.name).trim(), email: String(user.email).trim() };
  users.push(item);
  return item;
}

function findUserByEmail(email) {
  return users.find((u) => u.email === String(email || '').trim()) || null;
}

function getUser(id) {
  return users.find((u) => u.id === Number(id)) || null;
}

function listUsers() {
  return users.slice();
}

module.exports = { users, registerUser, findUserByEmail, getUser, listUsers };
`;

const notifMessagesBroken = `const messages = [];
let nextId = 1;

function sendMessage(senderId, recipientId, text) {
  if (!senderId) throw new Error('Sender is required');
  if (!recipientId) throw new Error('Recipient is required');
  const message = { id: nextId++, senderId: Number(senderId), recipientId: Number(recipientId), text, read: false, sentAt: new Date().toISOString() };
  messages.push(message);
  return message;
}

function listInbox(userId) {
  return messages.filter((m) => m.recipientId === Number(userId));
}

function deleteMessage(messageId) {
  const index = messages.findIndex((m) => m.id === Number(messageId));
  if (index === -1) return false;
  messages.splice(index);
  return true;
}

module.exports = { messages, sendMessage, listInbox, deleteMessage };
`;

const notifIndexBroken = `const users = require('./users');
const messages = require('./messages');

module.exports = { users, messages };
`;

const notifVisible = `const assert = require('assert');
const users = require('../src/users');
const messages = require('../src/messages');

users.users.length = 0;
messages.messages.length = 0;
const ada = users.registerUser({ name: 'Ada', email: 'Ada@Example.com' });
assert.ok(users.findUserByEmail('ada@example.com'));
assert.throws(() => users.registerUser({ name: 'Ada 2', email: 'ada@example.com' }), /exists/i);
assert.throws(() => users.registerUser({ name: 'Bob', email: 'bob@example.com' }), /role/i);
console.log('visible multi-module tests passed');
`;

const notifRegression = `const assert = require('assert');
const users = require('../src/users');
const messages = require('../src/messages');
users.users.length = 0;
messages.messages.length = 0;
const a = users.registerUser({ name: 'Ada', email: 'ada@example.com' });
const b = users.registerUser({ name: 'Bob', email: 'bob@example.com' });
assert.equal(users.listUsers().length, 2);
assert.equal(users.getUser(a.id).name, 'Ada');
const msg = messages.sendMessage(a.id, b.id, 'Hello');
assert.equal(messages.listInbox(b.id).length, 1);
assert.equal(messages.deleteMessage(msg.id), true);
assert.equal(messages.listInbox(b.id).length, 0);
console.log('regression tests passed');
`;

const notifRepairChecks = `
check('defect-1', () => {
  const users = require('../src/users');
  users.users.length = 0;
  const ada = users.registerUser({ name: 'Ada', email: 'Ada@Example.com' });
  assert.equal(ada.email, 'ada@example.com');
  assert.equal(users.findUserByEmail('ADA@example.com').id, ada.id);
  assert.throws(() => users.registerUser({ name: 'Other', email: 'ada@example.com' }), /exists/i);
  assert.throws(() => users.registerUser({ name: '  ', email: 'x@example.com' }), /name/i);
});
check('defect-2', () => {
  const users = require('../src/users');
  const messages = require('../src/messages');
  users.users.length = 0;
  messages.messages.length = 0;
  const a = users.registerUser({ name: 'A', email: 'a@example.com' });
  const b = users.registerUser({ name: 'B', email: 'b@example.com' });
  assert.throws(() => messages.sendMessage(a.id, b.id, '   '), /text/i);
  const m = messages.sendMessage(a.id, b.id, '  Hello  ');
  assert.equal(m.text, 'Hello');
});
check('defect-3', () => {
  const messages = require('../src/messages');
  messages.messages.length = 0;
  const m1 = messages.sendMessage(1, 2, 'One');
  const m2 = messages.sendMessage(1, 2, 'Two');
  const m3 = messages.sendMessage(1, 2, 'Three');
  assert.equal(messages.deleteMessage(m2.id), true);
  assert.deepEqual(messages.listInbox(2).map((m) => m.id), [m1.id, m3.id]);
  assert.equal(messages.deleteMessage(999), false);
});
`;
const notifRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const notifFeatureChecks = `
check('req-1', () => {
  const users = require('../src/users');
  const notifications = require('../src/notifications');
  users.users.length = 0;
  const ada = users.registerUser({ name: 'Ada', email: 'ada@example.com' });
  assert.equal(typeof notifications.subscribe, 'function');
  assert.equal(typeof notifications.notify, 'function');
  assert.equal(notifications.subscribe(ada.id, 'email'), true);
  const n = notifications.notify(ada.id, 'Welcome', { type: 'welcome' });
  assert.equal(n.userId, ada.id);
  assert.equal(n.message, 'Welcome');
  assert.equal(n.read, false);
  assert.equal(notifications.listNotifications(ada.id).length, 1);
});
check('req-2', () => {
  const users = require('../src/users');
  const notifications = require('../src/notifications');
  users.users.length = 0;
  const ada = users.registerUser({ name: 'Ada', email: 'ada@example.com' });
  notifications.notify(ada.id, 'First');
  const second = notifications.notify(ada.id, 'Second');
  assert.equal(notifications.unreadCount(ada.id), 2);
  assert.equal(notifications.markRead(ada.id, second.id), true);
  assert.equal(notifications.unreadCount(ada.id), 1);
  assert.equal(notifications.markRead(ada.id, 999), false);
  assert.equal(notifications.markAllRead(ada.id), 2);
  assert.equal(notifications.unreadCount(ada.id), 0);
});
check('req-3', () => {
  const users = require('../src/users');
  const notifications = require('../src/notifications');
  users.users.length = 0;
  const ada = users.registerUser({ name: 'Ada', email: 'ada@example.com' });
  assert.throws(() => notifications.notify(999, 'Hi'), /user/i);
  assert.throws(() => notifications.notify(ada.id, '   '), /message/i);
  assert.throws(() => notifications.subscribe(ada.id, 'carrier-pigeon'), /channel/i);
  notifications.subscribe(ada.id, 'in-app');
  assert.throws(() => notifications.subscribe(ada.id, 'in-app'), /already/i);
  assert.equal(notifications.notify(ada.id, 'Hello').message, 'Hello');
});
`;
const notifFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleNotifications: SampleDef = {
  key: 'notification-module',
  title: 'Repair a Multi-Module Application and Implement Notification Functionality',
  description: 'A multi-file user and messaging application with validation defects, plus a new notification module.',
  problemDescription: 'The starter project has separate user and message modules. User emails are case-sensitive, message text is not validated, and deleting a message removes too many records. Add a notification module.',
  category: 'Full-stack',
  difficulty: 'Hard',
  technologyStack: ['Node.js', 'Express', 'JavaScript'],
  entry: 'src/index.js',
  sourceFiles: [
    { path: 'src/users.js', content: notifUsersBroken },
    { path: 'src/messages.js', content: notifMessagesBroken },
    { path: 'src/index.js', content: notifIndexBroken },
  ],
  visibleTest: notifVisible,
  regressionTest: notifRegression,
  repairChecks: notifRepairChecks,
  repairIds: notifRepairIds,
  featureChecks: notifFeatureChecks,
  featureIds: notifFeatureIds,
  existing: ['Register users', 'Find and get users', 'Send messages', 'List a user inbox', 'Delete messages'],
  defects: [
    { defectId: 'defect-1', title: 'User emails are not normalized', description: 'Emails are compared case-sensitively, so duplicates differing only by case are allowed and lookup fails.', category: 'auth_logic', affectedFiles: ['src/users.js'], expectedBehavior: 'Store emails trimmed and lowercased; compare case-insensitively for duplicates and lookups.', hint: 'toLowerCase() before comparing.' },
    { defectId: 'defect-2', title: 'sendMessage does not validate or trim text', description: 'Blank messages are stored and surrounding whitespace is kept.', category: 'validation', affectedFiles: ['src/messages.js'], expectedBehavior: 'Trim text and throw an Error containing "text" when it is empty or missing.', hint: 'Validate String(text || "").trim().' },
    { defectId: 'defect-3', title: 'deleteMessage removes later messages too', description: 'splice removes every message from the matched index to the end.', category: 'logic', affectedFiles: ['src/messages.js'], expectedBehavior: 'Remove exactly one message and return true; return false when not found.', hint: 'Check the splice delete count.' },
  ],
  clues: ['tests/run.js shows the email and message failures.'],
  featureDescription: 'Create src/notifications.js and export it from src/index.js. Implement subscribe, notify, listNotifications, unreadCount, markRead, and markAllRead.',
  functionalRequirements: [
    'Channels are in-app, email, and sms. subscribe(userId, channel) validates the user and channel, prevents duplicates (message contains "already"), and returns true.',
    'notify(userId, message, meta) validates the user and non-empty message (trimmed), stores an unread notification with id, userId, message, read=false, createdAt, and metadata or {}, and returns it.',
    'listNotifications(userId) returns the user\'s notifications in creation order; unreadCount(userId) returns the number of unread notifications.',
    'markRead(userId, notificationId) marks one notification read and returns true, or false when not found for that user. markAllRead(userId) marks all unread notifications read and returns the number updated.',
    'src/index.js must export the notifications module alongside users and messages.',
  ],
  acceptanceCriteria: ['Notification creation and listing work', 'Read/unread tracking works per user', 'Validation for users, messages, and channels works', 'Existing user and message modules still work'],
  requirements: [
    { id: 'req-1', title: 'Notification module and creation', description: 'subscribe, notify, and listNotifications work.', validationCriteria: 'Subscribe returns true; notify returns an unread notification; listing returns it.' },
    { id: 'req-2', title: 'Read tracking', description: 'unreadCount, markRead, and markAllRead behave correctly.', validationCriteria: 'Two notifications are unread; markRead clears one; markAllRead returns count and clears all.' },
    { id: 'req-3', title: 'Validation and duplicate subscriptions', description: 'Validate user, message, channel; reject duplicates.', validationCriteria: 'Unknown user, blank message, invalid channel throw; duplicate channel throws; valid notify works.' },
  ],
};

// ============================================================================
// HARD 3 — Integration analytics (frontend/backend/database)
// ============================================================================
const integDbBroken = `const orders = [];
let nextId = 1;

function insertOrder(order) {
  const item = { ...order, id: nextId++, createdAt: order.createdAt || new Date().toISOString() };
  orders.push(item);
  return item;
}

function findOrders(filter = {}) {
  return orders.filter((o) => {
    if (filter.status && o.status !== filter.status) return false;
    if (filter.customerId && o.customerId === filter.customerId) return false;
    return true;
  });
}

function findOrderById(id) {
  return orders.find((o) => o.id === Number(id)) || null;
}

function updateOrderStatus(id, status) {
  const order = findOrderById(id);
  if (!order) return null;
  return { ...order, status };
}

function reset() {
  orders.length = 0;
  nextId = 1;
}

module.exports = { orders, insertOrder, findOrders, findOrderById, updateOrderStatus, reset };
`;

const integRoutesBroken = `const db = require('./db');

function createOrder(payload) {
  if (!payload || !payload.customerId) throw new Error('Customer is required');
  if (!payload.items || !Array.isArray(payload.items) || payload.items.length === 0) throw new Error('Items are required');
  const items = payload.items.map((item) => ({ sku: String(item.sku || ''), quantity: Number(item.quantity), price: Number(item.price) }));
  const total = items.reduce((sum, item) => sum + item.quantity * item.price, 0);
  const order = db.insertOrder({ customerId: String(payload.customerId), items, total, status: 'pending' });
  return { ok: true, data: order };
}

function listOrders(query = {}) {
  return { ok: true, data: db.findOrders({ status: query.status, customerId: query.customerId }) };
}

function updateStatus(id, status) {
  const allowed = ['pending', 'paid', 'shipped', 'cancelled'];
  if (!allowed.includes(status)) throw new Error('Invalid status');
  const updated = db.updateOrderStatus(id, status);
  if (!updated) return { ok: false, error: 'Order not found' };
  return { ok: true, data: updated };
}

module.exports = { createOrder, listOrders, updateStatus };
`;

const integIndexBroken = `const db = require('./db');
const routes = require('./routes');

module.exports = { db, routes };
`;

const integVisible = `const assert = require('assert');
const db = require('../src/db');
const routes = require('../src/routes');

db.reset();
assert.throws(() => routes.createOrder({ customerId: 'c1', items: [] }), /items/i);
assert.throws(() => routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 0, price: 5 }] }), /quantity/i);
const created = routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 2, price: 10 }] });
assert.equal(created.ok, true);
assert.equal(created.data.total, 20);
const updated = routes.updateStatus(created.data.id, 'paid');
assert.equal(updated.data.status, 'paid');
assert.equal(db.findOrderById(created.data.id).status, 'paid');
assert.equal(db.findOrders({ status: 'paid' }).length, 1);
console.log('visible integration tests passed');
`;

const integRegression = `const assert = require('assert');
const db = require('../src/db');
const routes = require('../src/routes');
db.reset();
const a = routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, price: 10 }] });
assert.equal(a.ok, true);
assert.equal(a.data.total, 10);
const b = routes.createOrder({ customerId: 'c2', items: [{ sku: 'B', quantity: 2, price: 5 }] });
assert.equal(routes.listOrders().data.length, 2);
assert.equal(routes.updateStatus(a.data.id, 'shipped').data.status, 'shipped');
console.log('regression tests passed');
`;

const integRepairChecks = `
check('defect-1', () => {
  const db = require('../src/db');
  db.reset();
  const o1 = db.insertOrder({ customerId: 'c1', items: [], total: 10, status: 'pending' });
  const o2 = db.insertOrder({ customerId: 'c1', items: [], total: 20, status: 'paid' });
  const o3 = db.insertOrder({ customerId: 'c2', items: [], total: 30, status: 'pending' });
  assert.deepEqual(db.findOrders({ status: 'pending' }).map((o) => o.id), [o1.id, o3.id]);
  assert.deepEqual(db.findOrders({ customerId: 'c1' }).map((o) => o.id), [o1.id, o2.id]);
  assert.equal(db.findOrderById(999), null);
});
check('defect-2', () => {
  const db = require('../src/db');
  const routes = require('../src/routes');
  db.reset();
  assert.throws(() => routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 0, price: 5 }] }), /quantity/i);
  assert.throws(() => routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 1.5, price: 5 }] }), /quantity/i);
  assert.throws(() => routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, price: -1 }] }), /price/i);
  assert.throws(() => routes.createOrder({ customerId: 'c1', items: [{ sku: '', quantity: 1, price: 5 }] }), /sku/i);
});
check('defect-3', () => {
  const db = require('../src/db');
  const routes = require('../src/routes');
  db.reset();
  const created = routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 2, price: 10 }] });
  const updated = db.updateOrderStatus(created.data.id, 'paid');
  assert.equal(updated.status, 'paid');
  assert.equal(db.findOrderById(created.data.id).status, 'paid');
  assert.equal(routes.updateStatus(created.data.id, 'invalid').ok, undefined);
});
`;
const integRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const integFeatureChecks = `
check('req-1', () => {
  const analytics = require('../src/analytics');
  const summary = analytics.salesSummary([
    { id: 1, customerId: 'c1', status: 'paid', total: 100, items: [{ sku: 'A', quantity: 2, price: 30 }, { sku: 'B', quantity: 1, price: 40 }] },
    { id: 2, customerId: 'c2', status: 'pending', total: 50, items: [{ sku: 'A', quantity: 1, price: 30 }] },
    { id: 3, customerId: 'c1', status: 'cancelled', total: 80, items: [{ sku: 'C', quantity: 1, price: 80 }] },
  ]);
  assert.equal(summary.orderCount, 3);
  assert.equal(summary.totalRevenue, 150);
  assert.equal(summary.averageOrderValue, 50);
  assert.equal(summary.byStatus.paid, 100);
  assert.equal(summary.topProduct, 'A');
});
check('req-2', () => {
  const analytics = require('../src/analytics');
  assert.throws(() => analytics.salesSummary('bad'), /array/i);
  const empty = analytics.salesSummary([]);
  assert.equal(empty.orderCount, 0);
  assert.equal(empty.totalRevenue, 0);
  assert.equal(empty.averageOrderValue, 0);
  assert.equal(empty.topProduct, null);
  assert.deepEqual(empty.byStatus, {});
});
check('req-3', () => {
  const db = require('../src/db');
  const routes = require('../src/routes');
  const analytics = require('../src/analytics');
  db.reset();
  routes.createOrder({ customerId: 'c1', items: [{ sku: 'A', quantity: 1, price: 25 }] });
  routes.createOrder({ customerId: 'c2', items: [{ sku: 'B', quantity: 2, price: 15 }] });
  assert.equal(typeof routes.getAnalytics, 'function');
  const res = routes.getAnalytics();
  assert.equal(res.ok, true);
  assert.equal(res.data.orderCount, 2);
  assert.equal(res.data.totalRevenue, 55);
  const monthly = analytics.monthlyRevenue([
    { total: 100, status: 'paid', createdAt: '2026-01-05T10:00:00.000Z' },
    { total: 40, status: 'pending', createdAt: '2026-01-20T10:00:00.000Z' },
    { total: 80, status: 'paid', createdAt: '2026-02-01T10:00:00.000Z' },
  ], 2026, 1);
  assert.deepEqual(monthly, { year: 2026, month: 1, revenue: 140, orderCount: 2 });
  assert.throws(() => analytics.monthlyRevenue([], 2026, 13), /month/i);
});
`;
const integFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleIntegration: SampleDef = {
  key: 'integration-analytics',
  title: 'Fix Frontend, Backend, and Database Integration Issues and Add an Analytics Module',
  description: 'A multi-layer order pipeline (db, routes, index) with broken persistence and validation, plus an analytics module.',
  problemDescription: 'The starter project has a data layer, HTTP-style route handlers, and an entry module. Order filtering, status persistence, and item validation are broken. Add an analytics module and an analytics route.',
  category: 'Full-stack',
  difficulty: 'Hard',
  technologyStack: ['MERN', 'Node.js', 'Express', 'MongoDB', 'React'],
  entry: 'src/index.js',
  sourceFiles: [
    { path: 'src/db.js', content: integDbBroken },
    { path: 'src/routes.js', content: integRoutesBroken },
    { path: 'src/index.js', content: integIndexBroken },
  ],
  visibleTest: integVisible,
  regressionTest: integRegression,
  repairChecks: integRepairChecks,
  repairIds: integRepairIds,
  featureChecks: integFeatureChecks,
  featureIds: integFeatureIds,
  existing: ['Create orders with items and totals', 'List orders with optional filters', 'Look up orders by id', 'Update order status'],
  defects: [
    { defectId: 'defect-1', title: 'Order filters drop matching records', description: 'findOrders returns the wrong records when status and customerId filters are combined or used alone.', category: 'database_query', affectedFiles: ['src/db.js'], expectedBehavior: 'Return every order that matches all supplied filters and an empty list when none match.', hint: 'Re-check the filter predicate conditions in findOrders.' },
    { defectId: 'defect-2', title: 'createOrder does not validate item fields', description: 'Items with zero or fractional quantity, negative price, or missing sku are accepted.', category: 'validation', affectedFiles: ['src/routes.js'], expectedBehavior: 'Require sku, positive integer quantity, and non-negative price. Throw Errors mentioning sku, quantity, or price. Reject non-array items with a message containing "items".', hint: 'Validate each item inside createOrder.' },
    { defectId: 'defect-3', title: 'updateOrderStatus does not persist the status', description: 'updateOrderStatus returns a modified copy but the stored order keeps its old status.', category: 'integration', affectedFiles: ['src/routes.js'], expectedBehavior: 'Persist the new status on the stored order and return it. Route updateStatus returns ok:false for an unknown order.', hint: 'Check the update path between routes and db.' },
  ],
  clues: ['Run tests/run.js; filtering, validation, and status persistence fail.'],
  featureDescription: 'Create src/analytics.js with salesSummary(orders) and monthlyRevenue(orders, year, month), and add routes.getAnalytics().',
  functionalRequirements: [
    'salesSummary(orders) accepts an array (otherwise throws an Error containing "array") and returns { orderCount, totalRevenue, averageOrderValue, byStatus, topProduct }.',
    'Cancelled orders are excluded from totalRevenue and averageOrderValue; byStatus includes every status present with its revenue (including cancelled). averageOrderValue is revenue divided by non-cancelled order count (0 when none).',
    'topProduct is the sku with the highest total quantity across non-cancelled orders, or null when there are none; ties go to the first sku seen.',
    'monthlyRevenue(orders, year, month) returns { year, month, revenue, orderCount } for orders created in that UTC month; month must be an integer 1-12 and year an integer (throws containing month or year).',
    'routes.getAnalytics() returns { ok: true, data: salesSummary(db.findOrders()) }.',
  ],
  acceptanceCriteria: ['Sales summary computes counts, revenue, average, status map, and top product', 'Empty and invalid input handled', 'Analytics route integrates with the database layer', 'Existing order flow still works'],
  requirements: [
    { id: 'req-1', title: 'Sales summary', description: 'Compute totals, average, byStatus, and topProduct with cancelled orders excluded from revenue.', validationCriteria: 'Sample orders produce the expected summary values.' },
    { id: 'req-2', title: 'Summary validation and empty input', description: 'Reject non-arrays; return zeroed summary for empty input.', validationCriteria: 'Non-array throws; empty returns zeros and null topProduct.' },
    { id: 'req-3', title: 'Analytics route and monthly revenue', description: 'Integrate analytics with routes/db and compute monthly revenue.', validationCriteria: 'Route returns summary for created orders; monthlyRevenue matches and validates month.' },
  ],
};

// ============================================================================
// HARD 4 — Job portal application tracking
// ============================================================================
const jobsBroken = `const jobs = [
  { id: 1, title: 'Frontend Developer', company: 'Acme', location: 'Remote' },
  { id: 2, title: 'Backend Developer', company: 'Globex', location: 'Delhi' },
  { id: 3, title: 'Full Stack Developer', company: 'Initech', location: 'Remote' },
];
const applications = [];
let nextApplicationId = 1;

function listJobs() {
  return jobs.slice();
}

function findJob(jobId) {
  return jobs.find((j) => j.id === Number(jobId)) || null;
}

function searchJobs(keyword) {
  const q = String(keyword || '').trim();
  if (!q) return [];
  return jobs.filter((j) => j.title.includes(q) || j.company.includes(q));
}

function applyToJob(jobId, candidateName) {
  const job = findJob(jobId);
  if (!job) throw new Error('Job not found');
  const application = {
    id: nextApplicationId++,
    jobId: job.id,
    candidateName: String(candidateName || ''),
    status: 'Applied',
    appliedAt: new Date().toISOString(),
    history: [{ status: 'Applied', note: 'Application submitted', at: new Date().toISOString() }],
  };
  applications.push(application);
  return application;
}

function listApplications() {
  return applications;
}

module.exports = { jobs, applications, listJobs, findJob, searchJobs, applyToJob, listApplications };
`;

const jobsVisible = `const assert = require('assert');
const m = require('../src/jobs');

m.applications.length = 0;
assert.equal(m.listJobs().length, 3);
assert.throws(() => m.applyToJob(99, 'Ada'), /job/i);
assert.throws(() => m.applyToJob(1, '   '), /name/i);
const app = m.applyToJob(1, '  Ada  ');
assert.equal(app.candidateName, 'Ada');
assert.throws(() => m.applyToJob(1, 'Ada'), /already/i);
assert.equal(m.searchJobs('developer').length, 3);
assert.equal(m.searchJobs('DEVELOPER').length, 3);
const copy = m.listApplications();
copy[0].status = 'Hired';
assert.equal(m.applications[0].status, 'Applied');
console.log('visible job tests passed');
`;

const jobsRegression = `const assert = require('assert');
const m = require('../src/jobs');
m.applications.length = 0;
assert.equal(m.findJob(2).company, 'Globex');
assert.equal(m.findJob(99), null);
const app = m.applyToJob(2, 'Bob');
assert.equal(app.status, 'Applied');
assert.equal(app.history.length, 1);
assert.equal(m.listApplications().length, 1);
console.log('regression tests passed');
`;

const jobsRepairChecks = `
check('defect-1', () => {
  m.applications.length = 0;
  assert.throws(() => m.applyToJob(1, '   '), /name/i);
  assert.throws(() => m.applyToJob(1, null), /name/i);
  const app = m.applyToJob(1, '  Ada  ');
  assert.equal(app.candidateName, 'Ada');
  assert.throws(() => m.applyToJob(1, 'Ada'), /already/i);
  const bob = m.applyToJob(2, 'Ada');
  assert.equal(bob.jobId, 2);
});
check('defect-2', () => {
  assert.equal(m.searchJobs('developer').length, 3);
  assert.equal(m.searchJobs('DEVELOPER').length, 3);
  assert.equal(m.searchJobs('  acme ').length, 1);
  assert.deepEqual(m.searchJobs(''), []);
  assert.deepEqual(m.searchJobs('zzz'), []);
});
check('defect-3', () => {
  m.applications.length = 0;
  m.applyToJob(1, 'Ada');
  const copy = m.listApplications();
  assert.notEqual(copy, m.applications);
  copy[0].status = 'Hacked';
  copy.push({ id: 99 });
  assert.equal(m.applications.length, 1);
  assert.equal(m.applications[0].status, 'Applied');
});
`;
const jobsRepairIds = ['defect-1', 'defect-2', 'defect-3'];

const jobsFeatureChecks = `
check('req-1', () => {
  assert.equal(typeof m.updateApplicationStatus, 'function');
  m.applications.length = 0;
  const app = m.applyToJob(1, 'Ada');
  const updated = m.updateApplicationStatus(app.id, 'Interview', 'Technical round');
  assert.equal(updated.status, 'Interview');
  assert.equal(updated.history.length, 2);
  assert.equal(updated.history[1].status, 'Interview');
  assert.equal(updated.history[1].note, 'Technical round');
  const second = m.updateApplicationStatus(app.id, 'Offer');
  assert.equal(second.history.length, 3);
  assert.equal(second.history[2].note, '');
});
check('req-2', () => {
  m.applications.length = 0;
  const a = m.applyToJob(1, 'Ada');
  const b = m.applyToJob(2, 'Bob');
  m.updateApplicationStatus(b.id, 'Rejected');
  assert.equal(typeof m.listApplicationsByStatus, 'function');
  assert.deepEqual(m.listApplicationsByStatus('Applied').map((x) => x.id), [a.id]);
  assert.deepEqual(m.listApplicationsByStatus('REJECTED').map((x) => x.id), [b.id]);
  assert.throws(() => m.updateApplicationStatus(a.id, 'Hired'), /status/i);
  assert.throws(() => m.updateApplicationStatus(9999, 'Interview'), /application/i);
});
check('req-3', () => {
  m.applications.length = 0;
  const app = m.applyToJob(2, 'Sam');
  const updated = m.updateApplicationStatus(app.id, 'Screening', '  Call scheduled  ');
  assert.equal(updated.history[1].note, 'Call scheduled');
  assert.throws(() => m.listApplicationsByStatus('Bad'), /status/i);
  assert.throws(() => m.applyToJob(1, ' '), /name/i);
  assert.equal(m.searchJobs('developer').length, 3);
  const copy = m.listApplications();
  copy[0].status = 'Changed';
  assert.equal(m.applications[0].status, 'Screening');
});
`;
const jobsFeatureIds = ['req-1', 'req-2', 'req-3'];

const sampleJobs: SampleDef = {
  key: 'job-tracking',
  title: 'Repair a Job Portal and Implement Application Tracking',
  description: 'A job portal with broken application validation, search, and listing, plus status tracking with history.',
  problemDescription: 'The starter project lists jobs, searches jobs, applies to jobs, and lists applications. Application validation, search matching, and list safety are broken. Add application status tracking.',
  category: 'Web Development',
  difficulty: 'Hard',
  technologyStack: ['MERN', 'React', 'Node.js', 'Express', 'MongoDB'],
  entry: 'src/jobs.js',
  sourceFiles: [{ path: 'src/jobs.js', content: jobsBroken }],
  visibleTest: jobsVisible,
  regressionTest: jobsRegression,
  repairChecks: jobsRepairChecks,
  repairIds: jobsRepairIds,
  featureChecks: jobsFeatureChecks,
  featureIds: jobsFeatureIds,
  existing: ['List jobs', 'Find a job by id', 'Search jobs by title or company', 'Apply to a job', 'List applications'],
  defects: [
    { defectId: 'defect-1', title: 'applyToJob lacks name validation and duplicate protection', description: 'Blank candidate names are accepted, names are not trimmed, and the same candidate can apply to the same job repeatedly.', category: 'validation', affectedFiles: ['src/jobs.js'], expectedBehavior: 'Trim candidateName, throw Error containing "name" when empty, and throw Error containing "already" for a duplicate application to the same job by the same candidate (case-sensitive match on trimmed name).', hint: 'Check candidateName before creating the application and inspect existing applications.' },
    { defectId: 'defect-2', title: 'searchJobs is case-sensitive and does not trim the query properly', description: 'Searching with different case finds no results because includes() is case-sensitive.', category: 'logic', affectedFiles: ['src/jobs.js'], expectedBehavior: 'Match title or company case-insensitively after trimming the keyword; blank keyword returns [].', hint: 'Lowercase both sides before comparing.' },
    { defectId: 'defect-3', title: 'listApplications exposes the internal array', description: 'Callers can mutate stored applications through the returned array.', category: 'logic', affectedFiles: ['src/jobs.js'], expectedBehavior: 'Return a shallow copy of the applications array.', hint: 'Array.prototype.slice().' },
  ],
  clues: ['tests/run.js shows the application, search, and list failures.'],
  featureDescription: 'Implement application status tracking: updateApplicationStatus(applicationId, status, note) and listApplicationsByStatus(status).',
  functionalRequirements: [
    'Allowed statuses: Applied, Screening, Interview, Offer, Rejected.',
    'updateApplicationStatus finds the application and throws an Error containing "application" when missing, and one containing "status" for an invalid status.',
    'A status update sets the status and appends { status, note, at } to history; note defaults to an empty string and is trimmed.',
    'listApplicationsByStatus(status) validates the status (error containing "status"), accepts case-insensitive values, and returns matching applications in creation order.',
    'Existing job listing, search, and application behaviour must remain intact.',
  ],
  acceptanceCriteria: ['Status updates append history and persist', 'Filtering by status validates input', 'Existing application flow and repairs still work'],
  requirements: [
    { id: 'req-1', title: 'Update status with history', description: 'Status and history update; default note is empty; note is trimmed.', validationCriteria: 'History length grows by one per update; status and note match.' },
    { id: 'req-2', title: 'Filter and validate status', description: 'Filter applications by status and reject invalid status/application.', validationCriteria: 'Applied and REJECTED filters work; invalid status/application throw.' },
    { id: 'req-3', title: 'Validation and preserved repairs', description: 'Trimmed status note, status validation, duplicate application validation, search, and list copy still work.', validationCriteria: 'Note is trimmed; bad filter and name throw; case-insensitive search works; list is safe.' },
  ],
};

export const SAMPLE_SAMPLES: SampleDef[] = [
  sampleForm,
  sampleApi,
  sampleCalc,
  sampleAuth,
  sampleStore,
  sampleExpenses,
  sampleTasks,
  sampleLibrary,
  sampleEmployees,
  sampleNotifications,
  sampleIntegration,
  sampleJobs,
];

export function sampleTemplate(s: SampleDef) {
  return makeTemplatePayload(s);
}

export function sampleAssessment(s: SampleDef, template: any) {
  return makeAssessmentPayload(s, template);
}
