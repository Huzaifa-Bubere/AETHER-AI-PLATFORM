process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'sec-test-access-only';
process.env.JWT_REFRESH_SECRET = 'sec-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const assessmentService = require('../dist/security/services/assessment.service');
const attemptService = require('../dist/security/services/attempt.service');
const evaluationService = require('../dist/security/services/evaluation.service');
const aiAssistantService = require('../dist/security/services/aiAssistant.service');
const secUtils = require('../dist/security/services/utils');
const { SECURITY_SAMPLES, sampleTestCases } = require('../dist/security/seed/sampleAssessments');
const { SEC_DEFAULT_CRITERIA, SEC_DEFAULT_TEST_CONFIG, SEC_CATEGORIES, SEC_ASSESSMENT_TYPE_KEYS } = require('../dist/security/constants');

jest.setTimeout(180000);

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439031';
const ADMIN_ID = '507f1f77bcf86cd799439032';

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-sec@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

afterEach(() => jest.restoreAllMocks());

describe('Security routes and authorization', () => {
  test('candidate routes require a candidate token', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue([]);
    const res = await request(app).get('/api/security/assessments').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: [] });
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/security/assessments').set('Authorization', adminToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/security/assessments');
    expect(anon.status).toBe(401);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(assessmentService, 'listAssessmentsAdmin').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/security/assessments').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/security/assessments').set('Authorization', userToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/admin/security/assessments');
    expect(anon.status).toBe(401);
  });

  test('candidate endpoints are wired to the security services', async () => {
    const token = signInAs('user');
    const startSpy = jest.spyOn(attemptService, 'startAttempt').mockResolvedValue({ attempt: { id: 'a1' }, resumed: false });
    const started = await request(app).post('/api/security/attempts/start').set('Authorization', token).send({ assessmentId: '507f1f77bcf86cd799439099', acceptInstructions: true });
    expect(started.status).toBe(201);
    expect(startSpy).toHaveBeenCalled();

    const checkSpy = jest.spyOn(attemptService, 'securityCheckAttempt').mockResolvedValue({ passed: false, checks: [] });
    const checked = await request(app).post('/api/security/attempts/507f1f77bcf86cd799439055/security-check').set('Authorization', token).send({});
    expect(checked.status).toBe(200);
    expect(checkSpy).toHaveBeenCalled();

    const submitSpy = jest.spyOn(attemptService, 'submitTask').mockResolvedValue({ taskOrder: 1, final: true, result: { score: 80 } });
    const submitted = await request(app).post('/api/security/attempts/507f1f77bcf86cd799439055/submit').set('Authorization', token).send({ findings: [] });
    expect(submitted.status).toBe(200);
    expect(submitSpy).toHaveBeenCalled();

    const aiSpy = jest.spyOn(attemptService, 'requestAiAssistance').mockRejectedValue(Object.assign(new Error('AI assistance is not enabled for this assessment.'), { statusCode: 403 }));
    const ai = await request(app).post('/api/security/attempts/507f1f77bcf86cd799439055/ai-assistance').set('Authorization', token).send({ type: 'concept' });
    expect(ai.status).toBe(403);
    expect(aiSpy).toHaveBeenCalled();
  });

  test('start requires accepted instructions and maps command restriction errors', async () => {
    const token = signInAs('user');
    await expect(attemptService.startAttempt('u1', { assessmentId: 'a1' })).rejects.toThrow(/accept/i);

    jest.spyOn(attemptService, 'runAttempt').mockRejectedValue(Object.assign(new Error("Command 'rm' is not allowed"), { statusCode: 403 }));
    const res = await request(app).post('/api/security/attempts/507f1f77bcf86cd799439055/run').set('Authorization', token).send({ target: 'command', command: 'rm -rf /' });
    expect(res.status).toBe(403);
  });

  test('admin task, test, analytics, audit and seed routes are wired', async () => {
    const adminToken = signInAs('admin');
    const taskSpy = jest.spyOn(assessmentService, 'createTaskAdmin').mockResolvedValue({ _id: 't1', title: 'Task' });
    const created = await request(app).post('/api/admin/security/tasks').set('Authorization', adminToken).send({ assessmentId: 'a1', title: 'Task' });
    expect(created.status).toBe(201);
    expect(taskSpy).toHaveBeenCalled();

    const missing = await request(app).post('/api/admin/security/tasks').set('Authorization', adminToken).send({ title: 'No assessment' });
    expect(missing.status).toBe(400);

    const testSpy = jest.spyOn(assessmentService, 'createTestCaseAdmin').mockResolvedValue({ _id: 'tc1' });
    const testRes = await request(app).post('/api/admin/security/tests').set('Authorization', adminToken).send({ taskId: 't1', testName: 'sec-check', testCategory: 'security', visibility: 'hidden', testConfiguration: { path: 'tests/x.js', content: '' } });
    expect(testRes.status).toBe(201);
    expect(testSpy).toHaveBeenCalled();

    const analyticsSpy = jest.spyOn(attemptService, 'getAdminAnalytics').mockResolvedValue({ totals: { totalAttempts: 0 } });
    const analytics = await request(app).get('/api/admin/security/analytics').set('Authorization', adminToken);
    expect(analytics.status).toBe(200);
    expect(analyticsSpy).toHaveBeenCalled();

    const auditSpy = jest.spyOn(assessmentService, 'listAuditLog').mockResolvedValue([]);
    const audit = await request(app).get('/api/admin/security/audit-logs').set('Authorization', adminToken);
    expect(audit.status).toBe(200);
    expect(auditSpy).toHaveBeenCalled();
  });
});

describe('candidate sanitization hides confidential configuration', () => {
  const task = {
    _id: 'task-1',
    order: 1,
    title: 'SQL task',
    description: 'Fix query',
    vulnerabilityCategory: 'sql-injection',
    vulnerabilityType: 'SQL Injection',
    difficulty: 'Easy',
    programmingLanguage: 'JavaScript',
    instructions: 'Use parameters',
    expectedBehavior: 'Safe query',
    hints: ['Use placeholders'],
    marks: 100,
    timeAllocationMinutes: 25,
    findingsRequired: false,
    testConfiguration: { ...SEC_DEFAULT_TEST_CONFIG, hiddenSecurityCommand: 'node tests/security.hidden.test.js' },
    vulnerability: {
      type: 'SQL Injection',
      rootCause: 'SECRET ROOT CAUSE',
      affectedFiles: ['src/app.js'],
      expectedRemediation: 'SECRET REMEDIATION',
      riskLevel: 'Critical',
      educationalExplanation: 'SECRET TEACHING NOTE',
      keywords: { rootCause: ['SECRET KEYWORD'], impact: ['SECRET IMPACT'], remediation: ['SECRET FIX'] },
    },
  };
  const tests = [
    { _id: 't1', taskId: 'task-1', testName: 'visible-functional', testCategory: 'functional', visibility: 'visible', testConfiguration: { path: 'tests/visible.test.js', content: 'visible' }, expectedResult: 'works', marks: 0 },
    { _id: 't2', taskId: 'task-1', testName: 'sec-hidden-1', testCategory: 'security', visibility: 'hidden', testConfiguration: { path: 'tests/security.hidden.test.js', content: 'HIDDEN TEST SOURCE' }, expectedResult: 'Hidden check', marks: 50 },
  ];
  const assessment = {
    _id: 'a1',
    title: 'Demo',
    description: 'desc',
    scenario: 'scenario',
    securityObjective: 'objective',
    category: 'sql-injection',
    difficulty: 'Easy',
    assessmentType: 'vulnerable_code_repair',
    supportedLanguages: ['JavaScript'],
    durationMinutes: 25,
    totalMarks: 100,
    attemptLimit: 5,
    findingsRequired: false,
    version: 1,
    status: 'PUBLISHED',
    aiAssistancePolicy: { mode: 'concepts', maxRequests: 10, recordUsage: true },
    evaluationConfiguration: { criteria: SEC_DEFAULT_CRITERIA, passingPercentage: 40 },
    availability: { availableFrom: null, availableUntil: null },
  };

  test('strips hidden tests, expected remediation, affected files and keyword lists', () => {
    const safe = assessmentService.sanitizeAssessmentForCandidate(assessment, [task], tests);
    const raw = JSON.stringify(safe);
    expect(raw).not.toContain('HIDDEN TEST SOURCE');
    expect(raw).not.toContain('SECRET ROOT CAUSE');
    expect(raw).not.toContain('SECRET REMEDIATION');
    expect(raw).not.toContain('SECRET TEACHING NOTE');
    expect(raw).not.toContain('SECRET KEYWORD');
    expect(raw).not.toContain('SECRET IMPACT');
    expect(raw).not.toContain('SECRET FIX');
    expect(raw).not.toContain('sec-hidden-1');
    expect(safe.tasks[0].visibleTests).toHaveLength(1);
    expect(safe.tasks[0].hiddenTestCount).toBe(1);
    expect(safe.tasks[0].vulnerability.rootCause).toBeUndefined();
    expect(safe.tasks[0].vulnerability.affectedFiles).toBeUndefined();
    expect(safe.tasks[0].allowedTools).toEqual(['node']);
  });

  test('does not return evaluation secrets from the public attempt view', () => {
    const attempt = {
      _id: 'att1', userId: 'u1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1,
      workspaceId: 'ws-test', status: 'IN_PROGRESS', currentTask: 1, taskStatuses: { 1: 'IN_PROGRESS' },
      startedAt: new Date(), expiresAt: new Date(Date.now() + 60000), maxMarks: 100,
      snapshot: {
        assessment: assessmentService.sanitizeAssessmentForCandidate(assessment, [task], tests),
        evaluationSecrets: { tasks: [{ taskId: 'task-1', vulnerability: task.vulnerability, testCases: tests }] },
      },
    };
    const view = attemptService.publicAttemptView(attempt);
    const raw = JSON.stringify(view);
    expect(raw).not.toContain('evaluationSecrets');
    expect(raw).not.toContain('HIDDEN TEST SOURCE');
    expect(raw).not.toContain('SECRET REMEDIATION');
    expect(view.findings).toEqual([]);
  });
});

describe('findings scoring is deterministic', () => {
  const vulnerability = {
    affectedFiles: ['src/app.js'],
    keywords: {
      rootCause: ['concatenation', 'user input'],
      impact: ['data leak', 'authentication bypass'],
      remediation: ['parameterized', 'placeholders'],
    },
  };

  test('correct findings match category, file, root cause, impact and remediation', () => {
    const res = evaluationService.computeFindingsResult([
      {
        vulnerabilityCategory: 'SQL Injection',
        affectedFile: 'src/app.js',
        affectedLocation: 'buildUserQuery',
        rootCause: 'Unsafe string concatenation of user input into SQL',
        securityImpact: 'Allows data leak and authentication bypass',
        proposedRemediation: 'Use parameterized queries with placeholders',
      },
    ], vulnerability, 'sql-injection', true);
    expect(res.categoryMatched).toBe(true);
    expect(res.fileMatched).toBe(true);
    expect(res.identificationRatio).toBe(1);
    expect(res.rootCauseRatio).toBe(1);
    expect(res.remediationKeywordRatio).toBe(1);
  });

  test('wrong category and generic text score low; empty findings score zero', () => {
    const wrong = evaluationService.computeFindingsResult([
      { vulnerabilityCategory: 'XSS', affectedFile: 'src/other.js', rootCause: 'something', securityImpact: 'bad', proposedRemediation: 'fix it' },
    ], vulnerability, 'sql-injection', true);
    expect(wrong.categoryMatched).toBe(false);
    expect(wrong.identificationRatio).toBe(0);
    expect(wrong.rootCauseRatio).toBe(0);
    expect(wrong.remediationKeywordRatio).toBe(0);
    const empty = evaluationService.computeFindingsResult([], vulnerability, 'sql-injection', true);
    expect(empty.identificationRatio).toBe(0);
    expect(empty.rootCauseRatio).toBe(0);
  });

  test('criteria are scaled to task marks and exclude findings criteria when findings are optional', () => {
    const criteria = assessmentService.normalizeCriteria(SEC_DEFAULT_CRITERIA, 100);
    const findings = evaluationService.computeFindingsResult([], vulnerability, 'sql-injection', false);
    const scores = evaluationService.computeSecurityCriteria({
      criteria,
      taskMarks: 100,
      findingsRequired: false,
      findingsResult: findings,
      checksConfigured: true,
      securityCheckPassRate: 1,
      buildPassed: true,
      functionalPassed: true,
      regressionPassed: true,
      qualityScorePercent: 80,
    });
    expect(scores.map((s) => s.key)).not.toContain('vulnerabilityIdentification');
    expect(scores.map((s) => s.key)).not.toContain('rootCauseAnalysis');
    const maxTotal = scores.reduce((s, c) => s + c.maxMarks, 0);
    expect(Math.abs(maxTotal - 100)).toBeLessThanOrEqual(0.02);
    const earned = scores.reduce((s, c) => s + c.earned, 0);
    expect(earned).toBeGreaterThanOrEqual(95);
    expect(earned).toBeLessThanOrEqual(100);
  });

  test('a keyword or library mention never gives full remediation marks when checks fail', () => {
    const criteria = assessmentService.normalizeCriteria(SEC_DEFAULT_CRITERIA, 100);
    const findings = evaluationService.computeFindingsResult([
      { vulnerabilityCategory: 'sql-injection', affectedFile: 'src/app.js', rootCause: 'concatenation user input', securityImpact: 'data leak', proposedRemediation: 'parameterized placeholders' },
    ], vulnerability, 'sql-injection', true);
    const scores = evaluationService.computeSecurityCriteria({
      criteria,
      taskMarks: 100,
      findingsRequired: true,
      findingsResult: findings,
      checksConfigured: true,
      securityCheckPassRate: 0,
      buildPassed: true,
      functionalPassed: true,
      regressionPassed: false,
      qualityScorePercent: 100,
    });
    const remediation = scores.find((s) => s.key === 'securityRemediation');
    expect(remediation.ratio).toBeLessThanOrEqual(0.2);
  });

  test('findings-only assessments exclude code quality and can reach full marks from findings', () => {
    const criteria = assessmentService.normalizeCriteria(SEC_DEFAULT_CRITERIA, 100);
    const findings = evaluationService.computeFindingsResult([
      { vulnerabilityCategory: 'Sensitive Data Exposure', affectedFile: 'src/logger.js', rootCause: 'logs complete user object with password and token in plaintext', securityImpact: 'credential leak and sensitive data in logs', proposedRemediation: 'redact password, only id and mask secrets, exclude sensitive fields' },
    ], { affectedFiles: ['src/logger.js'], keywords: { rootCause: ['password', 'logs', 'complete user object', 'plaintext'], impact: ['credential leak', 'sensitive data'], remediation: ['redact', 'only id', 'mask', 'exclude sensitive'] } }, 'sensitive-data-exposure', true);
    const scores = evaluationService.computeSecurityCriteria({
      criteria,
      taskMarks: 100,
      findingsRequired: true,
      noCodeChangeExpected: true,
      findingsResult: findings,
      checksConfigured: false,
      securityCheckPassRate: 0,
      buildPassed: true,
      functionalPassed: true,
      regressionPassed: true,
      qualityScorePercent: 0,
    });
    expect(scores.map((s) => s.key)).not.toContain('codeQuality');
    const total = scores.reduce((s, c) => s + c.earned, 0);
    expect(total).toBeGreaterThanOrEqual(95);
  });
});

describe('AI assistance policy gate', () => {
  test('none blocks all types and other policies restrict types', () => {
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'none' }, 'concept')).toThrow(/not enabled/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'concepts' }, 'concept')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'concepts' }, 'code_review')).toThrow(/not allowed/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'vulnerability_explanation' }, 'vulnerability_explanation')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'vulnerability_explanation' }, 'findings_review')).toThrow(/not allowed/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'code_review' }, 'findings_review')).toThrow(/not allowed/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'full' }, 'findings_review')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'full' }, 'unknown_type')).toThrow(/unsupported/i);
  });
});

// ---------------------------------------------------------------------------
// Sample assessments: baseline must fail security checks, reference fix must pass
// ---------------------------------------------------------------------------

function snapshotFor(sample) {
  const criteria = assessmentService.normalizeCriteria(SEC_DEFAULT_CRITERIA, sample.marks);
  const testCases = sampleTestCases(sample);
  return {
    assessment: {
      title: sample.title,
      category: sample.category,
      difficulty: sample.difficulty,
      assessmentType: sample.assessmentType,
      totalMarks: sample.marks,
      aiFeedbackEnabled: false,
      tasks: [{
        taskId: 'task-1',
        order: 1,
        title: sample.title,
        marks: sample.marks,
        vulnerabilityCategory: sample.category,
        findingsRequired: sample.findingsRequired,
      }],
    },
    evaluationSecrets: {
      tasks: [{
        taskId: 'task-1',
        order: 1,
        marks: sample.marks,
        vulnerabilityCategory: sample.category,
        vulnerability: sample.vulnerability,
        findingsRequired: sample.findingsRequired,
        initialFiles: sample.initialFiles,
        testConfiguration: { ...SEC_DEFAULT_TEST_CONFIG },
        testCases,
        evaluationConfiguration: { criteria, passingPercentage: 40, aiFeedbackEnabled: false },
      }],
    },
  };
}

function referenceFilesFor(sample) {
  const map = new Map(sample.initialFiles.map((f) => [f.path, f.content]));
  for (const f of sample.referenceFiles || []) map.set(f.path, f.content);
  return Array.from(map.entries()).map(([path, content]) => ({ path, content }));
}

const REFERENCE_FINDINGS = {
  'security-identify-logging': [{
    vulnerabilityCategory: 'Sensitive Data Exposure',
    affectedFile: 'src/logger.js',
    affectedLocation: 'logUserActivity console.log',
    rootCause: 'Logs the complete user object with password and token in plaintext',
    securityImpact: 'Credential leak and sensitive data in logs; log exposure enables account takeover',
    proposedRemediation: 'Redact the record: remove password and token, exclude sensitive fields, log only id and mask secrets',
  }],
  'security-scenario-sessions': [{
    vulnerabilityCategory: 'Broken Authentication',
    affectedFile: 'src/login.js',
    affectedLocation: 'login function',
    rootCause: 'Session fixation: reuses session id without rotation and has no rate limit on unlimited attempts',
    securityImpact: 'Account takeover through session hijack and unauthorized access via brute force',
    proposedRemediation: 'Regenerate session id after login, rotate session, add rate limit and lockout, require MFA and session timeout',
  }],
};

describe('sample assessment data', () => {
  test('samples cover every category and every assessment type', () => {
    for (const category of SEC_CATEGORIES) {
      expect(SECURITY_SAMPLES.some((s) => s.category === category)).toBe(true);
    }
    for (const type of SEC_ASSESSMENT_TYPE_KEYS) {
      expect(SECURITY_SAMPLES.some((s) => s.assessmentType === type)).toBe(true);
    }
    expect(SECURITY_SAMPLES.filter((s) => s.difficulty === 'Easy').length).toBeGreaterThanOrEqual(4);
    expect(SECURITY_SAMPLES.filter((s) => s.difficulty === 'Medium').length).toBeGreaterThanOrEqual(4);
    expect(SECURITY_SAMPLES.filter((s) => s.difficulty === 'Hard').length).toBeGreaterThanOrEqual(4);
  });

  test('hidden checks reference matching marker ids and test files', () => {
    for (const sample of SECURITY_SAMPLES) {
      const tests = sampleTestCases(sample);
      for (const h of sample.hiddenChecks || []) {
        const row = tests.find((t) => t.testName === h.id && t.visibility === 'hidden');
        expect(row).toBeDefined();
        expect(sample.hiddenSecurityTest).toContain("'" + h.id + "'");
        expect(row.testCategory).toBe('security');
      }
      expect(tests.some((t) => t.visibility === 'visible' && t.testCategory === 'functional')).toBe(true);
      expect(tests.some((t) => t.visibility === 'visible' && t.testCategory === 'regression')).toBe(true);
    }
  });
});

describe('sample evaluation end-to-end in the isolated workspace', () => {
  for (const sample of SECURITY_SAMPLES) {
    test(`${sample.key}: vulnerable baseline fails and reference fix passes`, async () => {
      const snapshot = snapshotFor(sample);
      const attempt = { workspaceId: 'ws-placeholder', currentTask: 1, snapshot };

      const baseline = await evaluationService.evaluateTaskSubmission({
        attempt,
        taskOrder: 1,
        files: sample.initialFiles,
        findings: [],
      });
      expect(baseline.buildResults.exitCode).toBe(0);
      expect(baseline.functionalResults.passed).toBe(true);
      expect(baseline.regressionResults.passed).toBe(true);
      if (sample.hiddenChecks && sample.hiddenChecks.length > 0) {
        expect(baseline.securityCheckResults.length).toBe(sample.hiddenChecks.length);
        expect(baseline.securityCheckResults.some((c) => !c.passed)).toBe(true);
        expect(baseline.hiddenTestSummary.passed).toBe(false);
      }
      expect(baseline.totalScore).toBeLessThan(100);

      const reference = await evaluationService.evaluateTaskSubmission({
        attempt,
        taskOrder: 1,
        files: referenceFilesFor(sample),
        findings: REFERENCE_FINDINGS[sample.key] || [],
      });
      expect(reference.buildResults.exitCode).toBe(0);
      expect(reference.functionalResults.passed).toBe(true);
      expect(reference.regressionResults.passed).toBe(true);
      if (sample.hiddenChecks && sample.hiddenChecks.length > 0) {
        expect(reference.securityCheckResults.every((c) => c.passed)).toBe(true);
        expect(reference.hiddenTestSummary.passed).toBe(true);
      }
      const maxTotal = reference.criterionScores.reduce((s, c) => s + c.maxMarks, 0);
      expect(Math.abs(maxTotal - sample.marks)).toBeLessThanOrEqual(0.05);
      expect(reference.totalScore).toBeGreaterThanOrEqual(80);
      expect(reference.totalScore).toBeGreaterThan(baseline.totalScore + 15);
      expect(reference.passed).toBe(true);
      expect(reference.aiFeedback.available).toBe(false);
      expect(reference.educationalExplanation).toBeDefined();
    });
  }

  test('hidden test source and raw hidden output are not returned in evaluation results', async () => {
    const sample = SECURITY_SAMPLES.find((s) => s.key === 'security-sqli-users');
    const result = await evaluationService.evaluateTaskSubmission({
      attempt: { workspaceId: 'ws-placeholder', currentTask: 1, snapshot: snapshotFor(sample) },
      taskOrder: 1,
      files: sample.initialFiles,
      findings: [],
    });
    const raw = JSON.stringify(result);
    expect(raw).not.toContain('security.hidden.test.js');
    expect(raw).not.toContain('attacker input leaked');
    expect(raw).not.toContain('expectedRemediation');
    expect(raw).not.toContain('keywords');
  });

  test('approved command allowlist and workspace path checks stay enforced', async () => {
    const workspace = require('../dist/featureDeployment/services/workspace.service');
    await expect(workspace.runWorkspaceCommand('ws-test1234', 'rm', ['-rf', '/'], { allowedCommands: ['node'] })).rejects.toThrow(/not allowed/i);
    expect(() => secUtils.safeRelativePath('../secret.txt')).toThrow(/traversal/i);
    expect(() => secUtils.safeRelativePath('..\\secret.txt')).toThrow(/traversal/i);
    expect(secUtils.normalizeFindings([{ rootCause: 'x' }, ...Array.from({ length: 40 }, () => ({ rootCause: 'y' }))]).length).toBeLessThanOrEqual(25);
  });
});
