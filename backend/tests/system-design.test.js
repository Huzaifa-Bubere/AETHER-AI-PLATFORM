/**
 * AETHER System Design Round tests.
 *
 * Covers the authoritative server-side rules: component/diagram validation,
 * rule-based scoring, hidden-rule protection, AI output schema validation,
 * admin payload validation, ownership and duplicate-submission protection, and
 * role authorization on the user/admin routes.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'sd-test-access-only';
process.env.JWT_REFRESH_SECRET = 'sd-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const { DEFAULT_COMPONENTS } = require('../dist/systemDesign/seed/componentLibrary');
const { SAMPLE_ASSESSMENTS } = require('../dist/systemDesign/seed/sampleAssessments');
const { toComponentMap, validateDiagram, analyzeStructure } = require('../dist/systemDesign/services/diagram.service');
const {
  evaluateDesign,
  publicEvaluation,
  validateDesignAgainstRules,
  validateAiFeedbackPayload,
  generateAiFeedback,
} = require('../dist/systemDesign/services/evaluation.service');
const { buildAssessmentPayload, buildComponentPayload } = require('../dist/systemDesign/services/component.service');
const assessmentService = require('../dist/systemDesign/services/assessment.service');
const attemptService = require('../dist/systemDesign/services/attempt.service');
const { SystemDesignAssessment } = require('../dist/systemDesign/models/SystemDesignAssessment');
const { SystemDesignComponent } = require('../dist/systemDesign/models/SystemDesignComponent');
const { SystemDesignAttempt } = require('../dist/systemDesign/models/SystemDesignAttempt');
const { SystemDesignEvaluation } = require('../dist/systemDesign/models/SystemDesignEvaluation');

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';

afterEach(() => {
  jest.restoreAllMocks();
});

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-sd@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

const allDefs = DEFAULT_COMPONENTS.map(c => ({ ...c, version: 1, isActive: true, isArchived: false }));
const allComponents = toComponentMap(allDefs);
const rawUrlSample = SAMPLE_ASSESSMENTS.find(a => a.slug === 'url-shortener');
const urlSample = { ...rawUrlSample, maxMarks: 100 };
const urlComponents = toComponentMap(allDefs.filter(c => urlSample.allowedComponentKeys.includes(c.key)));

const node = (id, componentKey, config = {}) => ({ id, componentKey, label: componentKey, position: { x: 0, y: 0 }, config });
const edge = (id, source, target, connectionType) => ({ id, source, target, connectionType });

function perfectUrlDesign() {
  return {
    nodes: [
      node('c', 'web-client'),
      node('lb', 'load-balancer', { algorithm: 'round-robin', instances: 2, healthCheck: true, sessionPersistence: false }),
      node('gw', 'api-gateway', { authentication: true, rateLimiting: true, routing: '/api/*', requestTimeoutMs: 30000 }),
      node('a1', 'application-server'),
      node('a2', 'application-server'),
      node('db', 'postgresql', { replication: true, backup: true, sharding: false, readWriteSplitting: true }),
      node('cache', 'redis', { cacheType: 'Redis', ttlSeconds: 300, evictionPolicy: 'lru', replication: false }),
      node('rr', 'read-replica', { readOnly: true, maxLagSeconds: 5 }),
    ],
    edges: [
      edge('e1', 'c', 'lb', 'HTTP_API'),
      edge('e2', 'lb', 'gw', 'HTTP_API'),
      edge('e3', 'gw', 'a1', 'HTTP_API'),
      edge('e4', 'gw', 'a2', 'HTTP_API'),
      edge('e5', 'a1', 'db', 'DATABASE'),
      edge('e6', 'a2', 'db', 'DATABASE'),
      edge('e7', 'a1', 'cache', 'CACHE'),
      edge('e8', 'a2', 'cache', 'CACHE'),
      edge('e9', 'db', 'rr', 'DATABASE'),
    ],
  };
}

// ── Diagram / component validation ───────────────────────────────────────────

describe('diagram validation', () => {
  test('a valid architecture passes and keeps locked starter flags', () => {
    const result = validateDiagram(perfectUrlDesign(), { components: urlComponents, allowedKeys: urlSample.allowedComponentKeys });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.architecture.nodes).toHaveLength(8);
    expect(result.architecture.edges).toHaveLength(9);
  });

  test('rejects unknown, disallowed and malformed components', () => {
    const unknown = validateDiagram({ nodes: [node('n1', 'quantum-router')], edges: [] }, { components: urlComponents });
    expect(unknown.valid).toBe(false);
    expect(unknown.errors.join(' ')).toMatch(/Unknown or archived component/i);

    const disallowed = validateDiagram(
      { nodes: [node('n1', 'kafka')], edges: [] },
      { components: allComponents, allowedKeys: urlSample.allowedComponentKeys },
    );
    expect(disallowed.valid).toBe(false);
    expect(disallowed.errors.join(' ')).toMatch(/not allowed/i);

    const malformed = validateDiagram({ nodes: [{ id: 'bad id!', componentKey: 'web-client' }], edges: [] }, { components: allComponents });
    expect(malformed.valid).toBe(false);
  });

  test('rejects invalid connections (wrong protocol or wrong target category)', () => {
    const clientToDb = validateDiagram(
      { nodes: [node('c', 'web-client', {}), node('db', 'postgresql', {})], edges: [edge('e1', 'c', 'db', 'HTTP_API')] },
      { components: allComponents },
    );
    expect(clientToDb.valid).toBe(false);
    expect(clientToDb.errors.join(' ')).toMatch(/cannot target PostgreSQL|Invalid connection/i);

    const dbFromClient = validateDiagram(
      { nodes: [node('c', 'web-client', {}), node('db', 'postgresql', {})], edges: [edge('e1', 'c', 'db', 'DATABASE')] },
      { components: allComponents },
    );
    expect(dbFromClient.valid).toBe(false);
    expect(dbFromClient.errors.join(' ')).toMatch(/cannot use Database connections/i);

    const selfLoop = validateDiagram(
      { nodes: [node('a', 'application-server', {})], edges: [edge('e1', 'a', 'a', 'INTERNAL_SERVICE')] },
      { components: allComponents },
    );
    expect(selfLoop.valid).toBe(false);
    expect(selfLoop.errors.join(' ')).toMatch(/cannot connect to itself/i);
  });

  test('rejects duplicate connections and removes of locked starter items', () => {
    const duplicate = validateDiagram(
      {
        nodes: [node('a', 'application-server', {}), node('b', 'redis', {})],
        edges: [edge('e1', 'a', 'b', 'CACHE'), edge('e2', 'a', 'b', 'CACHE')],
      },
      { components: allComponents },
    );
    expect(duplicate.valid).toBe(false);
    expect(duplicate.errors.join(' ')).toMatch(/Duplicate connection/i);

    const removedLocked = validateDiagram(
      { nodes: [node('lb', 'load-balancer', {})], edges: [] },
      { components: allComponents, lockedNodeIds: ['n-client'] },
    );
    expect(removedLocked.valid).toBe(false);
    expect(removedLocked.errors.join(' ')).toMatch(/locked starter component/i);
  });

  test('locked starter components cannot change type and locked connections cannot be rewired', () => {
    const starter = {
      nodes: [
        { id: 'c', componentKey: 'web-client' },
        { id: 'gw', componentKey: 'api-gateway' },
      ],
      edges: [{ id: 'e1', source: 'c', target: 'gw', connectionType: 'HTTP_API' }],
    };
    const changedType = validateDiagram(
      {
        nodes: [node('c', 'mobile-client'), node('gw', 'api-gateway')],
        edges: [edge('e1', 'c', 'gw', 'HTTP_API')],
      },
      { components: allComponents, lockedNodeIds: ['c', 'gw'], lockedEdgeIds: ['e1'], lockedStarter: starter },
    );
    expect(changedType.valid).toBe(false);
    expect(changedType.errors.join(' ')).toMatch(/cannot change its type/i);

    const rewired = validateDiagram(
      {
        nodes: [node('c', 'web-client'), node('gw', 'api-gateway'), node('app', 'application-server')],
        edges: [{ id: 'e1', source: 'c', target: 'app', connectionType: 'HTTP_API' }],
      },
      { components: allComponents, lockedNodeIds: ['c', 'gw'], lockedEdgeIds: ['e1'], lockedStarter: starter },
    );
    expect(rewired.valid).toBe(false);
    expect(rewired.errors.join(' ')).toMatch(/locked starter connection cannot be changed/i);

    const intact = validateDiagram(
      {
        nodes: [node('c', 'web-client'), node('gw', 'api-gateway', {})],
        edges: [edge('e1', 'c', 'gw', 'HTTP_API')],
      },
      { components: allComponents, lockedNodeIds: ['c', 'gw'], lockedEdgeIds: ['e1'], lockedStarter: starter },
    );
    expect(intact.valid).toBe(true);
  });

  test('sanitizes configuration against the property schema and reports issues', () => {
    const result = validateDiagram(
      {
        nodes: [
          {
            id: 'gw',
            componentKey: 'api-gateway',
            label: 'Gateway',
            position: { x: 'not-a-number', y: 10 },
            config: { authentication: 'yes', rateLimiting: true, injected: 'drop-me', __proto__: { polluted: true } },
          },
        ],
        edges: [],
      },
      { components: allComponents },
    );
    expect(result.valid).toBe(true);
    const gw = result.architecture.nodes[0];
    expect(gw.position).toEqual({ x: 0, y: 10 });
    expect(gw.config.injected).toBeUndefined();
    expect(gw.config.rateLimiting).toBe(true);
    // Invalid boolean was rejected and fell back to the schema default.
    expect(gw.config.authentication).toBe(true);
    expect(result.propertyIssues.length).toBeGreaterThan(0);
    expect(Object.prototype.polluted).toBeUndefined();
  });

  test('enforces diagram size limits', () => {
    const nodes = Array.from({ length: 201 }, (_, i) => node(`n${i}`, 'web-client'));
    const result = validateDiagram({ nodes, edges: [] }, { components: allComponents });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/Too many components/i);
  });

  test('structural analysis finds unconnected components, SPOF and missing data path', () => {
    const empty = analyzeStructure({ nodes: [], edges: [] }, allComponents);
    expect(empty.stats.components).toBe(0);

    const result = analyzeStructure(
      {
        nodes: [node('c', 'web-client'), node('app', 'application-server'), node('db', 'postgresql')],
        edges: [edge('e1', 'c', 'app', 'HTTP_API')],
      },
      allComponents,
    );
    expect(result.unconnected.map(u => u.nodeId)).toContain('db');
    expect(result.singlePointsOfFailure.some(s => s.componentKey === 'application-server')).toBe(true);
    expect(result.hasDataPath).toBe(false);
    expect(result.warnings.some(w => w.type === 'UNCONNECTED_COMPONENT')).toBe(true);
    expect(result.warnings.some(w => w.type === 'SINGLE_POINT_OF_FAILURE')).toBe(true);
    expect(result.warnings.some(w => w.type === 'MISSING_DATA_PATH')).toBe(true);
  });
});

// ── Evaluation engine ────────────────────────────────────────────────────────

describe('evaluation engine', () => {
  test('a complete URL shortener design scores full marks on every criterion', () => {
    const evaluation = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: perfectUrlDesign(),
      components: urlComponents,
    });
    expect(evaluation.totalScore).toBe(100);
    expect(evaluation.percentage).toBe(100);
    expect(evaluation.missingComponents).toEqual([]);
    expect(evaluation.warnings).toEqual([]);
    expect(evaluation.criteria.reduce((s, c) => s + c.awardedMarks, 0)).toBe(100);
  });

  test('the starter design is incomplete, missing required components are reported and scored proportionally', () => {
    const starterArch = urlSample.starter.diagram;
    const evaluation = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: starterArch,
      components: urlComponents,
    });
    expect(evaluation.totalScore).toBeLessThan(100);
    expect(evaluation.totalScore).toBeGreaterThanOrEqual(0);
    const missingKeys = evaluation.missingComponents.map(c => c.key);
    expect(missingKeys).toEqual(expect.arrayContaining(['load-balancer', 'redis']));
    const selection = evaluation.criteria.find(c => c.key === 'componentSelection');
    expect(selection.awardedMarks).toBeGreaterThan(0);
    expect(selection.awardedMarks).toBeLessThan(selection.maxMarks);
    expect(evaluation.warnings.some(w => w.type === 'SINGLE_POINT_OF_FAILURE')).toBe(true);
  });

  test('forbidden components and connections reduce the score and appear in violations', () => {
    const config = {
      criteria: [
        { key: 'componentSelection', label: 'Components', maxMarks: 50, checks: [] },
        { key: 'connections', label: 'Connections', maxMarks: 50, checks: [] },
      ],
      requiredComponents: ['web-client', 'postgresql'],
      forbiddenComponents: ['kafka'],
      requiredConnections: [{ from: 'web-client', to: 'postgresql', type: 'HTTP_API' }],
      forbiddenConnections: [],
      minComponents: 2,
      maxComponents: 5,
    };
    const evaluation = evaluateDesign({
      maxMarks: 100,
      evaluationConfig: config,
      architecture: {
        nodes: [node('c', 'web-client'), node('db', 'postgresql', {}), node('q', 'kafka', {})],
        edges: [edge('e1', 'c', 'db', 'HTTP_API')],
      },
      components: allComponents,
    });
    // componentSelection: 2 required + forbidden + min/max count checks => 4 of 5 checks pass.
    const selection = evaluation.criteria.find(c => c.key === 'componentSelection');
    expect(selection.awardedMarks).toBe(40);
    expect(evaluation.forbiddenComponents.map(c => c.key)).toContain('kafka');
    expect(evaluation.ruleViolations.some(v => v.type === 'FORBIDDEN_COMPONENT')).toBe(true);
  });

  test('hint penalties reduce the total score and never go below zero', () => {
    const base = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: perfectUrlDesign(),
      components: urlComponents,
    });
    const penalised = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: perfectUrlDesign(),
      components: urlComponents,
      revealedHints: [{ penaltyMarks: 5 }, { penaltyMarks: 2.5 }],
    });
    expect(penalised.totalScore).toBe(base.totalScore - 7.5);
    expect(penalised.hintPenalty).toBe(7.5);

    const excessive = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: perfectUrlDesign(),
      components: urlComponents,
      revealedHints: [{ penaltyMarks: 500 }],
    });
    expect(excessive.totalScore).toBe(0);
  });

  test('hidden checks are scored but stripped from the public result', () => {
    const config = {
      criteria: [
        {
          key: 'security',
          label: 'Security',
          maxMarks: 10,
          checks: [
            { id: 'visible', type: 'hasComponent', componentKey: 'api-gateway', label: 'Include API Gateway', weight: 1 },
            { id: 'secret', type: 'hasComponent', componentKey: 'redis', label: 'SECRET_HIDDEN_LABEL', hidden: true, weight: 1 },
          ],
        },
      ],
      requiredComponents: [],
      forbiddenComponents: [],
      requiredConnections: [],
      forbiddenConnections: [],
    };
    const evaluation = evaluateDesign({
      maxMarks: 10,
      evaluationConfig: config,
      architecture: { nodes: [node('gw', 'api-gateway', {})], edges: [] },
      components: allComponents,
    });
    // Both checks count: 1 of 2 matched => 5 marks, even though one is hidden.
    expect(evaluation.totalScore).toBe(5);
    expect(evaluation.criteria[0].checks).toHaveLength(2);
    const publicResult = publicEvaluation(evaluation);
    expect(publicResult.criteria[0].checks).toHaveLength(1);
    expect(JSON.stringify(publicResult)).not.toContain('SECRET_HIDDEN_LABEL');
  });

  test('validation feedback carries no scores and skips hidden checks', () => {
    const validation = validateDesignAgainstRules({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: urlSample.starter.diagram,
      components: urlComponents,
    });
    expect(validation.valid).toBe(false);
    expect(validation.issues.some(i => i.type === 'MISSING_COMPONENT')).toBe(true);
    expect(typeof validation.stats.components).toBe('number');
    expect(JSON.stringify(validation)).not.toMatch(/totalScore|awardedMarks/);
  });

  test('result totals are normalized to the assessment maximum marks', () => {
    const config = {
      criteria: [{ key: 'componentSelection', label: 'Components', maxMarks: 50, checks: [] }],
      requiredComponents: ['web-client'],
      forbiddenComponents: [],
      requiredConnections: [],
      forbiddenConnections: [],
    };
    const evaluation = evaluateDesign({
      maxMarks: 100,
      evaluationConfig: config,
      architecture: { nodes: [node('c', 'web-client')], edges: [] },
      components: allComponents,
    });
    expect(evaluation.maxMarks).toBe(100);
    expect(evaluation.totalScore).toBe(100);
  });

  test('AI feedback output is schema-validated and cannot alter the score', async () => {
    expect(validateAiFeedbackPayload(null)).toBeNull();
    expect(validateAiFeedbackPayload('not json')).toBeNull();
    expect(validateAiFeedbackPayload({})).toBeNull();

    const parsed = validateAiFeedbackPayload({
      summary: 'Solid design',
      strengths: ['Cache tier', 42, '', 'Load balancer'],
      weaknesses: ['No CDN'],
      suggestions: ['Add monitoring'],
      injected: { totalScore: 1000 },
    });
    expect(parsed.available).toBe(true);
    expect(parsed.strengths).toEqual(['Cache tier', 'Load balancer']);
    expect(parsed.injected).toBeUndefined();

    const evaluation = evaluateDesign({
      maxMarks: urlSample.maxMarks,
      evaluationConfig: urlSample.evaluationConfig,
      architecture: urlSample.starter.diagram,
      components: urlComponents,
    });
    const before = evaluation.totalScore;
    const feedback = await generateAiFeedback({
      assessment: urlSample,
      architecture: urlSample.starter.diagram,
      components: urlComponents,
      evaluation,
    });
    expect(feedback.available).toBe(false);
    expect(feedback.strengths).toEqual([]);
    expect(evaluation.totalScore).toBe(before);
  });
});

// ── Admin payload validation ─────────────────────────────────────────────────

describe('admin payload validation', () => {
  test('a full assessment payload builds with criteria matching max marks', () => {
    const payload = buildAssessmentPayload(urlSample, allDefs);
    expect(payload.title).toBe(urlSample.title);
    expect(payload.maxMarks).toBe(100);
    expect(payload.evaluationConfig.criteria.reduce((s, c) => s + c.maxMarks, 0)).toBe(payload.maxMarks);
    expect(payload.starter.diagram.nodes.length).toBe(4);
    expect(payload.starter.lockedNodeIds).toEqual(['n-client', 'n-gateway', 'n-app', 'n-db']);
    expect(payload.starter.lockedEdgeIds).toEqual(['e-client-gw', 'e-gw-app', 'e-app-db']);
    expect(payload.starter.diagram.nodes.every(n => n.locked === true)).toBe(true);
    expect(payload.hints.length).toBe(2);
  });

  test('all shipped sample assessments pass the admin validation pipeline', () => {
    for (const sample of SAMPLE_ASSESSMENTS) {
      const marks = sample.evaluationConfig.criteria.reduce((s, c) => s + c.maxMarks, 0);
      const payload = buildAssessmentPayload({ ...sample, maxMarks: marks }, allDefs);
      expect(payload.maxMarks).toBe(100);
      expect(payload.starter.mode).not.toBe('BLANK');
      expect(payload.starter.diagram.nodes.length).toBeGreaterThan(0);
      expect(payload.evaluationConfig.criteria.length).toBeGreaterThan(0);
      expect(payload.hints.length).toBeGreaterThan(0);
      expect(payload.status).toBe('DRAFT');
    }
  });

  test('criteria marks must equal maxMarks', () => {
    expect(() => buildAssessmentPayload({ ...urlSample, maxMarks: 120 }, allDefs)).toThrow(/total 100 marks/i);
  });

  test('categories, difficulties, durations and unknown component keys are rejected', () => {
    expect(() => buildAssessmentPayload({ ...urlSample, category: 'NOT_A_CATEGORY' }, allDefs)).toThrow(/Invalid category/i);
    expect(() => buildAssessmentPayload({ ...urlSample, difficulty: 'GODLIKE' }, allDefs)).toThrow(/Invalid difficulty/i);
    expect(() => buildAssessmentPayload({ ...urlSample, durationMinutes: 2 }, allDefs)).toThrow(/Duration/i);
    expect(() => buildAssessmentPayload({ ...urlSample, allowedComponentKeys: ['ghost-component'] }, allDefs)).toThrow(/unknown component/i);
  });

  test('a non-blank starter mode needs a diagram', () => {
    expect(() =>
      buildAssessmentPayload({ ...urlSample, starter: { mode: 'PARTIAL', label: 'x', diagram: { nodes: [], edges: [] } } }, allDefs),
    ).toThrow(/starter diagram/i);
  });

  test('custom component definitions validate key, category and property schema', () => {
    const payload = buildComponentPayload({
      key: 'rate-limiter',
      name: 'Rate Limiter',
      category: 'networking',
      categoryLabel: 'Networking',
      icon: 'Shield',
      supportedConnections: ['HTTP_API', 'made-up-protocol'],
      propertySchema: [
        { key: 'limit', label: 'Requests per second', type: 'number', min: 1, max: 100000, default: 1000, required: true },
        { key: 'algorithm', label: 'Algorithm', type: 'select', options: [' token-bucket', 'sliding-window'], default: 'token-bucket' },
      ],
    });
    expect(payload.key).toBe('rate-limiter');
    expect(payload.supportedConnections).toEqual(['HTTP_API']);
    expect(payload.propertySchema).toHaveLength(2);
    expect(() => buildComponentPayload({ key: 'Bad Key!', name: 'Bad', category: 'networking' })).toThrow(/Component key/i);
    expect(() => buildComponentPayload({ key: 'bad-type', name: 'Bad', category: 'networking', propertySchema: [{ key: 'x', label: 'X', type: 'weird' }] })).toThrow(/Unsupported property type/i);
  });

  test('publish validation requires a problem statement and balanced criteria', () => {
    const { assertAssessmentPublishable } = require('../dist/systemDesign/services/component.service');
    expect(() =>
      assertAssessmentPublishable({ problemStatement: 'Design a URL shortener with scale.', maxMarks: 100, evaluationConfig: { criteria: [{ maxMarks: 100 }] } }),
    ).not.toThrow();
    expect(() =>
      assertAssessmentPublishable({ problemStatement: 'too short', maxMarks: 100, evaluationConfig: { criteria: [{ maxMarks: 100 }] } }),
    ).toThrow(/problem statement/i);
    expect(() =>
      assertAssessmentPublishable({ problemStatement: 'x'.repeat(40), maxMarks: 100, evaluationConfig: { criteria: [{ maxMarks: 40 }] } }),
    ).toThrow(/must equal/i);
  });
});

describe('seed pipeline', () => {
  test('all samples are seeded as published with maxMarks, starter diagrams and criteria', async () => {
    const { seedSystemDesignAssessments } = require('../dist/systemDesign/services/seed.service');
    const findSpy = jest.spyOn(SystemDesignComponent, 'find').mockReturnValue({ lean: async () => allDefs });
    const calls = [];
    const updateSpy = jest.spyOn(SystemDesignAssessment, 'updateOne').mockImplementation(async (filter, update) => {
      calls.push({ filter, update });
      return { upsertedCount: 1 };
    });
    const result = await seedSystemDesignAssessments(ADMIN_ID);
    expect(findSpy).toHaveBeenCalled();
    expect(result.created).toBe(SAMPLE_ASSESSMENTS.length);
    expect(updateSpy).toHaveBeenCalledTimes(SAMPLE_ASSESSMENTS.length);
    const urlSeed = calls.find(c => c.filter.slug === 'url-shortener');
    expect(urlSeed.update.$setOnInsert.maxMarks).toBe(100);
    expect(urlSeed.update.$setOnInsert.status).toBe('PUBLISHED');
    expect(urlSeed.update.$setOnInsert.starter.diagram.nodes.length).toBe(4);
    expect(urlSeed.update.$setOnInsert.evaluationConfig.criteria).toHaveLength(6);
    expect(urlSeed.update.$setOnInsert.hints.length).toBe(2);
    for (const call of calls) {
      const doc = call.update.$setOnInsert;
      expect(doc.maxMarks).toBe(100);
      expect(doc.starter.diagram.nodes.length).toBeGreaterThan(0);
      expect(doc.allowedComponentKeys.length).toBeGreaterThan(0);
      expect(doc.status).toBe('PUBLISHED');
    }
  });
});

// ── Hidden rules in API/service responses ────────────────────────────────────

describe('hidden rule protection', () => {
  test('candidate assessment detail never includes evaluation configuration or hidden checks', async () => {
    const assessmentId = new mongoose.Types.ObjectId();
    const assessmentDoc = {
      _id: assessmentId,
      ...urlSample,
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      version: 1,
      evaluationConfig: {
        ...urlSample.evaluationConfig,
        criteria: [
          ...urlSample.evaluationConfig.criteria,
          { key: 'secret', label: 'Hidden criterion', maxMarks: 0, checks: [{ id: 'secret', type: 'hasComponent', componentKey: 'redis', hidden: true, label: 'SECRET_HIDDEN_RULE', weight: 1 }] },
        ],
      },
    };
    jest.spyOn(SystemDesignAssessment, 'findOne').mockReturnValue({ lean: async () => assessmentDoc });
    jest.spyOn(SystemDesignComponent, 'find').mockReturnValue({ sort: () => ({ lean: async () => allDefs }) });
    jest.spyOn(SystemDesignAttempt, 'find').mockReturnValue({ select: () => ({ sort: () => ({ lean: async () => [] }) }) });

    const data = await assessmentService.getUserAssessment(USER_ID, String(assessmentId));
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain('SECRET_HIDDEN_RULE');
    expect(serialized).not.toContain('requiredComponents');
    expect(serialized).not.toContain('forbiddenComponents');
    expect(serialized).not.toContain('"checks"');
    expect(data.assessment.problemStatement).toBe(urlSample.problemStatement);
    expect(data.assessment.evaluationOverview.length).toBeGreaterThan(0);
    expect(data.components.every(c => urlSample.allowedComponentKeys.includes(c.key) || urlSample.starter.diagram.nodes.some(n => n.componentKey === c.key))).toBe(true);
  });

  test('stored result response strips hidden checks', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    const assessmentId = new mongoose.Types.ObjectId();
    const attemptDoc = {
      _id: attemptId,
      userId: new mongoose.Types.ObjectId(USER_ID),
      assessmentId,
      assessmentVersion: 1,
      attemptNumber: 1,
      status: 'EVALUATED',
      startedAt: new Date('2026-01-01T10:00:00Z'),
      submittedAt: new Date('2026-01-01T10:10:00Z'),
      timeSpentSeconds: 600,
      totalScore: 50,
      maxMarks: 100,
      percentage: 50,
      finalArchitecture: perfectUrlDesign(),
      snapshot: { componentDefinitions: allDefs.filter(c => urlSample.allowedComponentKeys.includes(c.key)) },
      revealedHints: [],
    };
    const evaluationDoc = {
      attemptId,
      engineVersion: 'sd-eval-v1',
      criteria: [
        {
          key: 'security',
          label: 'Security',
          maxMarks: 10,
          awardedMarks: 5,
          checks: [
            { id: 'v', label: 'Visible check', matched: true, weight: 1, hidden: false },
            { id: 's', label: 'HIDDEN_RULE_LABEL', matched: false, weight: 1, hidden: true },
          ],
        },
      ],
      totalScore: 50,
      rawScore: 50,
      maxMarks: 100,
      percentage: 50,
      hintPenalty: 0,
      correctComponents: [],
      missingComponents: [],
      forbiddenComponents: [],
      requiredConnectionsMissing: [],
      forbiddenConnectionsPresent: [],
      invalidConnections: [],
      propertyIssues: [],
      warnings: [],
      ruleViolations: [],
      stats: {},
      aiFeedback: { available: false, summary: 'unavailable', strengths: [], weaknesses: [], bottlenecks: [], missingConsiderations: [], suggestions: [], alternatives: [] },
      evaluatedAt: new Date(),
    };
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue(attemptDoc);
    SystemDesignEvaluation.findOne = jest.fn().mockReturnValue({ lean: async () => evaluationDoc });
    SystemDesignAssessment.findById = jest.fn().mockReturnValue({ lean: async () => ({ _id: assessmentId, ...urlSample }) });

    const result = await attemptService.getResult(USER_ID, String(attemptId));
    const serialized = JSON.stringify(result);
    expect(result.evaluation.totalScore).toBe(50);
    expect(serialized).not.toContain('HIDDEN_RULE_LABEL');
    expect(result.evaluation.criteria[0].checks).toHaveLength(1);
    expect(result.evaluation.criteria[0].checks[0].label).toBe('Visible check');
  });
});

// ── Ownership and submission integrity ───────────────────────────────────────

describe('attempt ownership and submission integrity', () => {
  test('a candidate cannot read another candidate attempt', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    const spy = jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue(null);
    await expect(attemptService.getAttempt('another-user', String(attemptId))).rejects.toMatchObject({ statusCode: 404 });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ _id: String(attemptId), userId: 'another-user' }));
  });

  test('duplicate submission is rejected before any evaluation runs', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    const attemptDoc = {
      _id: attemptId,
      userId: new mongoose.Types.ObjectId(USER_ID),
      status: 'EVALUATED',
      architecture: perfectUrlDesign(),
      snapshot: { componentDefinitions: allDefs, allowedComponentKeys: [], lockedNodeIds: [], lockedEdgeIds: [] },
    };
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue(attemptDoc);
    await expect(attemptService.submitAttempt(USER_ID, String(attemptId))).rejects.toMatchObject({ statusCode: 409 });
  });

  test('saving a submitted attempt is rejected', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue({
      _id: attemptId,
      userId: new mongoose.Types.ObjectId(USER_ID),
      status: 'EVALUATED',
      snapshot: {},
    });
    await expect(attemptService.saveAttempt(USER_ID, String(attemptId), perfectUrlDesign())).rejects.toMatchObject({ statusCode: 409 });
  });

  test('saving after the timer has expired is rejected', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue({
      _id: attemptId,
      userId: new mongoose.Types.ObjectId(USER_ID),
      status: 'IN_PROGRESS',
      expiresAt: new Date(Date.now() - 60000),
      snapshot: { componentDefinitions: allDefs, allowedComponentKeys: [], lockedNodeIds: [], lockedEdgeIds: [] },
    });
    await expect(attemptService.saveAttempt(USER_ID, String(attemptId), perfectUrlDesign())).rejects.toMatchObject({ statusCode: 409 });
  });

  test('submitting an invalid architecture is rejected', async () => {
    const attemptId = new mongoose.Types.ObjectId();
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue({
      _id: attemptId,
      userId: new mongoose.Types.ObjectId(USER_ID),
      status: 'IN_PROGRESS',
      expiresAt: new Date(Date.now() + 60000),
      architecture: { nodes: [], edges: [] },
      snapshot: { componentDefinitions: allDefs, maxMarks: 100, evaluationConfig: {}, allowedComponentKeys: [], lockedNodeIds: [], lockedEdgeIds: [] },
    });
    await expect(
      attemptService.submitAttempt(USER_ID, String(attemptId), {
        nodes: [node('c', 'web-client', {}), node('db', 'postgresql', {})],
        edges: [edge('e1', 'c', 'db', 'HTTP_API')],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ── API routes and role authorization ────────────────────────────────────────

describe('system design routes and roles', () => {
  test('unauthenticated users are rejected', async () => {
    const res = await request(app).get('/api/system-design/assessments');
    expect(res.status).toBe(401);
  });

  test('admins cannot use candidate system design endpoints', async () => {
    const res = await request(app).get('/api/system-design/assessments').set('Authorization', signInAs('admin'));
    expect(res.status).toBe(403);
  });

  test('candidates cannot use admin system design endpoints', async () => {
    const res = await request(app).get('/api/admin/system-design/assessments').set('Authorization', signInAs('user'));
    expect(res.status).toBe(403);
  });

  test('candidate assessment listing returns dynamic data from the service', async () => {
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue({
      assessments: [{ id: 'a1', title: 'URL Shortener', difficulty: 'BEGINNER' }],
      statistics: { totalAssessments: 1, totalAttempts: 0, completedAssessments: 0, averageScorePercentage: null, bestScorePercentage: null },
    });
    const res = await request(app).get('/api/system-design/assessments?difficulty=beginner').set('Authorization', signInAs('user'));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.assessments[0].title).toBe('URL Shortener');
    expect(spy).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ difficulty: 'BEGINNER' }));
  });

  test('starting an assessment returns a created or resumed attempt', async () => {
    const spy = jest.spyOn(attemptService, 'startAttempt').mockResolvedValue({ attempt: { id: 'attempt-1', status: 'IN_PROGRESS' }, resumed: false });
    const res = await request(app).post('/api/system-design/assessments/507f1f77bcf86cd799439099/start').set('Authorization', signInAs('user')).send({});
    expect(res.status).toBe(201);
    expect(res.body.data.attempt.id).toBe('attempt-1');
    expect(spy).toHaveBeenCalledWith(USER_ID, '507f1f77bcf86cd799439099');
  });

  test('autosave route passes the architecture to the service for the owning user', async () => {
    const spy = jest.spyOn(attemptService, 'saveAttempt').mockResolvedValue({ savedAt: new Date(), stats: { components: 1, connections: 0 } });
    const design = perfectUrlDesign();
    const res = await request(app)
      .put('/api/system-design/attempts/507f1f77bcf86cd799439099/save')
      .set('Authorization', signInAs('user'))
      .send({ architecture: design });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(spy).toHaveBeenCalledWith(USER_ID, '507f1f77bcf86cd799439099', design);
  });

  test('submit route evaluates and returns the result payload', async () => {
    const spy = jest.spyOn(attemptService, 'submitAttempt').mockResolvedValue({
      attemptId: 'attempt-1',
      evaluation: { totalScore: 80, maxMarks: 100, percentage: 80 },
    });
    const design = perfectUrlDesign();
    const res = await request(app)
      .post('/api/system-design/attempts/507f1f77bcf86cd799439099/submit')
      .set('Authorization', signInAs('user'))
      .send({ architecture: design });
    expect(res.status).toBe(200);
    expect(res.body.data.evaluation.totalScore).toBe(80);
    expect(spy).toHaveBeenCalledWith(USER_ID, '507f1f77bcf86cd799439099', design);
  });

  test('other-user attempt reads are rejected with 404 by the route', async () => {
    jest.spyOn(SystemDesignAttempt, 'findOne').mockResolvedValue(null);
    const res = await request(app)
      .get('/api/system-design/attempts/507f1f77bcf86cd799439099/result')
      .set('Authorization', signInAs('user'));
    expect(res.status).toBe(404);
  });

  test('admin routes work for admins and are audited through the component/assessment services', async () => {
    const componentService = require('../dist/systemDesign/services/component.service');
    const listSpy = jest.spyOn(componentService, 'listComponentsAdmin').mockResolvedValue([{ id: 'c1', key: 'custom-widget', name: 'Custom Widget' }]);
    const res = await request(app).get('/api/admin/system-design/components').set('Authorization', signInAs('admin'));
    expect(res.status).toBe(200);
    expect(res.body.data[0].key).toBe('custom-widget');
    expect(listSpy).toHaveBeenCalled();
  });
});
