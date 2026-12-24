process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'devops-test-access-only';
process.env.JWT_REFRESH_SECRET = 'devops-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const assessmentService = require('../dist/devops/services/assessment.service');
const envTemplateService = require('../dist/devops/services/envTemplate.service');
const attemptService = require('../dist/devops/services/attempt.service');
const execution = require('../dist/devops/services/execution.service');
const evaluation = require('../dist/devops/services/evaluation.service');
const workspace = require('../dist/featureDeployment/services/workspace.service');
const { DEVOPS_SAMPLES, sampleTestPayloads } = require('../dist/devops/seed/sampleAssessments');

jest.setTimeout(120000);

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439041';
const ADMIN_ID = '507f1f77bcf86cd799439042';

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-devops@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

afterEach(() => jest.restoreAllMocks());

describe('DevOps routes and authorization', () => {
  test('candidate routes require a candidate token', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue([]);
    const res = await request(app).get('/api/devops/assessments').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: [] });
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/devops/assessments').set('Authorization', adminToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/devops/assessments');
    expect(anon.status).toBe(401);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(assessmentService, 'listAssessmentsAdmin').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/devops/assessments').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/devops/assessments').set('Authorization', userToken);
    expect(denied.status).toBe(403);
  });

  test('candidate endpoints are wired to DevOps services', async () => {
    const token = signInAs('user');
    const startSpy = jest.spyOn(attemptService, 'startAttempt').mockResolvedValue({ attempt: { id: 'a1' }, resumed: false });
    const started = await request(app).post('/api/devops/attempts/start').set('Authorization', token).send({ assessmentId: '507f1f77bcf86cd799439099', acceptInstructions: true });
    expect(started.status).toBe(201);
    expect(startSpy).toHaveBeenCalled();

    const execSpy = jest.spyOn(attemptService, 'terminalExecute').mockResolvedValue({ command: 'pwd', cwd: '/', exitCode: 0, stdout: '/\n', stderr: '', durationMs: 1, simulated: false });
    const executed = await request(app).post('/api/devops/attempts/507f1f77bcf86cd799439055/terminal/execute').set('Authorization', token).send({ command: 'pwd' });
    expect(executed.status).toBe(200);
    expect(execSpy).toHaveBeenCalled();

    const envSpy = jest.spyOn(attemptService, 'startEnvironment').mockResolvedValue({ status: 'READY' });
    const env = await request(app).post('/api/devops/attempts/507f1f77bcf86cd799439055/environment/start').set('Authorization', token).send({});
    expect(env.status).toBe(200);
    expect(envSpy).toHaveBeenCalled();

    const checkSpy = jest.spyOn(attemptService, 'checkTask').mockResolvedValue({ passed: true, results: [] });
    const checked = await request(app).post('/api/devops/attempts/507f1f77bcf86cd799439055/tasks/t1/check').set('Authorization', token).send({});
    expect(checked.status).toBe(200);
    expect(checkSpy).toHaveBeenCalled();

    const submitSpy = jest.spyOn(attemptService, 'submitAttempt').mockResolvedValue({ final: true, result: { score: 80 } });
    const submitted = await request(app).post('/api/devops/attempts/507f1f77bcf86cd799439055/submit').set('Authorization', token).send({});
    expect(submitted.status).toBe(200);
    expect(submitSpy).toHaveBeenCalled();

    const aiSpy = jest.spyOn(attemptService, 'requestAiAssistance').mockRejectedValue(Object.assign(new Error('AI assistance is not enabled for this assessment.'), { statusCode: 403 }));
    const ai = await request(app).post('/api/devops/attempts/507f1f77bcf86cd799439055/ai-assistance').set('Authorization', token).send({ type: 'concept' });
    expect(ai.status).toBe(403);
    expect(aiSpy).toHaveBeenCalled();
  });

  test('admin environment, analytics, attempt and seed routes are wired', async () => {
    const adminToken = signInAs('admin');
    const envSpy = jest.spyOn(envTemplateService, 'listEnvironmentTemplates').mockResolvedValue([]);
    const envRes = await request(app).get('/api/admin/devops/environments').set('Authorization', adminToken);
    expect(envRes.status).toBe(200);
    expect(envSpy).toHaveBeenCalled();

    const analyticsSpy = jest.spyOn(attemptService, 'getAdminAnalytics').mockResolvedValue({ totals: { totalAttempts: 0 } });
    const analytics = await request(app).get('/api/admin/devops/analytics').set('Authorization', adminToken);
    expect(analytics.status).toBe(200);
    expect(analyticsSpy).toHaveBeenCalled();

    const attemptsSpy = jest.spyOn(attemptService, 'listAdminAttempts').mockResolvedValue({ attempts: [], pagination: {} });
    const attempts = await request(app).get('/api/admin/devops/attempts').set('Authorization', adminToken);
    expect(attempts.status).toBe(200);
    expect(attemptsSpy).toHaveBeenCalled();

    const missingTask = await request(app).post('/api/admin/devops/tasks').set('Authorization', adminToken).send({ title: 'No assessment' });
    expect(missingTask.status).toBe(400);
  });

  test('start requires accepted instructions', async () => {
    await expect(attemptService.startAttempt('u1', { assessmentId: 'a1' })).rejects.toThrow(/accept/i);
  });
});

describe('candidate sanitization hides hidden tests and evaluator configuration', () => {
  const task = {
    _id: 'task-1', order: 1, title: 'Linux task', description: 'Create files', taskType: 'command', category: 'linux',
    difficulty: 'Easy', scenario: 'scenario', instructions: 'do the task', objectives: ['obj'], requiredTools: ['bash'],
    expectedFinalState: 'file exists', hints: ['use mkdir'], marks: 100, durationMinutes: 20, dependencies: [],
    evaluationConfiguration: { hidden: 'SECRET EVAL CONFIG' },
    expectedStateConfiguration: { secret: true },
  };
  const tests = [
    { _id: 't1', taskId: 'task-1', testName: 'visible-check', testCategory: 'state', visibility: 'visible', evaluatorConfiguration: { checks: [{ type: 'path_exists', path: 'x' }] }, expectedResult: 'x exists', marks: 25 },
    { _id: 't2', taskId: 'task-1', testName: 'hidden-check-name', testCategory: 'state', visibility: 'hidden', evaluatorConfiguration: { checks: [{ type: 'file_contains', path: 'secret.txt', value: 'SECRET HIDDEN VALUE' }], script: { path: 'tests/hidden.js', content: 'HIDDEN SCRIPT SOURCE' } }, expectedResult: 'Hidden check', marks: 50 },
  ];
  const assessment = {
    _id: 'a1', title: 'Demo', description: 'desc', scenario: 'scenario', category: 'linux', difficulty: 'Easy',
    technologies: ['Linux'], requiredSkills: ['Bash'], durationMinutes: 20, totalMarks: 100, attemptLimit: 5,
    version: 1, status: 'PUBLISHED', environmentTemplateId: 'env1',
    aiAssistancePolicy: { mode: 'concepts', maxRequests: 10, recordUsage: true },
    evaluationConfiguration: { criteria: [], passingPercentage: 40 },
    availability: { availableFrom: null, availableUntil: null },
  };

  test('strips hidden test names, evaluator scripts and hidden checks', () => {
    const safe = assessmentService.sanitizeAssessmentForCandidate(assessment, [task], tests);
    const raw = JSON.stringify(safe);
    expect(raw).not.toContain('HIDDEN SCRIPT SOURCE');
    expect(raw).not.toContain('SECRET HIDDEN VALUE');
    expect(raw).not.toContain('SECRET EVAL CONFIG');
    expect(raw).not.toContain('hidden-check-name');
    expect(raw).not.toContain('evaluatorConfiguration');
    expect(safe.tasks[0].visibleTests).toHaveLength(1);
    expect(safe.tasks[0].hiddenTestCount).toBe(1);
  });

  test('public attempt view never returns evaluation secrets', () => {
    const attempt = {
      _id: 'att1', userId: 'u1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1,
      workspaceId: 'ws-test', status: 'IN_PROGRESS', currentTask: 'task-1', taskStatuses: { 'task-1': 'IN_PROGRESS' },
      startedAt: new Date(), expiresAt: new Date(Date.now() + 60000), maxMarks: 100,
      snapshot: {
        assessment: assessmentService.sanitizeAssessmentForCandidate(assessment, [task], tests),
        evaluationSecrets: { tasks: [{ taskId: 'task-1', tests }] },
      },
    };
    const view = attemptService.publicAttemptView(attempt);
    const raw = JSON.stringify(view);
    expect(raw).not.toContain('evaluationSecrets');
    expect(raw).not.toContain('HIDDEN SCRIPT SOURCE');
    expect(raw).not.toContain('hidden-check-name');
  });
});

describe('isolated virtual terminal execution', () => {
  let workspaceId;
  beforeEach(async () => {
    workspaceId = await execution.newWorkspaceWithFiles([
      { path: 'README.md', content: 'sandbox\n' },
      { path: 'app.conf', content: 'APP_ENV=staging\nPORT=3000\n' },
    ], {});
  });
  afterEach(async () => {
    if (workspaceId) await execution.destroyEnvironment(workspaceId);
    workspaceId = null;
  });

  test('executes filesystem commands inside the workspace and keeps cwd', async () => {
    const mk = await execution.executeTerminal({ workspaceId, command: 'mkdir deployment', cwd: '/' });
    expect(mk.exitCode).toBe(0);
    const write = await execution.executeTerminal({ workspaceId, command: 'echo APP_ENV=production > deployment/config.env', cwd: '/' });
    expect(write.exitCode).toBe(0);
    const chmod = await execution.executeTerminal({ workspaceId, command: 'chmod 640 deployment/config.env', cwd: '/' });
    expect(chmod.exitCode).toBe(0);
    const cd = await execution.executeTerminal({ workspaceId, command: 'cd deployment', cwd: '/' });
    expect(cd.cwd).toBe('/deployment');
    const ls = await execution.executeTerminal({ workspaceId, command: 'ls', cwd: cd.cwd });
    expect(ls.stdout).toContain('config.env');
    const cat = await execution.executeTerminal({ workspaceId, command: 'cat config.env', cwd: cd.cwd });
    expect(cat.stdout).toContain('APP_ENV=production');
    const meta = await execution.getMeta(workspaceId);
    expect(meta.permissions['deployment/config.env']).toBe('640');
    // Path traversal outside the workspace is rejected.
    const escape = await execution.executeTerminal({ workspaceId, command: 'cat ../../etc/passwd', cwd: '/' });
    expect(escape.exitCode).not.toBe(0);
  });

  test('supports git commands and rejects disallowed external commands', async () => {
    const init = await execution.executeTerminal({ workspaceId, command: 'git init -b main', cwd: '/', allowedCommands: ['git'] });
    expect(init.exitCode).toBe(0);
    const denied = await execution.executeTerminal({ workspaceId, command: 'bash -c id', cwd: '/', allowedCommands: ['git'] });
    expect(denied.exitCode).toBe(126);
    const unknown = await execution.executeTerminal({ workspaceId, command: 'cat /etc/hostname', cwd: '/', allowedCommands: [] });
    expect(unknown.exitCode).not.toBe(0);
  });

  test('simulated docker flow validates Dockerfile, image and container state', async () => {
    await workspace.writeWorkspaceFile(workspaceId, 'Dockerfile', 'FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nEXPOSE 3000\nCMD ["node","app.js"]\n');
    const build = await execution.executeTerminal({ workspaceId, command: 'docker build -t node-app .', cwd: '/' });
    expect(build.exitCode).toBe(0);
    expect(build.simulated).toBe(true);
    const run = await execution.executeTerminal({ workspaceId, command: 'docker run -d --name node-app -p 3000:3000 node-app', cwd: '/' });
    expect(run.exitCode).toBe(0);
    const meta = await execution.getMeta(workspaceId);
    expect(meta.docker.images.some((i) => i.name === 'node-app' && i.ports.includes(3000))).toBe(true);
    expect(meta.docker.containers.some((c) => c.name === 'node-app' && c.status === 'running')).toBe(true);
  });

  test('simulated kubectl manifest flow records resources', async () => {
    await workspace.writeWorkspaceFile(workspaceId, 'deployment.yaml', 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 3\n  template:\n    spec:\n      containers:\n        - name: web\n          image: nginx:alpine\n          ports:\n            - containerPort: 80\n');
    const apply = await execution.executeTerminal({ workspaceId, command: 'kubectl apply -f deployment.yaml', cwd: '/' });
    expect(apply.exitCode).toBe(0);
    const meta = await execution.getMeta(workspaceId);
    expect(meta.k8s.resources.some((r) => r.kind === 'Deployment' && r.name === 'web' && r.replicas === 3)).toBe(true);
  });
});

describe('state-based evaluation', () => {
  test('evaluates the Linux File Permissions sample on resulting state, not typed commands', async () => {
    const sample = DEVOPS_SAMPLES.find((s) => s.title === 'Linux File Permissions');
    expect(sample).toBeTruthy();
    const workspaceId = await execution.newWorkspaceWithFiles([], {});
    try {
      // Reach the state with a different command sequence than the hints suggest.
      await workspace.writeWorkspaceFile(workspaceId, 'deployment/config.env', 'APP_ENV=production\n');
      const meta = await execution.getMeta(workspaceId);
      meta.permissions['deployment/config.env'] = '640';
      meta.permissions['deployment/config.env@owner'] = 'candidate';
      meta.permissions['deployment'] = '755';
      await execution.saveMeta(workspaceId, meta);

      const tests = sampleTestPayloads(sample);
      const files = await workspace.snapshotWorkspaceFiles(workspaceId);
      const result = await evaluation.evaluateTaskSubmission({
        attempt: { workspaceId },
        task: { _id: 't1', order: 1, title: sample.task.title, category: 'linux', marks: 100, taskType: 'command' },
        tests,
        files,
        evaluationConfiguration: { criteria: [{ key: 'taskCompletion', label: 'Task completion', weight: 70, maxMarks: 70 }, { key: 'stateCorrectness', label: 'State correctness', weight: 20, maxMarks: 20 }, { key: 'bestPractices', label: 'Best practices', weight: 10, maxMarks: 10 }], passingPercentage: 40 },
      });
      expect(result.hiddenTestSummary.total).toBe(3);
      expect(result.hiddenTestSummary.passed).toBe(3);
      expect(result.visibleResults).toHaveLength(2);
      expect(result.totalScore).toBe(100);
      expect(result.passed).toBe(true);
      expect(JSON.stringify(result.checkResults)).not.toContain('"evaluatorConfiguration"');
    } finally {
      await execution.destroyEnvironment(workspaceId).catch(() => undefined);
    }
  });

  test('gives partial marks when only some state checks pass', async () => {
    const sample = DEVOPS_SAMPLES.find((s) => s.title === 'Linux File Permissions');
    const workspaceId = await execution.newWorkspaceWithFiles([], {});
    try {
      // Create only the directory and file; skip permissions and owner.
      await workspace.writeWorkspaceFile(workspaceId, 'deployment/config.env', 'APP_ENV=production\n');
      const tests = sampleTestPayloads(sample);
      const files = await workspace.snapshotWorkspaceFiles(workspaceId);
      const result = await evaluation.evaluateTaskSubmission({
        attempt: { workspaceId },
        task: { _id: 't1', order: 1, title: sample.task.title, category: 'linux', marks: 100, taskType: 'command' },
        tests, files,
        evaluationConfiguration: { criteria: [], passingPercentage: 40 },
      });
      expect(result.totalScore).toBeGreaterThan(0);
      expect(result.totalScore).toBeLessThan(100);
      expect(result.passed).toBe(true);
      expect(result.hiddenTestSummary.failed).toBeGreaterThan(0);
    } finally {
      await execution.destroyEnvironment(workspaceId).catch(() => undefined);
    }
  });

  test('evaluates Docker and Kubernetes simulator state checks', async () => {
    const dockerSample = DEVOPS_SAMPLES.find((s) => s.title === 'Build and Run a Node.js Docker Container');
    const workspaceId = await execution.newWorkspaceWithFiles([{ path: 'Dockerfile', content: 'FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nEXPOSE 3000\nCMD ["node","app.js"]\n' }], {});
    try {
      await execution.executeTerminal({ workspaceId, command: 'docker build -t node-app .', cwd: '/' });
      await execution.executeTerminal({ workspaceId, command: 'docker run -d --name node-app -p 3000:3000 node-app', cwd: '/' });
      const tests = sampleTestPayloads(dockerSample);
      const files = await workspace.snapshotWorkspaceFiles(workspaceId);
      const result = await evaluation.evaluateTaskSubmission({
        attempt: { workspaceId },
        task: { _id: 't2', order: 1, title: dockerSample.task.title, category: 'docker', marks: 100, taskType: 'configuration' },
        tests, files,
        evaluationConfiguration: { criteria: [], passingPercentage: 40 },
      });
      expect(result.totalScore).toBe(100);
      expect(result.hiddenTestSummary.passed).toBe(2);
    } finally {
      await execution.destroyEnvironment(workspaceId).catch(() => undefined);
    }
  });
});

describe('Docker Compose configuration evaluation', () => {
  test('evaluates services, ports, depends_on, healthcheck and environment blocks', async () => {
    const composeSample = DEVOPS_SAMPLES.find((s) => s.title === 'Configure a Multi-Service Docker Compose Application');
    const yml = [
      'services:',
      '  frontend:',
      '    image: node:20-alpine',
      '    ports:',
      '      - "3000:3000"',
      '    depends_on:',
      '      - backend',
      '  backend:',
      '    image: node:20-alpine',
      '    ports:',
      '      - "5000:5000"',
      '    restart: unless-stopped',
      '    environment:',
      '      NODE_ENV: production',
      '    healthcheck:',
      '      test: ["CMD", "node", "-e", "process.exit(0)"]',
      '      interval: 10s',
      '',
    ].join('\n');
    const workspaceId = await execution.newWorkspaceWithFiles([{ path: 'docker-compose.yml', content: yml }], {});
    try {
      const tests = sampleTestPayloads(composeSample);
      const files = await workspace.snapshotWorkspaceFiles(workspaceId);
      const result = await evaluation.evaluateTaskSubmission({
        attempt: { workspaceId },
        task: { _id: 't3', order: 1, title: composeSample.task.title, category: 'docker-compose', marks: 100, taskType: 'configuration' },
        tests, files,
        evaluationConfiguration: { criteria: [], passingPercentage: 40 },
      });
      expect(result.hiddenTestSummary.passed).toBe(3);
      expect(result.visibleResults.every((v) => v.passed)).toBe(true);
      expect(result.totalScore).toBe(100);
    } finally {
      await execution.destroyEnvironment(workspaceId).catch(() => undefined);
    }
  });
});
