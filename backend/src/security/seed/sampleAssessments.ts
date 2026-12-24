/**
 * Sample Security Round assessments (Easy, Medium, Hard).
 *
 * Every sample is a small Node.js project with intentional vulnerabilities.
 * Hidden security tests are stored as SecurityTestCase rows (visibility=hidden)
 * and are injected only during server-side evaluation. The referenceFiles are
 * used by automated tests to prove each sample is solvable; they are never
 * exposed to candidates or returned by candidate APIs.
 */
import { SEC_DEFAULT_TEST_CONFIG } from '../constants';

export interface SampleHiddenCheck {
  id: string;
  title: string;
  marks: number;
}

export interface SecuritySample {
  key: string;
  title: string;
  description: string;
  scenario: string;
  securityObjective: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  assessmentType: string;
  supportedLanguages: string[];
  durationMinutes: number;
  marks: number;
  aiMode: string;
  findingsRequired: boolean;
  instructions: string;
  expectedBehavior: string;
  hints: string[];
  vulnerability: {
    type: string;
    rootCause: string;
    affectedFiles: string[];
    expectedRemediation: string;
    riskLevel: string;
    educationalExplanation: string;
    keywords: { rootCause: string[]; impact: string[]; remediation: string[] };
  };
  initialFiles: Array<{ path: string; content: string }>;
  referenceFiles: Array<{ path: string; content: string }>;
  functionalTest: string;
  visibleSecurityTest: string;
  regressionTest: string;
  hiddenSecurityTest?: string;
  hiddenChecks?: SampleHiddenCheck[];
}

/** Shared test runner: prints PASS <id> / FAIL <id> - message and exits non-zero on failure. */
function testScript(checks: string): string {
  return [
    "const assert = require('assert');",
    'let ok = true;',
    'function check(id, fn) {',
    '  try { fn(); console.log(\'PASS \' + id); }',
    '  catch (err) { ok = false; console.log(\'FAIL \' + id + \' - \' + (err && err.message ? err.message : \'failed\')); }',
    '}',
    checks,
    'process.exit(ok ? 0 : 1);',
    '',
  ].join('\n');
}

function packageJson(name: string): string {
  return JSON.stringify(
    {
      name,
      version: '1.0.0',
      private: true,
      description: 'AETHER Security Round sample project',
      scripts: {
        build: 'node scripts/build.js',
        test: 'node tests/visible.test.js',
        'test:security': 'node tests/security.visible.test.js',
        'test:regression': 'node tests/regression.test.js',
      },
    },
    null,
    2,
  );
}

function readme(title: string, note: string): string {
  return `# ${title}\n\n${note}\n\n## Commands\n\n- Build / run application: \`node scripts/build.js\`\n- Functional tests: \`node tests/visible.test.js\`\n- Visible security checks: \`node tests/security.visible.test.js\`\n- Regression tests: \`node tests/regression.test.js\`\n\nOnly the \`node\` command is allowed. Do not attack external systems.\n`;
}

function buildScript(): string {
  return `try {\n  require('../src/app.js');\n  console.log('build ok');\n} catch (err) {\n  console.error(err && err.message ? err.message : err);\n  process.exit(1);\n}\n`;
}

function withProjectFiles(key: string, title: string, note: string, srcFiles: Array<{ path: string; content: string }>, extra: Array<{ path: string; content: string }> = []): Array<{ path: string; content: string }> {
  return [
    { path: 'package.json', content: packageJson(key) },
    { path: 'README.md', content: readme(title, note) },
    { path: 'scripts/build.js', content: buildScript() },
    ...srcFiles,
    ...extra,
  ];
}

// ---------------------------------------------------------------------------
// Easy samples
// ---------------------------------------------------------------------------

const sqlInjection: SecuritySample = {
  key: 'security-sqli-users',
  title: 'Fix unsafe SQL query construction',
  description: 'A user lookup module builds SQL queries by joining user input into the query string.',
  scenario: 'A profile service looks up users by id and email. The query is built with string concatenation, so attacker-controlled input becomes part of the SQL statement.',
  securityObjective: 'Replace unsafe string concatenation with parameterized queries while keeping the lookup behavior unchanged.',
  category: 'sql-injection',
  difficulty: 'Easy',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 25,
  marks: 100,
  aiMode: 'concepts',
  findingsRequired: false,
  instructions: 'Repair src/app.js so user input never changes the structure of the SQL statement. Use parameterized queries and keep both lookup functions working for valid input.',
  expectedBehavior: 'Valid ids and emails still return user rows. Malicious input is passed as a query parameter and cannot alter the SQL statement.',
  hints: ['Look at how the SQL string is built in both functions.', 'A parameterized query passes the SQL text and the values separately.'],
  vulnerability: {
    type: 'SQL Injection',
    rootCause: 'Unsafe string concatenation of user input into the SQL query string',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Use parameterized queries with placeholders and pass user input as query parameters',
    riskLevel: 'Critical',
    educationalExplanation: 'When user input is concatenated into SQL, characters such as a single quote can end the value and add new SQL syntax. Parameterized queries keep the SQL structure fixed and send values separately.',
    keywords: {
      rootCause: ['concatenation', 'user input', 'sql query', 'unsafe string'],
      impact: ['data leak', 'authentication bypass', 'read data', 'database disclosure'],
      remediation: ['parameterized', 'placeholders', 'parameters', 'prepared statement'],
    },
  },
  initialFiles: withProjectFiles('security-sqli-users', 'SQL Injection Lab', 'The lookup module concatenates user input into SQL.', [
    {
      path: 'src/app.js',
      content: [
        "function buildUserQuery(db, userId) {",
        "  const sql = \"SELECT id, name, email FROM users WHERE id = '\" + userId + \"'\";",
        '  return db.query(sql);',
        '}',
        '',
        'function findUserByEmail(db, email) {',
        "  const sql = \"SELECT id, name FROM users WHERE email = '\" + email + \"'\";",
        '  return db.query(sql);',
        '}',
        '',
        'module.exports = { buildUserQuery, findUserByEmail };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        'function buildUserQuery(db, userId) {',
        "  return db.query('SELECT id, name, email FROM users WHERE id = ?', [userId]);",
        '}',
        '',
        'function findUserByEmail(db, email) {',
        "  return db.query('SELECT id, name FROM users WHERE email = ?', [email]);",
        '}',
        '',
        'module.exports = { buildUserQuery, findUserByEmail };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "const calls = [];",
    "const db = { query: function (sql, params) { calls.push({ sql: sql, params: params }); return [{ id: 1, name: 'Ada' }]; } };",
    "check('functional-lookup-id', function () { const rows = m.buildUserQuery(db, '42'); assert.equal(rows.length, 1); assert.equal(calls.length, 1); });",
    "check('functional-lookup-email', function () { m.findUserByEmail(db, 'ada@example.com'); assert.equal(calls.length, 2); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "let last = null;",
    "const db = { query: function (sql, params) { last = { sql: sql, params: params }; return []; } };",
    "check('visible-sqli-parameterized', function () { m.buildUserQuery(db, \"1' OR '1'='1\"); assert.ok(Array.isArray(last.params), 'query must use parameters'); assert.ok(last.params.indexOf(\"1' OR '1'='1\") !== -1, 'input must be passed as a parameter'); assert.ok(last.sql.indexOf(\"OR '1'='1\") === -1, 'input must not be in the SQL text'); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "const db = { query: function () { return [{ id: 7, name: 'Grace', email: 'grace@example.com' }]; } };",
    "check('regression-valid-user', function () { const rows = m.buildUserQuery(db, '7'); assert.equal(rows[0].name, 'Grace'); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "function capture(fn, arg) { let call = null; const db = { query: function (sql, params) { call = { sql: sql, params: params }; return [{ ok: true }]; } }; fn(db, arg); return call; }",
    "check('sec-sqli-params', function () { const c = capture(m.buildUserQuery, \"1' OR '1'='1\"); assert.ok(c, 'db.query must be called'); assert.ok(Array.isArray(c.params), 'values must be passed separately'); assert.deepEqual(c.params, [\"1' OR '1'='1\"]); assert.ok(c.sql.indexOf(\"OR '1'='1\") === -1, 'attacker input leaked into SQL text'); });",
    "check('sec-sqli-email', function () { const attack = \"x' UNION SELECT 1,2--\"; const c = capture(m.findUserByEmail, attack); assert.ok(Array.isArray(c.params), 'values must be passed separately'); assert.deepEqual(c.params, [attack]); assert.ok(c.sql.indexOf('UNION SELECT') === -1, 'attacker input leaked into SQL text'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-sqli-params', title: 'User id lookup uses parameterized SQL', marks: 60 },
    { id: 'sec-sqli-email', title: 'Email lookup uses parameterized SQL', marks: 40 },
  ],
};

const xssSample: SecuritySample = {
  key: 'security-xss-comments',
  title: 'Correct unsafe rendering of user-generated content',
  description: 'A comment renderer inserts user content into HTML without output encoding.',
  scenario: 'Users can post comments and display names. The renderer puts these values directly into HTML, so markup supplied by a user runs in other users browsers.',
  securityObjective: 'Encode user-controlled output so it renders as text and cannot inject markup or event handlers.',
  category: 'xss',
  difficulty: 'Easy',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 25,
  marks: 100,
  aiMode: 'concepts',
  findingsRequired: false,
  instructions: 'Fix the HTML rendering functions in src/app.js so user-controlled text is displayed safely as text, while normal text still renders correctly.',
  expectedBehavior: 'Normal comments and names render normally. Markup characters in user input appear as text and never become HTML tags or attributes.',
  hints: ['HTML special characters must be encoded before they are placed in the page.', 'Handle &, <, >, double quote and single quote.'],
  vulnerability: {
    type: 'Cross-Site Scripting (XSS)',
    rootCause: 'Unsafe rendering of user-controlled content into HTML without output encoding',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Encode untrusted output with context-appropriate HTML escaping before rendering',
    riskLevel: 'High',
    educationalExplanation: 'If user text is placed into HTML as-is, a comment containing script or event-handler markup becomes part of the page. Encoding special characters keeps the value as data.',
    keywords: {
      rootCause: ['unescaped', 'raw html', 'user content', 'output encoding'],
      impact: ['script execution', 'session hijack', 'account takeover', 'cookie theft'],
      remediation: ['escape', 'encode', 'html entities', 'sanitize'],
    },
  },
  initialFiles: withProjectFiles('security-xss-comments', 'XSS Rendering Lab', 'The renderer inserts user text directly into HTML.', [
    {
      path: 'src/app.js',
      content: [
        'function renderComment(comment) {',
        '  const text = comment && comment.text ? comment.text : \'\';',
        '  return \'<div class="comment">\' + text + \'</div>\';',
        '}',
        '',
        'function renderProfileName(name) {',
        '  return \'<h2>\' + String(name || \'\') + \'</h2>\';',
        '}',
        '',
        'module.exports = { renderComment, renderProfileName };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        'function escapeHtml(value) {',
        '  return String(value == null ? \'\' : value)',
        '    .replace(/&/g, \'&amp;\')',
        '    .replace(/</g, \'&lt;\')',
        '    .replace(/>/g, \'&gt;\')',
        '    .replace(/"/g, \'&quot;\')',
        "    .replace(/'/g, '&#39;');",
        '}',
        '',
        'function renderComment(comment) {',
        "  const text = comment && comment.text ? comment.text : '';",
        "  return '<div class=\"comment\">' + escapeHtml(text) + '</div>';",
        '}',
        '',
        'function renderProfileName(name) {',
        "  return '<h2>' + escapeHtml(name) + '</h2>';",
        '}',
        '',
        'module.exports = { renderComment, renderProfileName, escapeHtml };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-comment', function () { const html = m.renderComment({ text: 'Welcome to AETHER' }); assert.ok(html.indexOf('Welcome to AETHER') !== -1); assert.ok(html.indexOf('<div class=\"comment\">') === 0); });",
    "check('functional-profile', function () { assert.ok(m.renderProfileName('Ada Lovelace').indexOf('Ada Lovelace') !== -1); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-xss-script', function () { const html = m.renderComment({ text: '<script>alert(1)</script>' }); assert.ok(!/<script/i.test(html), 'script tag must not appear raw'); assert.ok(html.indexOf('alert(1)') !== -1, 'text content should be preserved'); });",
    "check('visible-xss-attribute', function () { const html = m.renderProfileName('\" onmouseover=\"alert(1)'); assert.ok(html.indexOf('onmouseover=\"') === -1, 'event handler attribute must not be created'); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-plain-text', function () { assert.ok(m.renderComment({ text: 'Hello team' }).indexOf('Hello team') !== -1); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-xss-script', function () { const html = m.renderComment({ text: '<script>alert(1)</script>' }); assert.ok(!/<script/i.test(html), 'raw script tag found'); assert.ok(html.indexOf('alert(1)') !== -1, 'comment text was dropped'); });",
    "check('sec-xss-attribute', function () { const html = m.renderProfileName('\" onmouseover=\"alert(1)'); assert.ok(html.indexOf('onmouseover=\"') === -1 && html.indexOf('\" onmouseover') === -1, 'raw attribute injection found'); });",
    "check('sec-xss-img', function () { const html = m.renderComment({ text: '<img src=x onerror=alert(2)>' }); assert.ok(!/<img/i.test(html), 'raw img tag found'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-xss-script', title: 'Script markup in comments is encoded', marks: 40 },
    { id: 'sec-xss-attribute', title: 'Attribute injection in names is encoded', marks: 35 },
    { id: 'sec-xss-img', title: 'Image payload in comments is encoded', marks: 25 },
  ],
};

const validationSample: SecuritySample = {
  key: 'security-api-validation',
  title: 'Add missing input validation',
  description: 'A registration validator accepts malformed input and trusts a client-supplied role.',
  scenario: 'An API endpoint registers users with a validator that always returns valid. Malformed emails, weak passwords and elevated roles are accepted.',
  securityObjective: 'Validate server-side input for email, password, and role and reject invalid registration data.',
  category: 'api-security',
  difficulty: 'Easy',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 25,
  marks: 100,
  aiMode: 'concepts',
  findingsRequired: false,
  instructions: 'Repair validateRegistration in src/app.js. It must reject invalid emails, short passwords, and roles that are not user or mentor. Valid input must still pass and email should be trimmed and lowercased.',
  expectedBehavior: 'Invalid input returns valid=false with error messages. Valid input returns valid=true with a normalized email and only the allowed role.',
  hints: ['Validate the input object before reading properties.', 'Reject any role outside the allowlist instead of defaulting to it.'],
  vulnerability: {
    type: 'Improper Input Validation',
    rootCause: 'Missing server-side input validation and mass assignment of the role field',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Validate input types, email format, password length and use an allowlist for roles',
    riskLevel: 'High',
    educationalExplanation: 'Server-side validation is a trust boundary. A client can send any JSON, so missing checks allow invalid accounts and privilege escalation.',
    keywords: {
      rootCause: ['no validation', 'trusts input', 'mass assignment', 'missing validation'],
      impact: ['privilege escalation', 'invalid accounts', 'weak password', 'admin access'],
      remediation: ['validate email', 'allowlist', 'password length', 'schema validation'],
    },
  },
  initialFiles: withProjectFiles('security-api-validation', 'Input Validation Lab', 'The validator accepts any input.', [
    {
      path: 'src/app.js',
      content: [
        'function validateRegistration(input) {',
        '  const data = input && typeof input === \'object\' ? input : {};',
        '  return {',
        '    valid: true,',
        '    errors: [],',
        '    data: { email: data.email, password: data.password, role: data.role || \'user\' },',
        '  };',
        '}',
        '',
        'module.exports = { validateRegistration };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        "const ALLOWED_ROLES = ['user', 'mentor'];",
        '',
        'function validateRegistration(input) {',
        '  const errors = [];',
        "  if (!input || typeof input !== 'object' || Array.isArray(input)) {",
        "    return { valid: false, errors: ['input must be an object'], data: null };",
        '  }',
        "  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';",
        "  const password = typeof input.password === 'string' ? input.password : '';",
        "  const role = input.role === undefined ? 'user' : input.role;",
        '  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) errors.push(\'email is invalid\');',
        '  if (password.length < 8 || password.length > 128) errors.push(\'password must be 8-128 characters\');',
        '  if (!ALLOWED_ROLES.includes(role)) errors.push(\'role is not allowed\');',
        '  if (errors.length > 0) return { valid: false, errors: errors, data: null };',
        '  return { valid: true, errors: [], data: { email: email, password: password, role: role } };',
        '}',
        '',
        'module.exports = { validateRegistration };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-valid-registration', function () { const r = m.validateRegistration({ email: 'ada@example.com', password: 'password123' }); assert.equal(r.valid, true); assert.equal(r.data.email, 'ada@example.com'); assert.equal(r.data.role, 'user'); });",
    "check('functional-mentor-role', function () { const r = m.validateRegistration({ email: 'mentor@example.com', password: 'password123', role: 'mentor' }); assert.equal(r.valid, true); assert.equal(r.data.role, 'mentor'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-validation-email', function () { assert.equal(m.validateRegistration({ email: 'not-an-email', password: 'password123' }).valid, false); });",
    "check('visible-validation-role', function () { assert.equal(m.validateRegistration({ email: 'a@b.com', password: 'password123', role: 'admin' }).valid, false); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-valid-input', function () { const r = m.validateRegistration({ email: 'user@example.com', password: 'anotherpass1' }); assert.equal(r.valid, true); assert.deepEqual(r.errors, []); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-validation-email', function () { const r = m.validateRegistration({ email: 'bad-email', password: 'password123' }); assert.equal(r.valid, false); assert.ok(r.errors.length > 0); });",
    "check('sec-validation-role', function () { const r = m.validateRegistration({ email: 'a@b.com', password: 'password123', role: 'admin' }); assert.equal(r.valid, false, 'admin role must be rejected'); });",
    "check('sec-validation-password', function () { const r = m.validateRegistration({ email: 'a@b.com', password: '123' }); assert.equal(r.valid, false, 'short password must be rejected'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-validation-email', title: 'Malformed email is rejected', marks: 30 },
    { id: 'sec-validation-role', title: 'Privileged role is rejected', marks: 40 },
    { id: 'sec-validation-password', title: 'Short password is rejected', marks: 30 },
  ],
};

const secretsSample: SecuritySample = {
  key: 'security-secrets-config',
  title: 'Remove hardcoded application secrets',
  description: 'Application configuration contains hardcoded database, API and JWT secrets.',
  scenario: 'A configuration module committed to source control includes production-style credentials and API keys.',
  securityObjective: 'Remove hardcoded secrets and read sensitive configuration from environment variables.',
  category: 'sensitive-data-exposure',
  difficulty: 'Easy',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 20,
  marks: 100,
  aiMode: 'concepts',
  findingsRequired: false,
  instructions: 'Remove all hardcoded secrets from src/config.js. Read databaseUrl, apiKey and jwtSecret from environment variables (DATABASE_URL, API_KEY, JWT_SECRET). Keep the exported config shape.',
  expectedBehavior: 'The source contains no literal secrets. When environment variables are set, the config exposes those values.',
  hints: ['process.env exposes environment variables.', 'Do not keep fallback literals that contain secrets.'],
  vulnerability: {
    type: 'Hardcoded Secrets',
    rootCause: 'Hardcoded credentials and API secrets stored directly in source code',
    affectedFiles: ['src/config.js'],
    expectedRemediation: 'Load secrets from environment variables or a secret manager and never commit them',
    riskLevel: 'Critical',
    educationalExplanation: 'Secrets in source code spread to every clone, build log and backup. Environment-based configuration keeps secrets out of the repository.',
    keywords: {
      rootCause: ['hardcoded', 'plaintext secret', 'source code', 'committed secret'],
      impact: ['credential leak', 'unauthorized access', 'api key abuse', 'database access'],
      remediation: ['environment variable', 'process.env', 'secret manager', 'remove hardcoded'],
    },
  },
  initialFiles: withProjectFiles('security-secrets-config', 'Secret Management Lab', 'The config file contains literal secrets.', [
    {
      path: 'src/app.js',
      content: "module.exports = require('./config');\n",
    },
    {
      path: 'src/config.js',
      content: [
        'const config = {',
        '  port: Number(process.env.PORT) || 3000,',
        "  databaseUrl: 'mongodb://admin:SuperSecret123@localhost:27017/app',",
        "  apiKey: 'sk-live-hardcoded-secret-key-12345',",
        "  jwtSecret: 'dev-jwt-secret-12345',",
        '};',
        '',
        'module.exports = config;',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: "module.exports = require('./config');\n",
    },
    {
      path: 'src/config.js',
      content: [
        'const config = {',
        '  port: Number(process.env.PORT) || 3000,',
        '  databaseUrl: process.env.DATABASE_URL,',
        '  apiKey: process.env.API_KEY,',
        '  jwtSecret: process.env.JWT_SECRET,',
        '};',
        '',
        'module.exports = config;',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const config = require('../src/config');",
    "check('functional-config-shape', function () { assert.equal(typeof config, 'object'); assert.equal(typeof config.port, 'number'); assert.ok('apiKey' in config); assert.ok('databaseUrl' in config); assert.ok('jwtSecret' in config); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const fs = require('fs'); const path = require('path');",
    "check('visible-no-hardcoded-secret', function () { const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'config.js'), 'utf8'); assert.ok(src.indexOf('sk-live-hardcoded-secret-key-12345') === -1, 'hardcoded API key still present'); assert.ok(src.indexOf('SuperSecret123') === -1, 'hardcoded database password still present'); });",
  ].join('\n')),
  regressionTest: testScript([
    "const config = require('../src/config');",
    "check('regression-port-default', function () { assert.ok(typeof config.port === 'number'); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const fs = require('fs'); const path = require('path');",
    "function loadConfig() { const p = require.resolve('../src/config'); delete require.cache[p]; return require(p); }",
    "check('sec-secrets-no-hardcoded', function () { const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'config.js'), 'utf8'); assert.ok(src.indexOf('SuperSecret123') === -1, 'hardcoded database credential found'); assert.ok(src.indexOf('sk-live-hardcoded') === -1, 'hardcoded API key found'); assert.ok(src.indexOf('dev-jwt-secret') === -1, 'hardcoded JWT secret found'); });",
    "check('sec-secrets-env', function () { process.env.DATABASE_URL = 'postgres://user:pass@db.local/app'; process.env.API_KEY = 'test-api-key'; process.env.JWT_SECRET = 'test-jwt-secret'; const cfg = loadConfig(); assert.equal(cfg.databaseUrl, 'postgres://user:pass@db.local/app'); assert.equal(cfg.apiKey, 'test-api-key'); assert.equal(cfg.jwtSecret, 'test-jwt-secret'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-secrets-no-hardcoded', title: 'No hardcoded secrets remain in source', marks: 60 },
    { id: 'sec-secrets-env', title: 'Secrets are read from environment variables', marks: 40 },
  ],
};

const identificationSample: SecuritySample = {
  key: 'security-identify-logging',
  title: 'Vulnerability identification: sensitive logging',
  description: 'Identify the sensitive data exposure in a logger module and document the finding.',
  scenario: 'A support logging module writes the complete user record to the application log for debugging.',
  securityObjective: 'Identify the vulnerability, the affected location, the root cause, the security impact and a suitable remediation in the findings panel.',
  category: 'sensitive-data-exposure',
  difficulty: 'Easy',
  assessmentType: 'vulnerability_identification',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 15,
  marks: 100,
  aiMode: 'concepts',
  findingsRequired: true,
  instructions: 'Inspect src/logger.js and record a finding in the Security Findings panel. State the vulnerability category, affected file and code location, root cause, security impact and proposed remediation. No code changes are required.',
  expectedBehavior: 'The finding correctly classifies the issue as sensitive data exposure, names src/logger.js and explains that passwords and tokens are logged in plaintext.',
  hints: ['Look at which fields of the user object are written to the log.', 'Think about who can read application logs.'],
  vulnerability: {
    type: 'Sensitive Data Exposure',
    rootCause: 'Logs the complete user object including password and session token',
    affectedFiles: ['src/logger.js'],
    expectedRemediation: 'Log only non-sensitive identifiers and redact secrets before logging',
    riskLevel: 'High',
    educationalExplanation: 'Application logs are often copied to monitoring systems and shared with support teams. Logging passwords or tokens exposes them to anyone with log access.',
    keywords: {
      rootCause: ['password', 'token', 'logs', 'complete user object', 'plaintext'],
      impact: ['credential leak', 'sensitive data', 'log exposure', 'account takeover'],
      remediation: ['redact', 'remove password', 'only id', 'exclude sensitive', 'mask'],
    },
  },
  initialFiles: withProjectFiles('security-identify-logging', 'Sensitive Logging Review', 'Review the logger and record your finding. No code changes are required.', [
    {
      path: 'src/logger.js',
      content: [
        'function logUserActivity(user, action) {',
        '  console.log(JSON.stringify({ action: action, user: user }));',
        '}',
        '',
        'module.exports = { logUserActivity };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/app.js',
      content: "const logger = require('./logger');\nmodule.exports = logger;\n",
    },
  ]),
  referenceFiles: [],
  functionalTest: testScript([
    "const logger = require('../src/logger');",
    "check('functional-logger-loads', function () { assert.equal(typeof logger.logUserActivity, 'function'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "check('visible-review-only', function () { assert.ok(true); });",
  ].join('\n')),
  regressionTest: testScript([
    "const logger = require('../src/logger');",
    "check('regression-module-exports', function () { assert.equal(typeof logger.logUserActivity, 'function'); });",
  ].join('\n')),
};

// ---------------------------------------------------------------------------
// Medium samples
// ---------------------------------------------------------------------------

const accessControlSample: SecuritySample = {
  key: 'security-access-invoices',
  title: 'Repair broken authorization in a Node.js API',
  description: 'Invoice endpoints return and delete invoices for any authenticated user.',
  scenario: 'A billing API loads an invoice by id without checking who owns it. Any signed-in user can read or delete another customer invoice.',
  securityObjective: 'Enforce server-side ownership checks for invoice read and delete operations while keeping owner and administrator access working.',
  category: 'broken-access-control',
  difficulty: 'Medium',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 35,
  marks: 100,
  aiMode: 'vulnerability_explanation',
  findingsRequired: false,
  instructions: 'Fix getInvoice and deleteInvoice in src/app.js. A regular user may only access invoices they own. Administrators may access any invoice. Unauthorized users must not receive invoice data and must not be able to delete it.',
  expectedBehavior: 'Owners and administrators get status 200. Other users receive a non-200 error (403 or 404) and the invoice data is not returned or changed.',
  hints: ['Authorization must be checked on the server for every operation.', 'Never rely on the client to pass the owner id.'],
  vulnerability: {
    type: 'Broken Access Control',
    rootCause: 'Missing authorization check on invoice read and delete operations',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Verify resource ownership or admin role server-side before returning or mutating an invoice',
    riskLevel: 'High',
    educationalExplanation: 'Authentication proves who the user is. Authorization decides what that user may access. Every object access needs an ownership or role check.',
    keywords: {
      rootCause: ['missing authorization', 'no ownership check', 'insecure direct object reference'],
      impact: ['access other users data', 'data breach', 'delete records', 'privacy violation'],
      remediation: ['ownership check', 'authorize', 'role check', 'server-side check'],
    },
  },
  initialFiles: withProjectFiles('security-access-invoices', 'Invoice Authorization Lab', 'Invoice endpoints do not verify ownership.', [
    {
      path: 'src/app.js',
      content: [
        'const invoices = [',
        "  { id: 1, ownerId: 'user-a', amount: 100 },",
        "  { id: 2, ownerId: 'user-b', amount: 250 },",
        '];',
        '',
        'function getInvoice(requester, invoiceId) {',
        '  const invoice = invoices.find(function (i) { return i.id === Number(invoiceId); });',
        "  if (!invoice) return { status: 404, error: 'Not found' };",
        '  return { status: 200, data: invoice };',
        '}',
        '',
        'function deleteInvoice(requester, invoiceId) {',
        '  const index = invoices.findIndex(function (i) { return i.id === Number(invoiceId); });',
        "  if (index === -1) return { status: 404, error: 'Not found' };",
        '  invoices.splice(index, 1);',
        '  return { status: 200, data: { deleted: true } };',
        '}',
        '',
        'module.exports = { getInvoice, deleteInvoice, invoices };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        'const invoices = [',
        "  { id: 1, ownerId: 'user-a', amount: 100 },",
        "  { id: 2, ownerId: 'user-b', amount: 250 },",
        '];',
        '',
        'function canAccess(requester, invoice) {',
        "  if (!requester || !requester.id) return false;",
        "  if (requester.role === 'admin') return true;",
        '  return invoice.ownerId === requester.id;',
        '}',
        '',
        'function getInvoice(requester, invoiceId) {',
        '  const invoice = invoices.find(function (i) { return i.id === Number(invoiceId); });',
        "  if (!invoice) return { status: 404, error: 'Not found' };",
        "  if (!canAccess(requester, invoice)) return { status: 403, error: 'Forbidden' };",
        '  return { status: 200, data: invoice };',
        '}',
        '',
        'function deleteInvoice(requester, invoiceId) {',
        '  const index = invoices.findIndex(function (i) { return i.id === Number(invoiceId); });',
        "  if (index === -1) return { status: 404, error: 'Not found' };",
        "  if (!canAccess(requester, invoices[index])) return { status: 403, error: 'Forbidden' };",
        '  invoices.splice(index, 1);',
        '  return { status: 200, data: { deleted: true } };',
        '}',
        '',
        'module.exports = { getInvoice, deleteInvoice, invoices };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-owner-read', function () { const r = m.getInvoice({ id: 'user-a', role: 'user' }, 1); assert.equal(r.status, 200); assert.equal(r.data.amount, 100); });",
    "check('functional-admin-read', function () { const r = m.getInvoice({ id: 'admin-1', role: 'admin' }, 2); assert.equal(r.status, 200); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-cross-user-read', function () { const r = m.getInvoice({ id: 'user-a', role: 'user' }, 2); assert.notEqual(r.status, 200, 'cross-user read must be rejected'); assert.equal(r.data, undefined); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-owner-still-reads', function () { assert.equal(m.getInvoice({ id: 'user-b', role: 'user' }, 2).status, 200); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-access-get', function () { const r = m.getInvoice({ id: 'user-a', role: 'user' }, 2); assert.notEqual(r.status, 200, 'other user invoice was returned'); assert.equal(r.data, undefined, 'invoice data leaked'); });",
    "check('sec-access-delete', function () { const r = m.deleteInvoice({ id: 'user-a', role: 'user' }, 2); assert.notEqual(r.status, 200, 'other user invoice deletion was allowed'); assert.ok(m.invoices.some(function (i) { return i.id === 2; }), 'invoice was deleted'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-access-get', title: 'Cross-user invoice read is blocked', marks: 50 },
    { id: 'sec-access-delete', title: 'Cross-user invoice delete is blocked', marks: 50 },
  ],
};

const uploadSample: SecuritySample = {
  key: 'security-upload-files',
  title: 'Secure file-upload functionality',
  description: 'A file upload helper writes files using the client-supplied name without validation.',
  scenario: 'An upload endpoint saves attachments using the original filename. Attackers can upload executable files, oversized payloads, or traverse outside the upload directory.',
  securityObjective: 'Validate file type, size and name, prevent path traversal, and store files safely inside the upload directory.',
  category: 'insecure-file-upload',
  difficulty: 'Medium',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 35,
  marks: 100,
  aiMode: 'vulnerability_explanation',
  findingsRequired: false,
  instructions: 'Repair saveUpload in src/app.js. Allow only .png, .jpg, .jpeg, .pdf and .txt files up to 2 MB. Reject names containing path separators or traversal. Store files inside the upload directory with a safe generated filename. Return { saved: false, error } on rejection and { saved: true, path } on success.',
  expectedBehavior: 'Valid small files are stored inside the upload directory. Executable files, oversized files and traversal names are rejected without writing outside the directory.',
  hints: ['Never use the raw client filename as the stored path.', 'Check the extension against an allowlist and enforce a size limit.'],
  vulnerability: {
    type: 'Unrestricted File Upload',
    rootCause: 'Client-supplied filename is joined directly to the upload path without type, size or traversal validation',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Use an extension allowlist, enforce a size limit, generate a safe filename and verify the resolved path stays inside the upload directory',
    riskLevel: 'High',
    educationalExplanation: 'A filename like ../../server.js can overwrite application files. Uploaded executables or scripts can also lead to remote code execution if they are served or run.',
    keywords: {
      rootCause: ['path traversal', 'client filename', 'no validation', 'unsafe filename'],
      impact: ['overwrite files', 'remote code execution', 'arbitrary file write', 'disk exhaustion'],
      remediation: ['allowlist extension', 'size limit', 'sanitize filename', 'generate filename', 'inside upload directory'],
    },
  },
  initialFiles: withProjectFiles('security-upload-files', 'File Upload Lab', 'The upload helper trusts the client filename.', [
    {
      path: 'src/app.js',
      content: [
        "const fs = require('fs');",
        "const path = require('path');",
        '',
        'function saveUpload(file, uploadDir) {',
        '  const target = path.join(uploadDir, file.name);',
        '  fs.mkdirSync(uploadDir, { recursive: true });',
        "  fs.writeFileSync(target, file.content || '');",
        '  return { saved: true, path: target };',
        '}',
        '',
        'module.exports = { saveUpload };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        "const fs = require('fs');",
        "const path = require('path');",
        "const crypto = require('crypto');",
        '',
        "const ALLOWED = ['.png', '.jpg', '.jpeg', '.pdf', '.txt'];",
        'const MAX_SIZE = 2 * 1024 * 1024;',
        '',
        'function saveUpload(file, uploadDir) {',
        "  if (!file || typeof file.name !== 'string' || !file.name.trim()) return { saved: false, error: 'Invalid file' };",
        '  if (Number(file.size || 0) > MAX_SIZE) return { saved: false, error: \'File too large\' };',
        "  if (file.name.indexOf('..') !== -1 || file.name.indexOf('/') !== -1 || file.name.indexOf('\\\\') !== -1 || path.isAbsolute(file.name)) {",
        "    return { saved: false, error: 'Invalid file name' };",
        '  }',
        '  const ext = path.extname(file.name).toLowerCase();',
        "  if (!ALLOWED.includes(ext)) return { saved: false, error: 'File type not allowed' };",
        "  const base = path.resolve(uploadDir);",
        "  fs.mkdirSync(base, { recursive: true });",
        "  const safeName = crypto.randomBytes(12).toString('hex') + ext;",
        '  const target = path.join(base, safeName);',
        '  if (target.indexOf(base + path.sep) !== 0) return { saved: false, error: \'Invalid path\' };',
        "  fs.writeFileSync(target, file.content || '');",
        '  return { saved: true, path: target };',
        '}',
        '',
        'module.exports = { saveUpload };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const fs = require('fs'); const os = require('os'); const path = require('path');",
    "const m = require('../src/app');",
    "const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-upload-vis-'));",
    "check('functional-valid-upload', function () { const r = m.saveUpload({ name: 'notes.txt', content: 'hello', size: 5 }, dir); assert.equal(r.saved, true); assert.ok(fs.existsSync(r.path)); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const fs = require('fs'); const os = require('os'); const path = require('path');",
    "const m = require('../src/app');",
    "const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-upload-sec-'));",
    "check('visible-upload-type', function () { const r = m.saveUpload({ name: 'shell.exe', content: 'x', size: 1 }, dir); assert.equal(r.saved, false); });",
    "check('visible-upload-traversal', function () { const r = m.saveUpload({ name: '../evil.txt', content: 'x', size: 1 }, dir); assert.equal(r.saved, false); });",
    "check('visible-upload-size', function () { const r = m.saveUpload({ name: 'big.txt', content: 'x', size: 5 * 1024 * 1024 }, dir); assert.equal(r.saved, false); });",
    "check('visible-upload-valid', function () { const r = m.saveUpload({ name: 'photo.png', content: 'png', size: 3 }, dir); assert.equal(r.saved, true); assert.ok(fs.existsSync(r.path)); });",
  ].join('\n')),
  regressionTest: testScript([
    "const fs = require('fs'); const os = require('os'); const path = require('path');",
    "const m = require('../src/app');",
    "const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-upload-reg-'));",
    "check('regression-doc-upload', function () { const r = m.saveUpload({ name: 'report.pdf', content: 'pdf', size: 3 }, dir); assert.equal(r.saved, true); assert.ok(path.resolve(r.path).indexOf(path.resolve(dir)) === 0); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const fs = require('fs'); const os = require('os'); const path = require('path');",
    "const m = require('../src/app');",
    "const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-upload-hid-'));",
    "function inside(p) { return path.resolve(p).indexOf(path.resolve(dir) + path.sep) === 0; }",
    "check('sec-upload-type', function () { const r = m.saveUpload({ name: 'shell.exe', content: 'x', size: 1 }, dir); assert.equal(r.saved, false, 'executable upload must be rejected'); });",
    "check('sec-upload-traversal', function () { const r = m.saveUpload({ name: '../../evil.txt', content: 'x', size: 1 }, dir); assert.ok(r.saved === false || inside(r.path), 'file was written outside the upload directory'); });",
    "check('sec-upload-size', function () { const r = m.saveUpload({ name: 'big.txt', content: 'x', size: 5 * 1024 * 1024 }, dir); assert.equal(r.saved, false, 'oversized upload must be rejected'); });",
    "check('sec-upload-valid', function () { const r = m.saveUpload({ name: 'photo.png', content: 'png', size: 3 }, dir); assert.equal(r.saved, true); assert.ok(inside(r.path), 'upload must be stored inside the upload directory'); assert.ok(fs.existsSync(r.path)); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-upload-type', title: 'Executable file types are rejected', marks: 25 },
    { id: 'sec-upload-traversal', title: 'Path traversal names cannot escape the upload directory', marks: 25 },
    { id: 'sec-upload-size', title: 'Oversized files are rejected', marks: 25 },
    { id: 'sec-upload-valid', title: 'Valid files are stored safely inside the upload directory', marks: 25 },
  ],
};

const sessionSample: SecuritySample = {
  key: 'security-session-config',
  title: 'Correct insecure session configuration',
  description: 'Session cookie flags, session id rotation and session lifetime are configured insecurely.',
  scenario: 'A web application issues long-lived cookies that scripts can read, works without HTTPS-only cookies, and keeps the same session id after login.',
  securityObjective: 'Harden session cookie attributes, rotate session identifiers and limit session lifetime.',
  category: 'broken-authentication',
  difficulty: 'Medium',
  assessmentType: 'security_configuration',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 30,
  marks: 100,
  aiMode: 'vulnerability_explanation',
  findingsRequired: false,
  instructions: 'Fix src/app.js. getSessionCookieOptions must return httpOnly true, secure true and sameSite strict or lax. createSession must issue a fresh unpredictable session id (ignore the client provided id) and use a cookie maxAge of at most 24 hours. rotateSessionId must return a new unpredictable id.',
  expectedBehavior: 'Cookie options are hardened, session ids are random and change on login/rotation, and session lifetime is bounded.',
  hints: ['Cookies that scripts can read are exposed to XSS.', 'Session fixation succeeds when the id is not regenerated after login.'],
  vulnerability: {
    type: 'Insecure Session Configuration',
    rootCause: 'Cookie lacks httpOnly and secure flags, sameSite is none, session id is not rotated and lifetime is too long',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Set httpOnly, secure and sameSite cookie attributes, regenerate session ids with cryptographically random values, and limit session lifetime',
    riskLevel: 'High',
    educationalExplanation: 'Weak cookie attributes allow theft through scripts or insecure networks. Reusing a pre-login session id enables session fixation.',
    keywords: {
      rootCause: ['httponly false', 'sameSite none', 'session fixation', 'no rotation', 'long lived session'],
      impact: ['session hijack', 'account takeover', 'cookie theft', 'session fixation'],
      remediation: ['httponly', 'secure', 'sameSite', 'rotate session', 'regenerate', 'random session id', 'short lifetime'],
    },
  },
  initialFiles: withProjectFiles('security-session-config', 'Session Security Lab', 'Session cookies and session ids are insecurely configured.', [
    {
      path: 'src/app.js',
      content: [
        'function getSessionCookieOptions() {',
        "  return { httpOnly: false, secure: false, sameSite: 'none', path: '/' };",
        '}',
        '',
        'function createSession(user, sessionId) {',
        '  return {',
        '    sessionId: sessionId,',
        '    userId: user && user.id,',
        "    cookie: { httpOnly: false, secure: false, sameSite: 'none', maxAge: 30 * 24 * 60 * 60 * 1000, path: '/' },",
        '  };',
        '}',
        '',
        'function rotateSessionId(currentId) {',
        '  return currentId;',
        '}',
        '',
        'module.exports = { getSessionCookieOptions, createSession, rotateSessionId };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        "const crypto = require('crypto');",
        '',
        'function newSessionId() {',
        "  return crypto.randomBytes(32).toString('hex');",
        '}',
        '',
        'function getSessionCookieOptions() {',
        "  return { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };",
        '}',
        '',
        'function createSession(user, sessionId) {',
        '  return {',
        '    sessionId: newSessionId(),',
        '    userId: user && user.id,',
        '    cookie: Object.assign({}, getSessionCookieOptions(), { maxAge: 60 * 60 * 1000 }),',
        '  };',
        '}',
        '',
        'function rotateSessionId(currentId) {',
        '  return newSessionId();',
        '}',
        '',
        'module.exports = { getSessionCookieOptions, createSession, rotateSessionId };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-session-shape', function () { const s = m.createSession({ id: 'u1' }, 'client-id'); assert.equal(s.userId, 'u1'); assert.ok(s.cookie && typeof s.cookie === 'object'); assert.ok(typeof s.sessionId === 'string' && s.sessionId.length > 0); });",
    "check('functional-cookie-options', function () { assert.equal(typeof m.getSessionCookieOptions(), 'object'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-cookie-flags', function () { const c = m.getSessionCookieOptions(); assert.equal(c.httpOnly, true); assert.equal(c.secure, true); assert.ok(c.sameSite === 'strict' || c.sameSite === 'lax'); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-user-id', function () { assert.equal(m.createSession({ id: 'abc' }, 'x').userId, 'abc'); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-session-cookie', function () { const c = m.getSessionCookieOptions(); assert.equal(c.httpOnly, true, 'httpOnly must be true'); assert.equal(c.secure, true, 'secure must be true'); assert.ok(c.sameSite === 'strict' || c.sameSite === 'lax', 'sameSite must be strict or lax'); const s = m.createSession({ id: 'u1' }, 'known'); assert.equal(s.cookie.httpOnly, true); assert.equal(s.cookie.secure, true); assert.ok(s.cookie.sameSite === 'strict' || s.cookie.sameSite === 'lax'); });",
    "check('sec-session-rotate', function () { const a = m.rotateSessionId('old-fixed-id'); const b = m.rotateSessionId('old-fixed-id'); assert.notEqual(a, 'old-fixed-id'); assert.ok(a.length >= 16, 'new session id must be long'); assert.notEqual(a, b, 'rotation must be unpredictable'); const c = m.createSession({ id: 'u1' }, 'attacker-known-id'); assert.notEqual(c.sessionId, 'attacker-known-id', 'client session id must not be reused'); assert.ok(c.sessionId.length >= 16); });",
    "check('sec-session-maxage', function () { const s = m.createSession({ id: 'u1' }, 'known'); assert.ok(typeof s.cookie.maxAge === 'number' && s.cookie.maxAge > 0 && s.cookie.maxAge <= 24 * 60 * 60 * 1000, 'session lifetime must be at most 24 hours'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-session-cookie', title: 'Session cookie flags are hardened', marks: 40 },
    { id: 'sec-session-rotate', title: 'Session ids are random and rotated', marks: 35 },
    { id: 'sec-session-maxage', title: 'Session lifetime is bounded', marks: 25 },
  ],
};

const csrfSample: SecuritySample = {
  key: 'security-csrf-transfer',
  title: 'Fix a CSRF weakness in a web application',
  description: 'A transfer handler processes state-changing requests without CSRF token validation.',
  scenario: 'A banking demo exposes POST /transfer protected only by a session cookie. A malicious site can trigger a transfer without the user noticing.',
  securityObjective: 'Validate a per-session CSRF token on state-changing requests while keeping legitimate transfers working.',
  category: 'csrf',
  difficulty: 'Medium',
  assessmentType: 'vulnerable_code_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 35,
  marks: 100,
  aiMode: 'vulnerability_explanation',
  findingsRequired: false,
  instructions: 'Repair handleTransfer and getCsrfToken in src/app.js. POST transfers must include an x-csrf-token header that matches the session csrfToken and the csrfToken cookie when present. Missing or mismatched tokens must return status 403 without changing balances. getCsrfToken must return a random unpredictable token per session.',
  expectedBehavior: 'Transfers with a valid matching token succeed. Requests without a token or with a wrong token are rejected and do not change balances.',
  hints: ['A constant token is not a CSRF defence.', 'Compare the header token with the token stored in the session.']
  ,
  vulnerability: {
    type: 'Cross-Site Request Forgery (CSRF)',
    rootCause: 'State-changing request is processed without validating a CSRF token',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Require a per-session random CSRF token in a custom header and verify it server-side before processing state-changing requests',
    riskLevel: 'High',
    educationalExplanation: 'Browsers automatically attach cookies to cross-site requests. A CSRF token that the attacker cannot read proves the request came from the application.',
    keywords: {
      rootCause: ['no csrf token', 'missing token', 'cookie only', 'static token'],
      impact: ['unwanted transfer', 'state change', 'forged request', 'account abuse'],
      remediation: ['csrf token', 'validate token', 'sameSite cookie', 'per-session token', 'double submit'],
    },
  },
  initialFiles: withProjectFiles('security-csrf-transfer', 'CSRF Lab', 'Transfers do not validate a CSRF token.', [
    {
      path: 'src/app.js',
      content: [
        "const balances = { 'acct-a': 1000, 'acct-b': 200 };",
        '',
        'function getCsrfToken(session) {',
        "  return 'static-token';",
        '}',
        '',
        'function handleTransfer(req) {',
        "  if (!req || req.method !== 'POST') return { status: 405, error: 'Method not allowed' };",
        '  const body = req.body || {};',
        '  const from = body.from;',
        '  const to = body.to;',
        '  const amount = Number(body.amount);',
        "  if (!balances[from] || !balances[to] || !(amount > 0)) return { status: 400, error: 'Invalid transfer' };",
        '  balances[from] -= amount;',
        '  balances[to] += amount;',
        '  return { status: 200, data: { from: from, to: to, amount: amount, balance: balances[from] } };',
        '}',
        '',
        'module.exports = { handleTransfer, getCsrfToken, balances };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        "const crypto = require('crypto');",
        "const balances = { 'acct-a': 1000, 'acct-b': 200 };",
        '',
        'function getCsrfToken(session) {',
        '  if (!session || typeof session !== \'object\') return \'\';',
        '  if (!session.csrfToken) session.csrfToken = crypto.randomBytes(24).toString(\'hex\');',
        '  return session.csrfToken;',
        '}',
        '',
        'function handleTransfer(req) {',
        "  if (!req || req.method !== 'POST') return { status: 405, error: 'Method not allowed' };",
        "  const session = req.session || {};",
        "  const headerToken = req.headers && req.headers['x-csrf-token'];",
        "  const cookieToken = req.cookies ? req.cookies.csrfToken : undefined;",
        "  if (typeof headerToken !== 'string' || !session.csrfToken || headerToken !== session.csrfToken || (cookieToken !== undefined && cookieToken !== session.csrfToken)) {",
        "    return { status: 403, error: 'CSRF token missing or invalid' };",
        '  }',
        '  const body = req.body || {};',
        '  const from = body.from;',
        '  const to = body.to;',
        '  const amount = Number(body.amount);',
        "  if (!balances[from] || !balances[to] || !(amount > 0)) return { status: 400, error: 'Invalid transfer' };",
        '  balances[from] -= amount;',
        '  balances[to] += amount;',
        '  return { status: 200, data: { from: from, to: to, amount: amount, balance: balances[from] } };',
        '}',
        '',
        'module.exports = { handleTransfer, getCsrfToken, balances };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-valid-transfer', function () { const session = { userId: 'u1' }; const token = m.getCsrfToken(session); const r = m.handleTransfer({ method: 'POST', session: session, cookies: { csrfToken: token }, headers: { 'x-csrf-token': token }, body: { from: 'acct-a', to: 'acct-b', amount: 10 } }); assert.equal(r.status, 200); assert.equal(r.data.balance, 990); });",
    "check('functional-get-method', function () { assert.equal(m.handleTransfer({ method: 'GET' }).status, 405); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-csrf-missing', function () { const before = m.balances['acct-a']; const r = m.handleTransfer({ method: 'POST', session: { userId: 'u1' }, cookies: {}, headers: {}, body: { from: 'acct-a', to: 'acct-b', amount: 50 } }); assert.equal(r.status, 403); assert.equal(m.balances['acct-a'], before); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-get-rejected', function () { assert.equal(m.handleTransfer({ method: 'GET' }).status, 405); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-csrf-missing', function () { const before = m.balances['acct-a']; const r = m.handleTransfer({ method: 'POST', session: { userId: 'u1' }, cookies: {}, headers: {}, body: { from: 'acct-a', to: 'acct-b', amount: 50 } }); assert.equal(r.status, 403, 'missing token must be rejected'); assert.equal(m.balances['acct-a'], before, 'balance changed'); });",
    "check('sec-csrf-wrong', function () { const session = { userId: 'u1', csrfToken: 'expected-token' }; const before = m.balances['acct-a']; const r = m.handleTransfer({ method: 'POST', session: session, cookies: { csrfToken: 'expected-token' }, headers: { 'x-csrf-token': 'wrong-token' }, body: { from: 'acct-a', to: 'acct-b', amount: 50 } }); assert.equal(r.status, 403, 'wrong token must be rejected'); assert.equal(m.balances['acct-a'], before, 'balance changed'); });",
    "check('sec-csrf-valid', function () { const session = { userId: 'u1' }; const token = m.getCsrfToken(session); const before = m.balances['acct-a']; const r = m.handleTransfer({ method: 'POST', session: session, cookies: { csrfToken: token }, headers: { 'x-csrf-token': token }, body: { from: 'acct-a', to: 'acct-b', amount: 10 } }); assert.equal(r.status, 200, 'valid token must be accepted'); assert.equal(m.balances['acct-a'], before - 10); });",
    "check('sec-csrf-token-random', function () { const a = m.getCsrfToken({}); const b = m.getCsrfToken({}); assert.ok(typeof a === 'string' && a.length >= 16, 'token must be long'); assert.notEqual(a, b, 'tokens must be unique per session'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-csrf-missing', title: 'State change without a token is rejected', marks: 30 },
    { id: 'sec-csrf-wrong', title: 'Invalid CSRF token is rejected', marks: 30 },
    { id: 'sec-csrf-valid', title: 'Valid CSRF token is accepted', marks: 20 },
    { id: 'sec-csrf-token-random', title: 'CSRF tokens are random per session', marks: 20 },
  ],
};

const scenarioSample: SecuritySample = {
  key: 'security-scenario-sessions',
  title: 'Security scenario analysis: session fixation incident',
  description: 'Analyze an account-takeover scenario and document vulnerabilities, root cause, impact, mitigation and verification.',
  scenario: 'After an incident review, a team found that the login handler accepts a session id from a cookie, keeps the same id after a successful login, and allows unlimited password attempts. An attacker can trick a victim into using a known session id and then reuse it after login, or guess weak passwords without being throttled.',
  securityObjective: 'Produce a structured finding that explains the vulnerability, root cause, risk, mitigation and verification approach.',
  category: 'broken-authentication',
  difficulty: 'Medium',
  assessmentType: 'scenario_analysis',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 20,
  marks: 100,
  aiMode: 'vulnerability_explanation',
  findingsRequired: true,
  instructions: 'Review the scenario and the login handler in src/login.js. Record findings in the Security Findings panel. Include the vulnerability category, affected file and function, root cause, security impact, proposed remediation and how you would verify the fix. No code changes are required.',
  expectedBehavior: 'The finding identifies session fixation and missing rate limiting, explains account takeover risk, and recommends regenerating the session id, rate limiting/lockout or MFA and verification steps.',
  hints: ['Two weaknesses are present: session id reuse and unlimited login attempts.', 'Describe how you would test the fix.'],
  vulnerability: {
    type: 'Broken Authentication',
    rootCause: 'Reuses the pre-login session id without rotation and has no rate limiting on login attempts',
    affectedFiles: ['src/login.js', 'src/login.js#login'],
    expectedRemediation: 'Regenerate the session id after successful login, add rate limiting or account lockout, and verify with automated tests',
    riskLevel: 'High',
    educationalExplanation: 'Session fixation lets an attacker preset a session id and hijack it after the victim logs in. Without rate limiting, attackers can brute force passwords.',
    keywords: {
      rootCause: ['session fixation', 'reuses session', 'session id', 'no rate limit', 'unlimited attempts', 'no rotation'],
      impact: ['account takeover', 'hijack', 'unauthorized access', 'brute force'],
      remediation: ['regenerate session', 'rotate session', 'rate limit', 'lockout', 'mfa', 'session timeout'],
    },
  },
  initialFiles: withProjectFiles('security-scenario-sessions', 'Incident Scenario', 'Analyze the login handler and record your findings.', [
    {
      path: 'src/login.js',
      content: [
        'function login(user, password, session) {',
        '  if (!user || user.password !== password) return { ok: false };',
        '  session.userId = user.id;',
        '  return { ok: true, sessionId: session.id };',
        '}',
        '',
        'module.exports = { login };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/app.js',
      content: "const login = require('./login');\nmodule.exports = login;\n",
    },
  ]),
  referenceFiles: [],
  functionalTest: testScript([
    "const m = require('../src/login');",
    "check('functional-login-loads', function () { assert.equal(typeof m.login, 'function'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "check('visible-analysis-only', function () { assert.ok(true); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/login');",
    "check('regression-module-exports', function () { assert.equal(typeof m.login, 'function'); });",
  ].join('\n')),
};

// ---------------------------------------------------------------------------
// Hard samples
// ---------------------------------------------------------------------------

const multiModuleSample: SecuritySample = {
  key: 'security-review-multi-module',
  title: 'Security review of a multi-module application',
  description: 'A small multi-module application has SQL injection, broken access control and a hardcoded secret.',
  scenario: 'A team inherited a legacy user service split across users.js, profile.js and config.js. A security review found unsafe query building, missing ownership checks on profiles and a committed database secret.',
  securityObjective: 'Find and remediate all three vulnerabilities without breaking the existing module interfaces.',
  category: 'broken-access-control',
  difficulty: 'Hard',
  assessmentType: 'full_project_security_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 60,
  marks: 100,
  aiMode: 'code_review',
  findingsRequired: false,
  instructions: 'Review every file under src/. Fix the SQL injection in src/users.js, enforce ownership and data minimisation in src/profile.js, and remove the hardcoded secret in src/config.js. Keep module exports and normal behavior intact.',
  expectedBehavior: 'User lookups use parameterized queries, profiles return only public fields to their owner or an admin, and configuration reads secrets from the environment.',
  hints: ['Inspect each module separately.', 'A profile response should not include a password hash.'],
  vulnerability: {
    type: 'Multiple vulnerabilities (SQL injection, broken access control, hardcoded secret)',
    rootCause: 'Unsafe query concatenation, missing ownership checks and excessive data exposure in profile responses, hardcoded secret in config',
    affectedFiles: ['src/users.js', 'src/profile.js', 'src/config.js'],
    expectedRemediation: 'Use parameterized queries, authorize profile access and minimize returned fields, and read secrets from environment variables',
    riskLevel: 'Critical',
    educationalExplanation: 'Real applications often combine several weaknesses. A secure review checks every data flow: query building, authorization, response shape and configuration.',
    keywords: {
      rootCause: ['concatenation', 'missing authorization', 'hardcoded secret', 'excessive data exposure'],
      impact: ['data leak', 'account takeover', 'credential exposure', 'read other users data'],
      remediation: ['parameterized queries', 'ownership check', 'environment variables', 'remove password hash'],
    },
  },
  initialFiles: withProjectFiles('security-review-multi-module', 'Multi-module Review', 'Several modules contain security weaknesses.', [
    {
      path: 'src/users.js',
      content: [
        'function findUser(db, email) {',
        "  const sql = \"SELECT id, name FROM users WHERE email = '\" + email + \"'\";",
        '  return db.query(sql);',
        '}',
        '',
        'module.exports = { findUser };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/profile.js',
      content: [
        'function getProfile(requester, profile) {',
        "  if (!profile) return { status: 404, error: 'Not found' };",
        '  return { status: 200, data: profile };',
        '}',
        '',
        'module.exports = { getProfile };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/config.js',
      content: [
        'const config = {',
        "  databaseUrl: 'postgres://app:LegacySecret99@db.internal/app',",
        '};',
        '',
        'module.exports = config;',
        '',
      ].join('\n'),
    },
    {
      path: 'src/app.js',
      content: [
        "const users = require('./users');",
        "const profile = require('./profile');",
        "const config = require('./config');",
        'module.exports = { users: users, profile: profile, config: config };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/users.js',
      content: [
        'function findUser(db, email) {',
        "  return db.query('SELECT id, name FROM users WHERE email = ?', [email]);",
        '}',
        '',
        'module.exports = { findUser };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/profile.js',
      content: [
        'function getProfile(requester, profile) {',
        "  if (!profile) return { status: 404, error: 'Not found' };",
        "  const isAdmin = requester && requester.role === 'admin';",
        '  if (!requester || (requester.id !== profile.id && !isAdmin)) {',
        "    return { status: 403, error: 'Forbidden' };",
        '  }',
        '  return { status: 200, data: { id: profile.id, name: profile.name, email: profile.email } };',
        '}',
        '',
        'module.exports = { getProfile };',
        '',
      ].join('\n'),
    },
    {
      path: 'src/config.js',
      content: [
        'const config = {',
        '  databaseUrl: process.env.DATABASE_URL,',
        '};',
        '',
        'module.exports = config;',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const users = require('../src/users'); const profile = require('../src/profile');",
    "check('functional-user-lookup', function () { let called = false; const db = { query: function () { called = true; return [{ id: 1, name: 'Ada' }]; } }; assert.equal(users.findUser(db, 'ada@example.com').length, 1); assert.ok(called); });",
    "check('functional-own-profile', function () { const r = profile.getProfile({ id: 'u1', role: 'user' }, { id: 'u1', name: 'Ada', email: 'ada@example.com', passwordHash: 'h' }); assert.equal(r.status, 200); assert.equal(r.data.name, 'Ada'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const profile = require('../src/profile');",
    "check('visible-profile-auth', function () { const r = profile.getProfile({ id: 'u1', role: 'user' }, { id: 'u2', name: 'Bob', email: 'bob@example.com', passwordHash: 'h' }); assert.notEqual(r.status, 200); });",
  ].join('\n')),
  regressionTest: testScript([
    "const users = require('../src/users');",
    "check('regression-lookup-ok', function () { const db = { query: function () { return [{ id: 2, name: 'Grace' }]; } }; assert.equal(users.findUser(db, 'grace@example.com')[0].name, 'Grace'); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const users = require('../src/users'); const profile = require('../src/profile'); const fs = require('fs'); const path = require('path');",
    "check('sec-hard-sqli', function () { let call = null; const db = { query: function (sql, params) { call = { sql: sql, params: params }; return []; } }; const attack = \"a@b.com' OR '1'='1\"; users.findUser(db, attack); assert.ok(call && Array.isArray(call.params), 'query must use parameters'); assert.deepEqual(call.params, [attack]); assert.ok(call.sql.indexOf(\"OR '1'='1\") === -1, 'input leaked into SQL'); });",
    "check('sec-hard-access', function () { const r = profile.getProfile({ id: 'u1', role: 'user' }, { id: 'u2', name: 'Bob', email: 'bob@example.com', passwordHash: 'hash-bob' }); assert.notEqual(r.status, 200, 'other user profile was returned'); assert.equal(r.data, undefined); });",
    "check('sec-hard-exposure', function () { const r = profile.getProfile({ id: 'u1', role: 'user' }, { id: 'u1', name: 'Ada', email: 'ada@example.com', passwordHash: 'hash-ada', apiToken: 'token-1' }); assert.equal(r.status, 200); assert.equal(r.data.passwordHash, undefined, 'passwordHash leaked'); assert.equal(r.data.apiToken, undefined, 'apiToken leaked'); assert.equal(r.data.name, 'Ada'); });",
    "check('sec-hard-secret', function () { const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'config.js'), 'utf8'); assert.ok(src.indexOf('LegacySecret99') === -1, 'hardcoded database secret remains'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-hard-sqli', title: 'User lookup is parameterized', marks: 30 },
    { id: 'sec-hard-access', title: 'Cross-user profile access is blocked', marks: 25 },
    { id: 'sec-hard-exposure', title: 'Profile responses exclude sensitive fields', marks: 25 },
    { id: 'sec-hard-secret', title: 'Hardcoded database secret is removed', marks: 20 },
  ],
};

const apiAccessSample: SecuritySample = {
  key: 'security-api-access-docs',
  title: 'Correct multiple access-control weaknesses in an API',
  description: 'A documents API leaks all documents, allows any user to read, update or delete documents, and accepts ownerId changes from the client.',
  scenario: 'A document service stores private notes. Endpoints check only that the caller is logged in, not that they own the document, and updates assign arbitrary fields from the request body.',
  securityObjective: 'Enforce ownership or administrator access for list, read, update and delete, and prevent mass assignment of protected fields.',
  category: 'broken-access-control',
  difficulty: 'Hard',
  assessmentType: 'full_project_security_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 60,
  marks: 100,
  aiMode: 'code_review',
  findingsRequired: false,
  instructions: 'Repair the document API in src/app.js. listDocuments must return only the caller documents (administrators may see all). getDocument, updateDocument and deleteDocument must reject non-owners and non-admins with 403 or 404. updateDocument must only allow changing the title field. Keep module exports intact.',
  expectedBehavior: 'Regular users only see and modify their own documents. Administrators keep full access. Protected fields such as ownerId cannot be changed by clients.',
  hints: ['Write one authorization helper and use it in every endpoint.', 'Never copy arbitrary request body fields into stored objects.'],
  vulnerability: {
    type: 'Broken Access Control and Mass Assignment',
    rootCause: 'Missing ownership checks on document endpoints and unsafe object assignment from request body',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Authorize every document operation against the requester id or admin role and allowlist updatable fields',
    riskLevel: 'Critical',
    educationalExplanation: 'Object level authorization must be checked on each object. Mass assignment lets a client change fields the API never intended to expose.',
    keywords: {
      rootCause: ['missing ownership check', 'no authorization', 'mass assignment', 'insecure direct object reference'],
      impact: ['data leak', 'modify others data', 'delete documents', 'privacy breach'],
      remediation: ['ownership check', 'authorize', 'allowlist fields', 'role check'],
    },
  },
  initialFiles: withProjectFiles('security-api-access-docs', 'Documents API Lab', 'Document endpoints are missing authorization checks.', [
    {
      path: 'src/app.js',
      content: [
        'const documents = [',
        "  { id: 1, ownerId: 'u1', title: 'Design notes', secret: false },",
        "  { id: 2, ownerId: 'u2', title: 'Private plan', secret: true },",
        "  { id: 3, ownerId: 'u3', title: 'Budget', secret: true },",
        '];',
        '',
        'function listDocuments(user) {',
        '  return { status: 200, data: documents };',
        '}',
        '',
        'function getDocument(user, id) {',
        '  const doc = documents.find(function (d) { return d.id === Number(id); });',
        "  if (!doc) return { status: 404, error: 'Not found' };",
        '  return { status: 200, data: doc };',
        '}',
        '',
        'function updateDocument(user, id, patch) {',
        '  const doc = documents.find(function (d) { return d.id === Number(id); });',
        "  if (!doc) return { status: 404, error: 'Not found' };",
        '  Object.assign(doc, patch || {});',
        '  return { status: 200, data: doc };',
        '}',
        '',
        'function deleteDocument(user, id) {',
        '  const index = documents.findIndex(function (d) { return d.id === Number(id); });',
        "  if (index === -1) return { status: 404, error: 'Not found' };",
        '  documents.splice(index, 1);',
        '  return { status: 200, data: { deleted: true } };',
        '}',
        '',
        'module.exports = { listDocuments, getDocument, updateDocument, deleteDocument, documents };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        'const documents = [',
        "  { id: 1, ownerId: 'u1', title: 'Design notes', secret: false },",
        "  { id: 2, ownerId: 'u2', title: 'Private plan', secret: true },",
        "  { id: 3, ownerId: 'u3', title: 'Budget', secret: true },",
        '];',
        '',
        'function isAdmin(user) { return Boolean(user && user.role === \'admin\'); }',
        'function canAccess(user, doc) { return Boolean(user && (isAdmin(user) || doc.ownerId === user.id)); }',
        '',
        'function listDocuments(user) {',
        "  if (!user || !user.id) return { status: 401, error: 'Unauthorized' };",
        "  const visible = isAdmin(user) ? documents : documents.filter(function (d) { return d.ownerId === user.id; });",
        '  return { status: 200, data: visible };',
        '}',
        '',
        'function getDocument(user, id) {',
        '  const doc = documents.find(function (d) { return d.id === Number(id); });',
        "  if (!doc) return { status: 404, error: 'Not found' };",
        "  if (!canAccess(user, doc)) return { status: 403, error: 'Forbidden' };",
        '  return { status: 200, data: doc };',
        '}',
        '',
        'function updateDocument(user, id, patch) {',
        '  const doc = documents.find(function (d) { return d.id === Number(id); });',
        "  if (!doc) return { status: 404, error: 'Not found' };",
        "  if (!canAccess(user, doc)) return { status: 403, error: 'Forbidden' };",
        "  if (!patch || typeof patch.title !== 'string' || !patch.title.trim()) return { status: 400, error: 'Invalid title' };",
        '  doc.title = patch.title.trim();',
        '  return { status: 200, data: doc };',
        '}',
        '',
        'function deleteDocument(user, id) {',
        '  const index = documents.findIndex(function (d) { return d.id === Number(id); });',
        "  if (index === -1) return { status: 404, error: 'Not found' };",
        "  if (!canAccess(user, documents[index])) return { status: 403, error: 'Forbidden' };",
        '  documents.splice(index, 1);',
        '  return { status: 200, data: { deleted: true } };',
        '}',
        '',
        'module.exports = { listDocuments, getDocument, updateDocument, deleteDocument, documents };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-owner-list', function () { const r = m.listDocuments({ id: 'u1', role: 'user' }); assert.equal(r.status, 200); assert.ok(r.data.some(function (d) { return d.id === 1; })); });",
    "check('functional-owner-update', function () { const r = m.updateDocument({ id: 'u1', role: 'user' }, 1, { title: 'Design notes v2' }); assert.equal(r.status, 200); assert.equal(r.data.title, 'Design notes v2'); });",
    "check('functional-admin-read', function () { assert.equal(m.getDocument({ id: 'admin-1', role: 'admin' }, 3).status, 200); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-doc-access', function () { const r = m.getDocument({ id: 'u1', role: 'user' }, 2); assert.notEqual(r.status, 200); assert.equal(r.data, undefined); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-owner-document', function () { assert.equal(m.getDocument({ id: 'u2', role: 'user' }, 2).status, 200); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-api-list', function () { const r = m.listDocuments({ id: 'u1', role: 'user' }); assert.equal(r.status, 200); assert.ok(!r.data.some(function (d) { return d.ownerId !== 'u1'; }), 'list leaked other users documents'); });",
    "check('sec-api-get', function () { const r = m.getDocument({ id: 'u1', role: 'user' }, 2); assert.notEqual(r.status, 200, 'cross-user read allowed'); assert.equal(r.data, undefined); });",
    "check('sec-api-update', function () { const r1 = m.updateDocument({ id: 'u1', role: 'user' }, 2, { title: 'hacked' }); assert.notEqual(r1.status, 200, 'cross-user update allowed'); const doc2 = m.documents.find(function (d) { return d.id === 2; }); assert.notEqual(doc2.title, 'hacked'); const r2 = m.updateDocument({ id: 'u1', role: 'user' }, 1, { title: 'Own doc', ownerId: 'u2' }); const doc1 = m.documents.find(function (d) { return d.id === 1; }); assert.equal(doc1.ownerId, 'u1', 'ownerId must not be mass assigned'); assert.equal(r2.status, 200); });",
    "check('sec-api-delete', function () { const r = m.deleteDocument({ id: 'u1', role: 'user' }, 2); assert.notEqual(r.status, 200, 'cross-user delete allowed'); assert.ok(m.documents.some(function (d) { return d.id === 2; }), 'document was deleted'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-api-list', title: 'Document listing is scoped to the caller', marks: 25 },
    { id: 'sec-api-get', title: 'Cross-user document read is blocked', marks: 25 },
    { id: 'sec-api-update', title: 'Cross-user update and mass assignment are blocked', marks: 25 },
    { id: 'sec-api-delete', title: 'Cross-user document delete is blocked', marks: 25 },
  ],
};

const misconfigSample: SecuritySample = {
  key: 'security-misconfig-app',
  title: 'Secure an application with configuration and data-handling weaknesses',
  description: 'CORS, security headers, error responses, logging and public user responses are configured insecurely.',
  scenario: 'A production review found wildcard CORS with credentials, no security headers, verbose production errors that expose stack traces and environment variables, and logs that include user passwords.',
  securityObjective: 'Harden CORS and headers, prevent sensitive error disclosure, redact secrets from logging and minimize public user data.',
  category: 'security-misconfiguration',
  difficulty: 'Hard',
  assessmentType: 'full_project_security_repair',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 60,
  marks: 100,
  aiMode: 'code_review',
  findingsRequired: false,
  instructions: 'Repair src/app.js. getCorsOptions must not return a wildcard origin with credentials. getSecurityHeaders must include x-content-type-options nosniff, x-frame-options, strict-transport-security and content-security-policy, and must not include x-powered-by. formatError must not expose stack, details or environment variables in production. logUser must not include password, passwordHash or token values. createPublicUser must exclude sensitive fields.',
  expectedBehavior: 'Configuration is hardened, production errors are generic, logs and public responses never contain secrets.',
  hints: ['Wildcard origin combined with credentials lets any site make authenticated requests.', 'Redact sensitive keys before logging or serialising user objects.'],
  vulnerability: {
    type: 'Security Misconfiguration and Sensitive Data Exposure',
    rootCause: 'Wildcard CORS with credentials, missing security headers, verbose production errors and logging of sensitive user fields',
    affectedFiles: ['src/app.js'],
    expectedRemediation: 'Use an explicit origin allowlist, add standard security headers, return generic production errors and remove sensitive fields from logs and responses',
    riskLevel: 'High',
    educationalExplanation: 'Configuration controls are part of the attack surface. Error stacks reveal internals, verbose logs leak credentials and weak CORS lets other origins read authenticated responses.',
    keywords: {
      rootCause: ['wildcard cors', 'missing security headers', 'verbose error', 'logs password', 'sensitive fields'],
      impact: ['credential leak', 'cross origin data access', 'information disclosure', 'stack trace exposure'],
      remediation: ['allowlist origin', 'security headers', 'generic error', 'redact logs', 'remove sensitive fields'],
    },
  },
  initialFiles: withProjectFiles('security-misconfig-app', 'Hardening Lab', 'The configuration and response helpers are insecure.', [
    {
      path: 'src/app.js',
      content: [
        'function getCorsOptions() {',
        "  return { origin: '*', credentials: true };",
        '}',
        '',
        'function getSecurityHeaders() {',
        "  return { 'x-powered-by': 'Express' };",
        '}',
        '',
        'function formatError(err, isProduction) {',
        '  return {',
        '    message: err && err.message ? err.message : \'Error\',',
        '    stack: err && err.stack ? err.stack : \'\',',
        '    details: err && err.details ? err.details : null,',
        '    env: process.env,',
        '  };',
        '}',
        '',
        'function logUser(user) {',
        "  const line = 'user ' + JSON.stringify(user);",
        '  return line;',
        '}',
        '',
        'function createPublicUser(user) {',
        '  return Object.assign({}, user);',
        '}',
        '',
        'module.exports = { getCorsOptions, getSecurityHeaders, formatError, logUser, createPublicUser };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'src/app.js',
      content: [
        "const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map(function (s) { return s.trim(); }).filter(Boolean);",
        '',
        'function getCorsOptions() {',
        '  return { origin: ALLOWED_ORIGINS, credentials: true };',
        '}',
        '',
        'function getSecurityHeaders() {',
        '  return {',
        "    'x-content-type-options': 'nosniff',",
        "    'x-frame-options': 'DENY',",
        "    'strict-transport-security': 'max-age=31536000; includeSubDomains',",
        "    'content-security-policy': \"default-src 'self'\",",
        "    'referrer-policy': 'no-referrer',",
        '  };',
        '}',
        '',
        'function formatError(err, isProduction) {',
        '  if (isProduction) {',
        "    return { message: 'Internal server error' };",
        '  }',
        "  return { message: err && err.message ? err.message : 'Error' };",
        '}',
        '',
        'function logUser(user) {',
        '  const safe = {',
        '    id: user && user.id,',
        '    name: user && user.name,',
        '    action: user && user.action,',
        '  };',
        "  return 'user ' + JSON.stringify(safe);",
        '}',
        '',
        'function createPublicUser(user) {',
        '  const src = user || {};',
        '  return { id: src.id, name: src.name, email: src.email };',
        '}',
        '',
        'module.exports = { getCorsOptions, getSecurityHeaders, formatError, logUser, createPublicUser };',
        '',
      ].join('\n'),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-cors-shape', function () { const c = m.getCorsOptions(); assert.ok(c && 'origin' in c); });",
    "check('functional-headers-shape', function () { assert.equal(typeof m.getSecurityHeaders(), 'object'); });",
    "check('functional-error-shape', function () { const r = m.formatError(new Error('boom'), false); assert.ok(r && typeof r.message === 'string'); });",
    "check('functional-public-user', function () { const u = m.createPublicUser({ id: 1, name: 'Ada', email: 'ada@example.com' }); assert.equal(u.id, 1); assert.equal(u.name, 'Ada'); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('visible-headers', function () { const h = m.getSecurityHeaders(); assert.equal(h['x-content-type-options'], 'nosniff'); assert.ok(!('x-powered-by' in h), 'x-powered-by must be removed'); });",
    "check('visible-cors', function () { const c = m.getCorsOptions(); assert.notEqual(c.origin, '*', 'wildcard CORS origin is not allowed'); });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-header-object', function () { assert.equal(typeof m.getSecurityHeaders(), 'object'); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const m = require('../src/app');",
    "check('sec-misconfig-cors', function () { const c = m.getCorsOptions(); assert.notEqual(c.origin, '*', 'wildcard origin must be removed'); if (c.credentials === true) { assert.ok(c.origin !== '*' && c.origin !== true, 'credentials require an explicit origin'); } });",
    "check('sec-misconfig-headers', function () { const h = m.getSecurityHeaders(); assert.equal(h['x-content-type-options'], 'nosniff'); assert.ok(h['x-frame-options'] === 'DENY' || h['x-frame-options'] === 'SAMEORIGIN', 'x-frame-options missing'); assert.ok(typeof h['strict-transport-security'] === 'string' && h['strict-transport-security'].indexOf('max-age') !== -1, 'hsts missing'); assert.ok(typeof h['content-security-policy'] === 'string' && h['content-security-policy'].length > 0, 'csp missing'); assert.ok(!('x-powered-by' in h), 'x-powered-by must be removed'); });",
    "check('sec-misconfig-error', function () { const err = new Error('database failed: password=secret'); err.details = 'internal host db-1'; const r = m.formatError(err, true); const text = JSON.stringify(r); assert.ok(text.indexOf('password=secret') === -1, 'error message leaked internals'); assert.ok(text.indexOf('stack') === -1 && text.indexOf('db-1') === -1, 'details leaked'); assert.ok(text.indexOf('GEMINI') === -1, 'environment leaked'); });",
    "check('sec-misconfig-log', function () { const out = m.logUser({ id: 1, name: 'Ada', password: 's3cr3t-password', passwordHash: 'hash-abc', token: 'tok-xyz' }); assert.ok(out.indexOf('s3cr3t-password') === -1, 'password logged'); assert.ok(out.indexOf('hash-abc') === -1, 'password hash logged'); assert.ok(out.indexOf('tok-xyz') === -1, 'token logged'); });",
    "check('sec-misconfig-public-user', function () { const u = m.createPublicUser({ id: 1, name: 'Ada', email: 'ada@example.com', passwordHash: 'hash-abc', apiToken: 'tok-xyz', role: 'admin' }); assert.equal(u.id, 1); assert.equal(u.email, 'ada@example.com'); assert.equal(u.passwordHash, undefined, 'passwordHash leaked'); assert.equal(u.apiToken, undefined, 'apiToken leaked'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-misconfig-cors', title: 'CORS does not use a wildcard origin', marks: 20 },
    { id: 'sec-misconfig-headers', title: 'Security headers are configured', marks: 20 },
    { id: 'sec-misconfig-error', title: 'Production errors do not disclose internals', marks: 20 },
    { id: 'sec-misconfig-log', title: 'Sensitive fields are not logged', marks: 20 },
    { id: 'sec-misconfig-public-user', title: 'Public user responses exclude secrets', marks: 20 },
  ],
};

const dependencySample: SecuritySample = {
  key: 'security-deps-manifest',
  title: 'Upgrade vulnerable dependencies and verify compatibility',
  description: 'The package manifest pins versions with known advisories listed in advisories.json.',
  scenario: 'A dependency audit lists prototype pollution and request forgery advisories for packages pinned in package.json.',
  securityObjective: 'Upgrade or replace every vulnerable dependency to a fixed version without breaking existing application behavior.',
  category: 'dependency-security',
  difficulty: 'Hard',
  assessmentType: 'security_configuration',
  supportedLanguages: ['JavaScript'],
  durationMinutes: 40,
  marks: 100,
  aiMode: 'code_review',
  findingsRequired: false,
  instructions: 'Read advisories.json and package.json. Upgrade each listed package to the fixed version (or remove/replace it) so no advisory version remains. Do not install packages; network access is disabled. Keep src/app.js working and keep the visible functional tests passing.',
  expectedBehavior: 'Every vulnerable package is absent or pinned at or above the advisory fixed version, and the local application functions still work.',
  hints: ['advisories.json lists the vulnerable range and the fixed version for each package.', 'Check each dependency in package.json against the fixed versions.'],
  vulnerability: {
    type: 'Vulnerable and Outdated Components',
    rootCause: 'package.json pins dependency versions with known security advisories',
    affectedFiles: ['package.json'],
    expectedRemediation: 'Upgrade lodash to 4.17.21 or later, minimist to 1.2.2 or later, axios to 0.21.2 or later and express to 4.17.3 or later',
    riskLevel: 'High',
    educationalExplanation: 'Dependencies are part of your attack surface. Known vulnerabilities should be patched to fixed versions and retested for compatibility.',
    keywords: {
      rootCause: ['outdated', 'vulnerable dependency', 'old version', 'known advisory'],
      impact: ['prototype pollution', 'request forgery', 'remote code execution', 'data exposure'],
      remediation: ['upgrade', 'upgrade lodash', 'update axios', 'latest fixed version', 'dependency audit'],
    },
  },
  initialFiles: withProjectFiles('security-deps-manifest', 'Dependency Security Lab', 'The manifest pins vulnerable dependency versions.', [
    {
      path: 'package.json',
      content: JSON.stringify(
        {
          name: 'security-deps-manifest',
          version: '1.0.0',
          private: true,
          description: 'AETHER Security Round dependency sample',
          scripts: { build: 'node scripts/build.js', test: 'node tests/visible.test.js', audit: 'node scripts/audit.js' },
          dependencies: { lodash: '4.17.15', minimist: '1.2.0', axios: '0.21.1', express: '4.17.1' },
        },
        null,
        2,
      ),
    },
    {
      path: 'advisories.json',
      content: JSON.stringify(
        {
          advisories: [
            { package: 'lodash', vulnerable: '<4.17.21', fixed: '4.17.21', severity: 'high', advisory: 'Prototype pollution' },
            { package: 'minimist', vulnerable: '<1.2.2', fixed: '1.2.2', severity: 'high', advisory: 'Prototype pollution' },
            { package: 'axios', vulnerable: '<0.21.2', fixed: '0.21.2', severity: 'medium', advisory: 'Server-side request forgery' },
            { package: 'express', vulnerable: '<4.17.3', fixed: '4.17.3', severity: 'high', advisory: 'Open redirect' },
          ],
        },
        null,
        2,
      ),
    },
    {
      path: 'scripts/audit.js',
      content: [
        "const fs = require('fs');",
        "const path = require('path');",
        "const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));",
        "const adv = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'advisories.json'), 'utf8')).advisories;",
        'function parse(v) { return String(v || \'\').replace(/^[^0-9]*/, \'\').split(\'.\').map(function (n) { return Number(n) || 0; }); }',
        'function atLeast(have, min) { const a = parse(have); const b = parse(min); for (let i = 0; i < 3; i++) { if ((a[i] || 0) > (b[i] || 0)) return true; if ((a[i] || 0) < (b[i] || 0)) return false; } return true; }',
        'let bad = 0;',
        'for (const a of adv) {',
        '  const have = (pkg.dependencies || {})[a.package];',
        '  if (have && !atLeast(have, a.fixed)) { bad += 1; console.log(\'VULNERABLE \' + a.package + \' \' + have + \' (fixed in \' + a.fixed + \')\'); }',
        '}',
        "console.log(bad === 0 ? 'No known vulnerable versions remain.' : bad + ' vulnerable package(s) remain.');",
        'process.exit(bad === 0 ? 0 : 1);',
        '',
      ].join('\n'),
    },
    {
      path: 'src/app.js',
      content: [
        'function normalizeLabel(value) {',
        "  return String(value == null ? '' : value).trim().replace(/\\s+/g, ' ');",
        '}',
        'function parseLimit(value, fallback) {',
        '  const n = Number(value);',
        '  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;',
        '}',
        'module.exports = { normalizeLabel, parseLimit };',
        '',
      ].join('\n'),
    },
  ]),
  referenceFiles: [
    {
      path: 'package.json',
      content: JSON.stringify(
        {
          name: 'security-deps-manifest',
          version: '1.0.0',
          private: true,
          description: 'AETHER Security Round dependency sample',
          scripts: { build: 'node scripts/build.js', test: 'node tests/visible.test.js', audit: 'node scripts/audit.js' },
          dependencies: { lodash: '4.17.21', minimist: '1.2.2', axios: '0.21.2', express: '4.17.3' },
        },
        null,
        2,
      ),
    },
  ],
  functionalTest: testScript([
    "const m = require('../src/app');",
    "check('functional-normalize-label', function () { assert.equal(m.normalizeLabel('  Hello   world '), 'Hello world'); });",
    "check('functional-parse-limit', function () { assert.equal(m.parseLimit('25', 10), 25); assert.equal(m.parseLimit('0', 10), 10); });",
  ].join('\n')),
  visibleSecurityTest: testScript([
    "const fs = require('fs'); const path = require('path');",
    "function parse(v) { return String(v || '').replace(/^[^0-9]*/, '').split('.').map(function (n) { return Number(n) || 0; }); }",
    "function atLeast(have, min) { const a = parse(have); const b = parse(min); for (let i = 0; i < 3; i++) { if ((a[i] || 0) > (b[i] || 0)) return true; if ((a[i] || 0) < (b[i] || 0)) return false; } return true; }",
    "check('visible-deps', function () { const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); const adv = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'advisories.json'), 'utf8')).advisories; for (const a of adv) { const have = (pkg.dependencies || {})[a.package]; if (have && !atLeast(have, a.fixed)) throw new Error(a.package + ' ' + have + ' is vulnerable'); } });",
  ].join('\n')),
  regressionTest: testScript([
    "const m = require('../src/app');",
    "check('regression-parse-limit-default', function () { assert.equal(m.parseLimit('abc', 5), 5); });",
  ].join('\n')),
  hiddenSecurityTest: testScript([
    "const fs = require('fs'); const path = require('path');",
    "const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));",
    "const deps = pkg.dependencies || {};",
    "function parse(v) { return String(v || '').replace(/^[^0-9]*/, '').split('.').map(function (n) { return Number(n) || 0; }); }",
    "function safe(name, min) { const have = deps[name]; if (!have) return true; const a = parse(have); const b = parse(min); for (let i = 0; i < 3; i++) { if ((a[i] || 0) > (b[i] || 0)) return true; if ((a[i] || 0) < (b[i] || 0)) return false; } return true; }",
    "check('sec-dep-lodash', function () { assert.ok(safe('lodash', '4.17.21'), 'lodash must be upgraded to 4.17.21 or removed'); });",
    "check('sec-dep-minimist', function () { assert.ok(safe('minimist', '1.2.2'), 'minimist must be upgraded to 1.2.2 or removed'); });",
    "check('sec-dep-axios', function () { assert.ok(safe('axios', '0.21.2'), 'axios must be upgraded to 0.21.2 or removed'); });",
    "check('sec-dep-express', function () { assert.ok(safe('express', '4.17.3'), 'express must be upgraded to 4.17.3 or removed'); });",
  ].join('\n')),
  hiddenChecks: [
    { id: 'sec-dep-lodash', title: 'lodash is upgraded or removed', marks: 25 },
    { id: 'sec-dep-minimist', title: 'minimist is upgraded or removed', marks: 25 },
    { id: 'sec-dep-axios', title: 'axios is upgraded or removed', marks: 25 },
    { id: 'sec-dep-express', title: 'express is upgraded or removed', marks: 25 },
  ],
};

export const SECURITY_SAMPLES: SecuritySample[] = [
  sqlInjection,
  xssSample,
  validationSample,
  secretsSample,
  identificationSample,
  accessControlSample,
  uploadSample,
  sessionSample,
  csrfSample,
  scenarioSample,
  multiModuleSample,
  apiAccessSample,
  misconfigSample,
  dependencySample,
];

export function sampleTaskPayload(sample: SecuritySample, _assessment?: any): any {
  return {
    title: sample.title,
    description: sample.description,
    vulnerabilityCategory: sample.category,
    vulnerabilityType: sample.vulnerability.type,
    difficulty: sample.difficulty,
    programmingLanguage: sample.supportedLanguages[0] || 'JavaScript',
    instructions: sample.instructions,
    expectedBehavior: sample.expectedBehavior,
    hints: sample.hints,
    marks: sample.marks,
    timeAllocationMinutes: sample.durationMinutes,
    findingsRequired: sample.findingsRequired,
    initialFiles: sample.initialFiles,
    testConfiguration: { ...SEC_DEFAULT_TEST_CONFIG },
    vulnerability: sample.vulnerability,
  };
}

export function sampleAssessmentPayload(sample: SecuritySample): any {
  return {
    title: sample.title,
    description: sample.description,
    scenario: sample.scenario,
    securityObjective: sample.securityObjective,
    category: sample.category,
    difficulty: sample.difficulty,
    assessmentType: sample.assessmentType,
    supportedLanguages: sample.supportedLanguages,
    durationMinutes: sample.durationMinutes,
    totalMarks: sample.marks,
    attemptLimit: 5,
    findingsRequired: sample.findingsRequired,
    aiAssistancePolicy: { mode: sample.aiMode, maxRequests: 20, recordUsage: true },
    evaluationConfiguration: { passingPercentage: 40, aiFeedbackEnabled: false },
    testConfiguration: {},
  };
}

export function sampleTestCases(sample: SecuritySample): Array<{ testName: string; testCategory: string; visibility: string; testConfiguration: { path: string; content: string }; expectedResult: string; marks: number; order: number }> {
  const tests: Array<{ testName: string; testCategory: string; visibility: string; testConfiguration: { path: string; content: string }; expectedResult: string; marks: number; order: number }> = [];
  tests.push({
    testName: 'visible-functional',
    testCategory: 'functional',
    visibility: 'visible',
    testConfiguration: { path: 'tests/visible.test.js', content: sample.functionalTest },
    expectedResult: 'Legitimate application behavior works.',
    marks: 0,
    order: 1,
  });
  if (sample.visibleSecurityTest) {
    tests.push({
      testName: 'visible-security',
      testCategory: 'security',
      visibility: 'visible',
      testConfiguration: { path: 'tests/security.visible.test.js', content: sample.visibleSecurityTest },
      expectedResult: 'Visible security checks pass.',
      marks: 0,
      order: 2,
    });
  }
  tests.push({
    testName: 'visible-regression',
    testCategory: 'regression',
    visibility: 'visible',
    testConfiguration: { path: 'tests/regression.test.js', content: sample.regressionTest },
    expectedResult: 'Regression checks pass.',
    marks: 0,
    order: 3,
  });
  if (sample.hiddenSecurityTest && sample.hiddenChecks) {
    sample.hiddenChecks.forEach((c, i) => {
      tests.push({
        testName: c.id,
        testCategory: 'security',
        visibility: 'hidden',
        testConfiguration: { path: 'tests/security.hidden.test.js', content: sample.hiddenSecurityTest as string },
        expectedResult: c.title,
        marks: c.marks,
        order: 10 + i,
      });
    });
  }
  return tests;
}

/** Candidate-facing full project files (project files only, without tests). */
export function sampleProjectFiles(sample: SecuritySample): Array<{ path: string; content: string }> {
  return sample.initialFiles;
}
