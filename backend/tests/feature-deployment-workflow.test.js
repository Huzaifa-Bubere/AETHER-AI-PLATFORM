process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'fd-workflow-access-only';
process.env.JWT_REFRESH_SECRET = 'fd-workflow-refresh-only';
delete process.env.GEMINI_API_KEY;

const request = require('supertest');
const JSZip = require('jszip');

const { createApp } = require('../dist/app');
const workspace = require('../dist/featureDeployment/services/workspace.service');
const { extractArchiveFiles } = require('../dist/featureDeployment/services/projectTemplate.service');
const { evaluateFeatureDeploymentSubmission } = require('../dist/featureDeployment/services/evaluation.service');
const { sanitizeAssessmentForCandidate } = require('../dist/featureDeployment/services/assessment.service');
const { SAMPLE_TEMPLATES, SAMPLE_ASSESSMENTS } = require('../dist/featureDeployment/seed/sampleProjects');

jest.setTimeout(120000);

const app = createApp();

function uniqueWs(prefix) {
  return `ws-${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function buildAttempt(assessment, template, workspaceId, files) {
  const snapshotAssessment = sanitizeAssessmentForCandidate({ ...assessment, testConfig: assessment.testConfig });
  return {
    userId: '507f1f77bcf86cd799439011',
    assessmentId: '507f1f77bcf86cd799439021',
    workspaceId,
    status: 'SUBMITTED',
    files: files.map((f) => ({ path: f.path, content: f.content })),
    snapshot: {
      assessment: snapshotAssessment,
      template: {
        name: template.name,
        files: template.files,
        buildCommand: template.buildCommand,
        testCommand: template.testCommand,
        previewCommand: template.previewCommand,
        allowedCommands: template.allowedCommands,
        dependencyConfig: template.dependencyConfig,
      },
      evaluationSecrets: {
        hiddenTests: assessment.testConfig.hiddenTests,
        hiddenTestCommand: assessment.testConfig.hiddenTestCommand,
        regressionTestCommand: assessment.testConfig.regressionTestCommand,
        baselineTestPaths: assessment.testConfig.baselineTestPaths,
      },
    },
  };
}

describe('project archive security', () => {
  test('accepts a normal ZIP and strips the common top-level folder', async () => {
    const zip = new JSZip();
    zip.file('project/package.json', '{"name":"demo"}');
    zip.file('project/src/index.js', 'console.log("ok");');
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const files = await extractArchiveFiles(buf);
    expect(files.map((f) => f.path).sort()).toEqual(['package.json', 'src/index.js']);
  });

  test('rejects ZIP path traversal', async () => {
    const zip = new JSZip();
    zip.file('../escape.txt', 'bad');
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    await expect(extractArchiveFiles(buf)).rejects.toThrow(/unsafe path|traversal/i);
  });

  test('rejects symbolic links in ZIP archives', async () => {
    const zip = new JSZip();
    zip.file('package.json', '{"name":"demo"}', { unixPermissions: 0o100644 });
    zip.file('link', '/etc/passwd', { unixPermissions: 0o120777 });
    const buf = await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' });
    await expect(extractArchiveFiles(buf)).rejects.toThrow(/symbolic/i);
  });

  test('rejects node_modules and binary files', async () => {
    const zip1 = new JSZip();
    zip1.file('node_modules/pkg/index.js', 'x');
    await expect(extractArchiveFiles(await zip1.generateAsync({ type: 'nodebuffer' }))).rejects.toThrow(/node_modules/i);

    const zip2 = new JSZip();
    zip2.file('image.bin', Buffer.from([0, 1, 2, 3]));
    await expect(extractArchiveFiles(await zip2.generateAsync({ type: 'nodebuffer' }))).rejects.toThrow(/binary/i);
  });
});

describe('workspace isolation and file operations', () => {
  test('blocks path traversal and keeps files inside the workspace', async () => {
    const id = uniqueWs('files');
    await workspace.createWorkspace(id, [{ path: 'src/a.js', content: 'module.exports = 1;' }]);
    await expect(workspace.readWorkspaceFile(id, '../secret.txt')).rejects.toThrow(/traversal/i);
    await expect(workspace.writeWorkspaceFile(id, '../../outside.txt', 'x')).rejects.toThrow(/traversal/i);
    await expect(workspace.readWorkspaceFile(id, 'missing.txt')).rejects.toThrow();
    expect(await workspace.readWorkspaceFile(id, 'src/a.js')).toContain('module.exports');
    await workspace.destroyWorkspace(id);
  });

  test('does not expose backend secrets to workspace commands', async () => {
    const id = uniqueWs('env');
    process.env.FD_TEST_SECRET = 'must-not-leak';
    await workspace.createWorkspace(id, [
      { path: 'envcheck.js', content: "console.log(JSON.stringify({ secret: process.env.FD_TEST_SECRET || null, jwt: process.env.JWT_ACCESS_SECRET || null, hasPath: Boolean(process.env.PATH) }));" },
    ]);
    const result = await workspace.runWorkspaceCommand(id, 'node', ['envcheck.js'], { allowedCommands: ['node'] });
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.stdout.trim());
    expect(parsed.secret).toBeNull();
    expect(parsed.jwt).toBeNull();
    expect(parsed.hasPath).toBe(true);
    await workspace.destroyWorkspace(id);
  });

  test('cancels a command after its timeout', async () => {
    const id = uniqueWs('timeout');
    await workspace.createWorkspace(id, [{ path: 'sleep.js', content: 'setTimeout(() => console.log("done"), 30000);' }]);
    const result = await workspace.runWorkspaceCommand(id, 'node', ['sleep.js'], { allowedCommands: ['node'], timeoutMs: 1000 });
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
    await workspace.destroyWorkspace(id);
  });
});

describe('preview proxy', () => {
  test('starts preview and serves it through the token proxy', async () => {
    const id = uniqueWs('preview');
    const template = SAMPLE_TEMPLATES[0];
    await workspace.createWorkspace(id, template.files);
    const started = await workspace.startPreview(id, template.previewCommand, template.allowedCommands);
    expect(started.started).toBe(true);
    expect(started.token).toBeTruthy();
    const res = await request(app).get(`/api/feature-deployment/preview/${started.token}/health`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.headers['set-cookie']).toBeUndefined();
    const bad = await request(app).get('/api/feature-deployment/preview/not-a-token/health');
    expect(bad.status).toBe(404);
    await workspace.destroyWorkspace(id);
  });
});

describe('hidden tests and evaluation', () => {
  const template = SAMPLE_TEMPLATES[0];
  const assessment = SAMPLE_ASSESSMENTS[0];

  test('candidate assessment view strips hidden tests', () => {
    const sanitized = sanitizeAssessmentForCandidate(assessment);
    expect(sanitized.testConfig.hiddenTests).toBeUndefined();
    expect(sanitized.testConfig.hiddenTestCommand).toBeUndefined();
    expect(sanitized.testConfig.buildCommand).toBe('npm run build');
  });

  test('starter project fails feature checks but passes baseline regression', async () => {
    const id = uniqueWs('starter');
    const files = template.files.map((f) => ({ path: f.path, content: f.content }));
    await workspace.createWorkspace(id, files);
    const result = await evaluateFeatureDeploymentSubmission({
      attempt: buildAttempt(assessment, template, id, files),
      assessment,
      files,
      userId: 'user-1',
    });
    const req1 = result.acceptanceResults.find((r) => r.requirementId === 'req-1');
    const req2 = result.acceptanceResults.find((r) => r.requirementId === 'req-2');
    const req3 = result.acceptanceResults.find((r) => r.requirementId === 'req-3');
    expect(req1.passed).toBe(false);
    expect(req2.passed).toBe(false);
    expect(req3.passed).toBe(true);
    expect(result.buildResult.exitCode).toBe(0);
    expect(result.regressionResult.exitCode).toBe(0);
    expect(result.finalScore).toBeLessThan(60);
    await workspace.destroyWorkspace(id);
  });

  test('implemented feature passes requirements, regression, and scores higher', async () => {
    const id = uniqueWs('solved');
    const implementedTasks = `const tasks = [];
let nextId = 1;
const PRIORITIES = ['Low', 'Medium', 'High'];
const RANK = { High: 3, Medium: 2, Low: 1 };
function validatePriority(priority) {
  if (!PRIORITIES.includes(priority)) throw new Error('Invalid priority');
  return priority;
}
function createTask(title, priority = 'Medium') {
  validatePriority(priority);
  const task = { id: nextId++, title, priority, completed: false };
  tasks.push(task);
  return task;
}
function listTasks() { return tasks.slice(); }
function updateTask(id, patch) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return null;
  if (patch.priority !== undefined) validatePriority(patch.priority);
  Object.assign(task, patch);
  return task;
}
function deleteTask(id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return false;
  tasks.splice(index, 1);
  return true;
}
function filterTasks(predicate) { return tasks.filter(predicate); }
function filterTasksByPriority(priority) {
  validatePriority(priority);
  return tasks.filter((t) => t.priority === priority);
}
function sortTasksByPriority(items, order = 'desc') {
  const copy = items.slice();
  copy.sort((a, b) => order === 'asc' ? RANK[a.priority] - RANK[b.priority] : RANK[b.priority] - RANK[a.priority]);
  return copy;
}
module.exports = { tasks, createTask, listTasks, updateTask, deleteTask, filterTasks, filterTasksByPriority, sortTasksByPriority };
`;
    const files = template.files.map((f) => (f.path === 'src/tasks.js' ? { ...f, content: implementedTasks } : { ...f }));
    const readme = files.find((f) => f.path === 'README.md');
    if (readme) readme.content += '\nPriority functions are documented.\n';
    await workspace.createWorkspace(id, files);
    const result = await evaluateFeatureDeploymentSubmission({
      attempt: buildAttempt(assessment, template, id, files),
      assessment,
      files,
      userId: 'user-1',
    });
    expect(result.buildResult.exitCode).toBe(0);
    expect(result.testResult.exitCode).toBe(0);
    expect(result.regressionResult.exitCode).toBe(0);
    expect(result.hiddenResult.exitCode).toBe(0);
    expect(result.hiddenResult.testsPassed).toBe(3);
    expect(result.hiddenResult.testsFailed).toBe(0);
    expect(result.acceptanceResults.every((r) => r.passed)).toBe(true);
    expect(result.finalScore).toBeGreaterThanOrEqual(90);
    expect(result.passed).toBe(true);
    expect(result.changeSummary.modified).toContain('src/tasks.js');
    await workspace.destroyWorkspace(id);
  });
});
