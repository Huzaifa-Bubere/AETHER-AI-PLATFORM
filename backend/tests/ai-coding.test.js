process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'ac-test-access-only';
process.env.JWT_REFRESH_SECRET = 'ac-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');
const JSZip = require('jszip');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const assessmentService = require('../dist/aiCoding/services/assessment.service');
const attemptService = require('../dist/aiCoding/services/attempt.service');
const evaluationService = require('../dist/aiCoding/services/evaluation.service');
const aiAssistantService = require('../dist/aiCoding/services/aiAssistant.service');
const acUtils = require('../dist/aiCoding/services/utils');
const { extractArchiveFiles } = require('../dist/featureDeployment/services/projectTemplate.service');
const { AC_DEFAULT_WEIGHTS } = require('../dist/aiCoding/constants');

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439021';
const ADMIN_ID = '507f1f77bcf86cd799439022';

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-ac@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

afterEach(() => jest.restoreAllMocks());

describe('AI Coding routes and authorization', () => {
  test('candidate routes require a candidate token', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue([]);
    const res = await request(app).get('/api/ai-coding/assessments').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: [] });
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/ai-coding/assessments').set('Authorization', adminToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/ai-coding/assessments');
    expect(anon.status).toBe(401);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(assessmentService, 'listAssessmentsAdmin').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/ai-coding/assessments').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/ai-coding/assessments').set('Authorization', userToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/admin/ai-coding/assessments');
    expect(anon.status).toBe(401);
  });

  test('start requires instructions acceptance and validates assessment id', async () => {
    const token = signInAs('user');
    const res = await request(app).post('/api/ai-coding/attempts/start').set('Authorization', token).send({ assessmentId: 'a1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/accept/i);

    const missing = await request(app).post('/api/ai-coding/attempts/start').set('Authorization', token).send({ acceptInstructions: true });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toMatch(/assessmentId/i);
  });

  test('stage submit route maps service responses and errors', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(attemptService, 'submitStage').mockResolvedValue({ stage: 1, final: false, stage2Unlocked: true });
    const res = await request(app)
      .post('/api/ai-coding/attempts/507f1f77bcf86cd799439055/stage/submit')
      .set('Authorization', token)
      .send({ files: [] });
    expect(res.status).toBe(200);
    expect(res.body.data.stage2Unlocked).toBe(true);
    expect(spy).toHaveBeenCalled();

    jest.spyOn(attemptService, 'submitStage').mockRejectedValue(Object.assign(new Error('Attempt has expired'), { statusCode: 410 }));
    const expired = await request(app)
      .post('/api/ai-coding/attempts/507f1f77bcf86cd799439055/stage/submit')
      .set('Authorization', token)
      .send({});
    expect(expired.status).toBe(410);
    expect(expired.body.success).toBe(false);
  });

  test('command restrictions are mapped to 403 on the run route', async () => {
    const token = signInAs('user');
    jest.spyOn(attemptService, 'runAttempt').mockRejectedValue(Object.assign(new Error("Command 'rm' is not allowed"), { statusCode: 403 }));
    const res = await request(app)
      .post('/api/ai-coding/attempts/507f1f77bcf86cd799439055/run')
      .set('Authorization', token)
      .send({ target: 'command', command: 'rm -rf /' });
    expect(res.status).toBe(403);
  });

  test('admin transition approval, analytics, and seed routes are wired', async () => {
    const adminToken = signInAs('admin');
    const approve = jest.spyOn(attemptService, 'approveStageTransition').mockResolvedValue({ attemptId: 'a', currentStage: 2 });
    const res = await request(app).post('/api/admin/ai-coding/attempts/507f1f77bcf86cd799439055/transition/approve').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(approve).toHaveBeenCalledWith('507f1f77bcf86cd799439055', ADMIN_ID);

    const analyticsSpy = jest.spyOn(attemptService, 'getAdminAnalytics').mockResolvedValue({ totals: { totalAttempts: 0 } });
    const analytics = await request(app).get('/api/admin/ai-coding/analytics').set('Authorization', adminToken);
    expect(analytics.status).toBe(200);
    expect(analyticsSpy).toHaveBeenCalled();

    const publishSpy = jest.spyOn(assessmentService, 'publishAssessment').mockResolvedValue({ _id: '507f1f77bcf86cd799439099', status: 'PUBLISHED' });
    const publish = await request(app).post('/api/admin/ai-coding/assessments/507f1f77bcf86cd799439099/publish').set('Authorization', adminToken);
    expect(publish.status).toBe(200);
    expect(publishSpy).toHaveBeenCalled();
  });

  test('AI assistance route maps policy rejection', async () => {
    const token = signInAs('user');
    jest.spyOn(attemptService, 'requestAiAssistance').mockRejectedValue(Object.assign(new Error('AI assistance is not enabled for this assessment.'), { statusCode: 403 }));
    const res = await request(app)
      .post('/api/ai-coding/attempts/507f1f77bcf86cd799439055/ai-assistance')
      .set('Authorization', token)
      .send({ type: 'concept', message: 'help' });
    expect(res.status).toBe(403);
  });
});

describe('candidate sanitization', () => {
  const assessment = {
    _id: 'a1',
    title: 'Demo',
    description: 'desc',
    difficulty: 'Medium',
    technologyStack: ['Node.js'],
    projectTemplateId: 't1',
    totalDuration: 90,
    totalMarks: 100,
    stage1Enabled: true,
    stage2Enabled: true,
    stage1Marks: 50,
    stage2Marks: 50,
    aiAssistancePolicy: { mode: 'concepts', maxRequests: 10, recordUsage: true },
    attemptLimit: 5,
    version: 1,
    status: 'PUBLISHED',
    testConfiguration: { hiddenTests: [{ path: 'x', content: 'secret' }] },
  };
  const stages = [
    {
      stageType: 'repair',
      enabled: true,
      title: 'Repair',
      instructions: 'Fix it',
      durationMinutes: 45,
      marks: 50,
      objectives: ['Find bugs'],
      visibleClues: ['Check the tests'],
      defects: [
        {
          defectId: 'defect-1',
          title: 'Secret defect',
          description: 'Internal description',
          expectedBehavior: 'Expected secret behavior',
          affectedFiles: ['src/a.js'],
          category: 'logic',
          marks: 10,
        },
      ],
      hiddenTests: [{ path: 'tests/hidden.test.js', content: 'assert(false)' }],
      regressionTests: [{ path: 'tests/regression.test.js', content: 'assert(true)' }],
      acceptanceCriteria: [],
      evaluationConfiguration: { criteria: [{ key: 'functionalCorrectness', label: 'Defects', maxMarks: 50 }] },
    },
    {
      stageType: 'feature',
      enabled: true,
      title: 'Feature',
      instructions: 'Add feature',
      durationMinutes: 45,
      marks: 50,
      objectives: ['Add wishlist'],
      requirements: [{ requirementId: 'req-1', title: 'Wishlist', description: 'Add items', category: 'functional', mandatory: true, validationCriteria: 'x', testIds: ['req-1'] }],
      acceptanceCriteria: ['Works'],
      hiddenTests: [{ path: 'tests/feature.hidden.test.js', content: 'assert(false)' }],
      evaluationConfiguration: { criteria: [] },
    },
  ];

  test('strips hidden tests, defect list, and expected behaviour', () => {
    const safe = assessmentService.sanitizeAssessmentForCandidate(assessment, stages);
    const raw = JSON.stringify(safe);
    expect(raw).not.toContain('Secret defect');
    expect(raw).not.toContain('Expected secret behavior');
    expect(raw).not.toContain('hidden.test.js');
    expect(raw).not.toContain('feature.hidden.test.js');
    expect(raw).not.toContain('regression.test.js');
    expect(safe.stages).toHaveLength(2);
    expect(safe.stages[0].visibleClues).toEqual(['Check the tests']);
    expect(safe.stages[0].defects).toBeUndefined();
    expect(safe.stages[1].requirements[0].title).toBe('Wishlist');
    expect(safe.stages[1].requirements[0].testIds).toBeUndefined();
    expect(safe.aiAssistancePolicy.mode).toBe('concepts');
    expect(safe.stageCount).toBe(2);
  });

  test('sanitizeStageForCandidate hides stage 1 clues/defects but keeps feature requirements', () => {
    const s1 = assessmentService.sanitizeStageForCandidate(stages[0]);
    const s2 = assessmentService.sanitizeStageForCandidate(stages[1]);
    expect(s1.defects).toBeUndefined();
    expect(s1.hiddenTests).toBeUndefined();
    expect(s1.visibleClues).toEqual(['Check the tests']);
    expect(s2.requirements).toHaveLength(1);
    expect(s2.hiddenTests).toBeUndefined();
  });
});

describe('weights and criteria normalization', () => {
  test('weights are normalized to sum to 1 and reject negatives', () => {
    const normalized = acUtils.normalizeWeights({ functionalCorrectness: 2, buildSuccess: 1, testCompletion: -5, regressionSafety: 1 }, AC_DEFAULT_WEIGHTS);
    const sum = Object.values(normalized).reduce((s, v) => s + v, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(0.001);
    expect(normalized.testCompletion).toBeGreaterThanOrEqual(0);
    expect(Math.abs(normalized.functionalCorrectness - 0.5)).toBeLessThan(0.001);
  });

  test('empty weights fall back to default distribution', () => {
    const normalized = acUtils.normalizeWeights({}, AC_DEFAULT_WEIGHTS);
    const sum = Object.values(normalized).reduce((s, v) => s + v, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(0.001);
  });

  test('stage criteria must equal stage marks', () => {
    expect(() => assessmentService.normalizeStageCriteria([{ key: 'a', maxMarks: 20 }], 50, 'repair')).toThrow(/must equal stage marks/i);
    const ok = assessmentService.normalizeStageCriteria([{ key: 'a', maxMarks: 30 }, { key: 'b', maxMarks: 20 }], 50, 'repair');
    expect(ok.reduce((s, c) => s + c.maxMarks, 0)).toBe(50);
    expect(() => assessmentService.normalizeStageCriteria([{ key: 'a', maxMarks: 50 }, { key: 'a', maxMarks: 0 }], 50, 'repair')).toThrow(/duplicate/i);
  });

  test('default criteria scale to the stage marks', () => {
    const s1 = assessmentService.defaultCriteriaForStage('repair', 80);
    const s2 = assessmentService.defaultCriteriaForStage('feature', 50);
    expect(s1.reduce((s, c) => s + c.maxMarks, 0)).toBe(80);
    expect(s2.reduce((s, c) => s + c.maxMarks, 0)).toBe(50);
  });
});

describe('evaluation logic', () => {
  test('parseMarkers reads PASS/FAIL marker lines', () => {
    const markers = evaluationService.parseMarkers('noise\nPASS defect-1\nFAIL req-2 - wrong output\nPASS req-1 - ok\n');
    expect(markers).toEqual([
      { status: 'PASS', id: 'defect-1', message: '' },
      { status: 'FAIL', id: 'req-2', message: 'wrong output' },
      { status: 'PASS', id: 'req-1', message: 'ok' },
    ]);
  });

  test('defect results use per-defect markers with fallback', () => {
    const defects = [
      { defectId: 'defect-1', title: 'One', category: 'logic', marks: 10, hiddenTestIds: ['defect-1'] },
      { defectId: 'defect-2', title: 'Two', category: 'incorrect_api_response', marks: 10, hiddenTestIds: ['defect-2'] },
    ];
    const markerMap = new Map([['defect-1', { status: 'PASS', id: 'defect-1', message: '' }], ['defect-2', { status: 'FAIL', id: 'defect-2', message: 'bad' }]]);
    const results = evaluationService.computeDefectResults(defects, markerMap, true);
    expect(results.map((r) => r.passed)).toEqual([true, false]);
    expect(results[1].detail).toMatch(/bad/);

    const fallback = evaluationService.computeDefectResults([{ defectId: 'defect-3', title: 'Three', marks: 5 }], new Map(), false);
    expect(fallback[0].passed).toBe(false);
  });

  test('criterion scoring excludes non-applicable API/DB checks and keeps the stage total', () => {
    const criteria = [
      { key: 'functionalCorrectness', label: 'Defects', maxMarks: 30 },
      { key: 'buildSuccess', label: 'Build', maxMarks: 10 },
      { key: 'apiBehavior', label: 'API', maxMarks: 10 },
      { key: 'databaseBehavior', label: 'DB', maxMarks: 10 },
      { key: 'testCompletion', label: 'Tests', maxMarks: 15 },
      { key: 'regressionSafety', label: 'Regression', maxMarks: 15 },
      { key: 'codeQuality', label: 'Quality', maxMarks: 5 },
      { key: 'requirementCoverage', label: 'Coverage', maxMarks: 5 },
    ];
    const defectResults = [
      { defectId: 'defect-1', title: 'Calc bug', category: 'calculation', marks: 10, passed: true, affectedFiles: ['src/calc.js'] },
      { defectId: 'defect-2', title: 'Validation bug', category: 'validation', marks: 10, passed: false, affectedFiles: ['src/calc.js'] },
    ];
    const scores = evaluationService.computeStageCriteria(criteria, 100, {
      stageType: 'repair',
      defects: [],
      defectResults,
      requirementResults: [],
      markers: [{ status: 'PASS', id: 'defect-1', message: '' }, { status: 'FAIL', id: 'defect-2', message: '' }],
      hiddenConfigured: true,
      hiddenPassed: false,
      visiblePassed: true,
      buildPassed: true,
      regressionPassed: true,
      preservedDefectsPassed: true,
      staticQualityScore: 80,
      changedPaths: ['src/calc.js'],
      templateFiles: [],
    });
    const keys = scores.map((s) => s.key);
    expect(keys).not.toContain('databaseBehavior');
    expect(keys).toContain('apiBehavior'); // validation category maps to API/validation checks
    expect(keys).not.toContain('databaseBehavior');
    const maxTotal = scores.reduce((s, c) => s + c.maxMarks, 0);
    expect(Math.abs(maxTotal - 100)).toBeLessThanOrEqual(0.01);
    const byKey = Object.fromEntries(scores.map((c) => [c.key, c]));
    expect(byKey.buildSuccess.earned).toBe(byKey.buildSuccess.maxMarks);
    expect(byKey.functionalCorrectness.ratio).toBe(0.5);
    expect(byKey.regressionSafety.ratio).toBe(1);
    expect(byKey.codeQuality.ratio).toBe(0.8);
  });

  test('build failure earns zero for build and is reflected in feedback', () => {
    const scores = evaluationService.computeStageCriteria(
      [{ key: 'functionalCorrectness', label: 'Defects', maxMarks: 30 }, { key: 'buildSuccess', label: 'Build', maxMarks: 10 }],
      50,
      {
        stageType: 'repair',
        defects: [],
        defectResults: [{ defectId: 'd1', category: 'logic', marks: 5, passed: false }],
        requirementResults: [],
        markers: [],
        hiddenConfigured: false,
        hiddenPassed: false,
        visiblePassed: false,
        buildPassed: false,
        regressionPassed: false,
        preservedDefectsPassed: true,
        staticQualityScore: 0,
        changedPaths: [],
        templateFiles: [],
      },
    );
    const byKey = Object.fromEntries(scores.map((c) => [c.key, c]));
    expect(byKey.buildSuccess.earned).toBe(0);
    expect(scores.reduce((s, c) => s + c.maxMarks, 0)).toBe(50);
    const feedback = evaluationService.buildDeterministicFeedback('repair', {
      defectResults: [{ passed: false, title: 'Broken calc' }],
      buildPassed: false,
      visiblePassed: false,
      hiddenPassed: false,
      regressionPassed: false,
    });
    expect(feedback.weaknesses.join(' ')).toMatch(/does not build/i);
    expect(feedback.improvementSuggestions.length).toBeGreaterThan(0);
  });

  test('stage 2 distinctions identify unrepaired, template-original, and newly introduced defects', () => {
    const templateFiles = [
      { path: 'src/a.js', content: 'broken' },
      { path: 'src/b.js', content: 'broken' },
      { path: 'src/c.js', content: 'broken' },
    ];
    const stage1Files = [
      { path: 'src/a.js', content: 'fixed' },
      { path: 'src/b.js', content: 'broken' },
      { path: 'src/c.js', content: 'broken' },
    ];
    const stage2Files = [
      { path: 'src/a.js', content: 'regressed' },
      { path: 'src/b.js', content: 'changed' },
      { path: 'src/c.js', content: 'broken' },
    ];
    const defects = [
      { defectId: 'defect-1', title: 'Regressed defect', affectedFiles: ['src/a.js'], hiddenTestIds: ['defect-1'] },
      { defectId: 'defect-2', title: 'Never repaired', affectedFiles: ['src/b.js'], hiddenTestIds: ['defect-2'] },
      { defectId: 'defect-3', title: 'Unaddressed template bug', affectedFiles: ['src/c.js'], hiddenTestIds: ['defect-3'] },
    ];
    const stage1DefectResults = [
      { defectId: 'defect-1', passed: true },
      { defectId: 'defect-2', passed: false },
      { defectId: 'defect-3', passed: false },
    ];
    const markers = new Map([['defect-1', { status: 'FAIL', id: 'defect-1', message: 'regressed' }]]);
    const dist = evaluationService.computeDistinctions({
      defects,
      stage1DefectResults,
      stage2DefectMarkers: markers,
      stage2MarkerFallbackPassed: false,
      templateFiles,
      stage1Files,
      stage2Files,
      stage1BuildPassed: true,
      stage2BuildPassed: false,
      stage2RegressionPassed: false,
    });
    expect(dist.unrepairedDefects.map((d) => d.defectId)).toEqual(['defect-2', 'defect-3']);
    expect(dist.newlyIntroducedDefects.map((d) => d.defectId)).toEqual(['defect-1']);
    expect(dist.originalTemplateProblems.map((d) => d.defectId)).toEqual(['defect-2', 'defect-3']);
    expect(dist.stage2IntroducedErrors.length).toBeGreaterThanOrEqual(2);
    expect(dist.stage2ChangedFiles.sort()).toEqual(['src/a.js', 'src/b.js']);
  });
});

describe('AI assistance policy gate', () => {
  test('none policy blocks all assistance', () => {
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'none' }, 'concept')).toThrow(/not enabled/i);
  });

  test('policy restricts assistance types', () => {
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'concepts' }, 'concept')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'concepts' }, 'code_review')).toThrow(/not allowed/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'error_explanation' }, 'error_explanation')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'error_explanation' }, 'concept')).toThrow(/not allowed/i);
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'code_review' }, 'code_review')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'full' }, 'edge_cases')).not.toThrow();
    expect(() => aiAssistantService.assertAiPolicyAllows({ mode: 'full' }, 'unknown_type')).toThrow(/unsupported/i);
  });

  test('startAttempt refuses to provision without accepted instructions', async () => {
    await expect(attemptService.startAttempt('u1', { assessmentId: 'a1' })).rejects.toThrow(/accept/i);
  });
});

describe('stage evaluation end-to-end with the isolated workspace', () => {
  const workspace = require('../dist/featureDeployment/services/workspace.service');

  function miniAttempt() {
    const criteria = [
      { key: 'functionalCorrectness', label: 'Defects repaired', maxMarks: 20 },
      { key: 'buildSuccess', label: 'Build', maxMarks: 10 },
      { key: 'testCompletion', label: 'Tests', maxMarks: 20 },
    ];
    return {
      workspaceId: 'ws-eval-placeholder',
      currentStage: 1,
      snapshot: {
        assessment: {
          title: 'Mini project',
          stages: [
            { stageType: 'repair', title: 'Repair', marks: 50, durationMinutes: 30 },
            { stageType: 'feature', title: 'Feature', marks: 50, durationMinutes: 30 },
          ],
          aiFeedbackEnabled: false,
          aiAssistancePolicy: { mode: 'none', maxRequests: 0, recordUsage: true },
        },
        template: {
          files: [{ path: 'src/a.js', content: 'module.exports = { add: (a, b) => a - b };' }],
          buildCommand: 'node src/a.js',
          testCommand: 'node tests/visible.js',
          allowedCommands: ['node'],
        },
        evaluationSecrets: {
          stage1: {
            marks: 50,
            buildCommand: 'node src/a.js',
            testCommand: 'node tests/visible.js',
            hiddenTestCommand: 'node tests/repair.hidden.js',
            regressionTestCommand: 'node tests/regression.js',
            hiddenTests: [{
              path: 'tests/repair.hidden.js',
              content: "const assert = require('assert'); const m = require('../src/a'); try { assert.equal(m.add(2, 3), 5); console.log('PASS defect-1'); } catch (e) { console.log('FAIL defect-1 - ' + e.message); process.exit(1); }",
            }],
            regressionTests: [{
              path: 'tests/regression.js',
              content: "const assert = require('assert'); assert.equal(require('../src/a').add(1, 1), 2); console.log('regression ok');",
            }],
            defects: [{ defectId: 'defect-1', title: 'Subtraction instead of addition', category: 'calculation', affectedFiles: ['src/a.js'], hiddenTestIds: ['defect-1'], marks: 20 }],
            requirements: [],
            evaluationConfiguration: { criteria, passingPercentage: 50, aiFeedbackEnabled: false },
          },
          stage2: {
            marks: 50,
            buildCommand: 'node src/a.js',
            testCommand: 'node tests/visible.js',
            hiddenTestCommand: 'node tests/feature.hidden.js',
            regressionTestCommand: 'node tests/regression.js',
            hiddenTests: [{
              path: 'tests/feature.hidden.js',
              content: "const assert = require('assert'); const m = require('../src/a'); try { assert.equal(m.multiply(3, 4), 12); console.log('PASS req-1'); } catch (e) { console.log('FAIL req-1 - ' + e.message); process.exit(1); }",
            }],
            regressionTests: [{
              path: 'tests/regression.js',
              content: "const assert = require('assert'); assert.equal(require('../src/a').add(1, 1), 2); console.log('regression ok');",
            }],
            defects: [],
            requirements: [{ requirementId: 'req-1', title: 'Add multiply', category: 'functional', mandatory: true, weight: 1, testIds: ['req-1'] }],
            evaluationConfiguration: {
              criteria: [
                { key: 'functionalCorrectness', label: 'Feature', maxMarks: 20 },
                { key: 'buildSuccess', label: 'Build', maxMarks: 10 },
                { key: 'testCompletion', label: 'Tests', maxMarks: 10 },
                { key: 'regressionSafety', label: 'Regression', maxMarks: 10 },
              ],
              passingPercentage: 50,
              aiFeedbackEnabled: false,
            },
          },
        },
      },
    };
  }

  const visibleTest = { path: 'tests/visible.js', content: "const assert = require('assert'); assert.equal(require('../src/a').add(2, 2), 4); console.log('visible ok');" };

  test('repaired project passes hidden defect marker and scores the stage', async () => {
    const attempt = miniAttempt();
    const files = [
      { path: 'src/a.js', content: 'module.exports = { add: (a, b) => a + b };' },
      visibleTest,
    ];
    const result = await evaluationService.evaluateStageSubmission({ attempt, stageNumber: 1, stageType: 'repair', files });
    expect(result.buildResults.exitCode).toBe(0);
    expect(result.visibleTestResults.exitCode).toBe(0);
    expect(result.hiddenTestResults.passed).toBe(true);
    expect(result.defectResults[0].passed).toBe(true);
    expect(result.regressionResults.passed).toBe(true);
    expect(result.maxMarks).toBe(50);
    const maxTotal = result.criterionScores.reduce((s, c) => s + c.maxMarks, 0);
    expect(Math.abs(maxTotal - 50)).toBeLessThanOrEqual(0.01);
    expect(result.totalScore).toBeGreaterThan(40);
    expect(result.passed).toBe(true);
    // Hidden test files must not remain in candidate workspace files.
    expect(files.some((f) => f.path === 'tests/repair.hidden.js')).toBe(false);
  });

  test('unrepaired defect fails functional criteria even when build succeeds', async () => {
    const attempt = miniAttempt();
    const files = [
      { path: 'src/a.js', content: 'module.exports = { add: (a, b) => a - b };' },
      visibleTest,
    ];
    const result = await evaluationService.evaluateStageSubmission({ attempt, stageNumber: 1, stageType: 'repair', files });
    expect(result.buildResults.exitCode).toBe(0);
    expect(result.defectResults[0].passed).toBe(false);
    const functional = result.criterionScores.find((c) => c.key === 'functionalCorrectness');
    expect(functional.earned).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.feedback.weaknesses.join(' ')).toMatch(/defect/i);
  });

  test('stage 2 keeps stage 1 repairs and flags regressions introduced in stage 2', async () => {
    const attempt = miniAttempt();
    const stage1Files = [
      { path: 'src/a.js', content: 'module.exports = { add: (a, b) => a + b, multiply: (a, b) => a * b };' },
      visibleTest,
    ];
    const previousStageEvaluation = { buildResults: { exitCode: 0 }, defectResults: [{ defectId: 'defect-1', passed: true }] };
    const ok = await evaluationService.evaluateStageSubmission({
      attempt, stageNumber: 2, stageType: 'feature', files: stage1Files, previousStageEvaluation, previousStageFiles: stage1Files,
    });
    expect(ok.acceptanceResults[0].passed).toBe(true);
    expect(ok.regressionResults.preservedStage1Defects).toBe(true);
    expect(ok.regressionResults.passed).toBe(true);
    expect(ok.distinctions.newlyIntroducedDefects).toEqual([]);

    const regressedFiles = [
      { path: 'src/a.js', content: 'module.exports = { add: (a, b) => a - b, multiply: (a, b) => a * b };' },
      visibleTest,
    ];
    const regressed = await evaluationService.evaluateStageSubmission({
      attempt, stageNumber: 2, stageType: 'feature', files: regressedFiles, previousStageEvaluation, previousStageFiles: stage1Files,
    });
    expect(regressed.regressionResults.preservedStage1Defects).toBe(false);
    expect(regressed.regressionResults.passed).toBe(false);
    expect(regressed.distinctions.newlyIntroducedDefects.map((d) => d.defectId)).toEqual(['defect-1']);
  });
});

describe('sample assessment data', () => {
  const { SAMPLE_SAMPLES, sampleTemplate, sampleAssessment } = require('../dist/aiCoding/seed/sampleProjects');

  test('twelve editable samples cover Easy, Medium, and Hard', () => {
    expect(SAMPLE_SAMPLES).toHaveLength(12);
    const counts = SAMPLE_SAMPLES.reduce((acc, s) => ({ ...acc, [s.difficulty]: (acc[s.difficulty] || 0) + 1 }), {});
    expect(counts).toEqual({ Easy: 4, Medium: 4, Hard: 4 });
  });

  test('sample stages reference matching marker ids and test commands', () => {
    for (const sample of SAMPLE_SAMPLES) {
      const template = sampleTemplate(sample);
      const payload = sampleAssessment(sample, template);
      const paths = template.files.map((f) => f.path);
      expect(paths).toContain('src/server.js');
      expect(paths).toContain('tests/run.js');
      expect(paths).toContain('README.md');
      for (const d of sample.defects) {
        expect(sample.repairChecks).toContain(`check('${d.defectId}'`);
        expect(sample.repairIds).toContain(d.defectId);
        expect(payload.stage1.defects.map((x) => x.defectId)).toContain(d.defectId);
      }
      for (const r of sample.requirements) {
        expect(sample.featureChecks).toContain(`check('${r.id}'`);
        expect(sample.featureIds).toContain(r.id);
        expect(payload.stage2.requirements.map((x) => x.requirementId)).toContain(r.id);
      }
      expect(payload.testConfiguration.stage1.hiddenTestCommand).toBe('node tests/repair.hidden.test.js');
      expect(payload.testConfiguration.stage2.hiddenTestCommand).toBe('node tests/feature.hidden.test.js');
      expect(payload.stage1.hiddenTests[0].path).toBe('tests/repair.hidden.test.js');
      expect(payload.stage2.hiddenTests[0].path).toBe('tests/feature.hidden.test.js');
    }
  });
});

describe('workspace and archive security', () => {
  test('path traversal, absolute paths, and backslashes are neutralised or rejected', () => {
    expect(() => acUtils.safeRelativePath('../secret.txt')).toThrow(/traversal/i);
    expect(() => acUtils.safeRelativePath('src/../../secret.txt')).toThrow(/traversal/i);
    expect(() => acUtils.safeRelativePath('..\\secret.txt')).toThrow(/traversal/i);
    expect(acUtils.safeRelativePath('/etc/passwd')).toBe('etc/passwd');
    expect(acUtils.safeRelativePath('src/index.js')).toBe('src/index.js');
  });

  test('unsafe ZIP archive entries are rejected before extraction', async () => {
    const zip = new JSZip();
    zip.file('../evil.txt', 'bad');
    zip.file('src/index.js', 'ok');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    await expect(extractArchiveFiles(buffer)).rejects.toThrow(/unsafe|traversal/i);

    const binaryZip = new JSZip();
    binaryZip.file('src/a.js', Buffer.from([0, 1, 2, 3]));
    const binaryBuffer = await binaryZip.generateAsync({ type: 'nodebuffer' });
    await expect(extractArchiveFiles(binaryBuffer)).rejects.toThrow(/binary/i);
  });

  test('approved commands allowlist rejects unknown commands before execution', async () => {
    const workspace = require('../dist/featureDeployment/services/workspace.service');
    await expect(workspace.runWorkspaceCommand('ws-test1234', 'rm', ['-rf', '/'], { allowedCommands: ['npm', 'node'] }))
      .rejects.toThrow(/not allowed/i);
  });
});
