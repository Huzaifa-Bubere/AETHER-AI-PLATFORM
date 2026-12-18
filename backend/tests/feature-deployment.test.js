process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'fd-test-access-only';
process.env.JWT_REFRESH_SECRET = 'fd-test-refresh-only';
delete process.env.GEMINI_API_KEY;

const mongoose = require('mongoose');
const request = require('supertest');

const User = require('../dist/models/User').default;
const { generateTokens } = require('../dist/utils/auth');
const { createApp } = require('../dist/app');
const assessmentService = require('../dist/featureDeployment/services/assessment.service');
const projectTemplateService = require('../dist/featureDeployment/services/projectTemplate.service');
const attemptService = require('../dist/featureDeployment/services/attempt.service');
const workspace = require('../dist/featureDeployment/services/workspace.service');
const fdUtils = require('../dist/featureDeployment/services/utils');

const app = createApp();
const USER_ID = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';
const OTHER_ID = '507f1f77bcf86cd799439013';

function signInAs(role, id = role === 'admin' ? ADMIN_ID : USER_ID) {
  jest.replaceProperty(mongoose.connection, '_readyState', 1);
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: id,
    email: `${role}-fd@example.test`,
    auth: { role, tokenVersion: 0 },
    subscription: { plan: 'free' },
    isAccountLocked: () => false,
  });
  return `Bearer ${generateTokens(id).accessToken}`;
}

afterEach(() => jest.restoreAllMocks());

describe('feature deployment routes', () => {
  test('candidate routes require a candidate token', async () => {
    const token = signInAs('user');
    const spy = jest.spyOn(assessmentService, 'listUserAssessments').mockResolvedValue([]);
    const res = await request(app).get('/api/feature-deployment/assessments').set('Authorization', token);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const adminToken = signInAs('admin');
    const denied = await request(app).get('/api/feature-deployment/assessments').set('Authorization', adminToken);
    expect(denied.status).toBe(403);
  });

  test('admin routes require an admin token', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(assessmentService, 'listAssessmentsAdmin').mockResolvedValue([]);
    const res = await request(app).get('/api/admin/feature-deployment/assessments').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();

    const userToken = signInAs('user');
    const denied = await request(app).get('/api/admin/feature-deployment/assessments').set('Authorization', userToken);
    expect(denied.status).toBe(403);

    const anon = await request(app).get('/api/admin/feature-deployment/assessments');
    expect(anon.status).toBe(401);
  });

  test('template validation endpoint is admin-only', async () => {
    const adminToken = signInAs('admin');
    const spy = jest.spyOn(projectTemplateService, 'validateTemplateAdmin').mockResolvedValue({ valid: true });
    const res = await request(app).post('/api/admin/feature-deployment/templates/507f1f77bcf86cd799439099/validate').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalled();
  });

  test('command route maps service status codes', async () => {
    const token = signInAs('user');
    jest.spyOn(attemptService, 'runAttemptCommand').mockRejectedValue(Object.assign(new Error('not allowed'), { statusCode: 403 }));
    const res = await request(app)
      .post('/api/feature-deployment/attempts/507f1f77bcf86cd799439055/commands')
      .set('Authorization', token)
      .send({ command: 'rm -rf /' });
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });
});

describe('workspace security', () => {
  test('path traversal is rejected', () => {
    expect(() => fdUtils.safeRelativePath('../secret.txt')).toThrow(/traversal/i);
    expect(() => fdUtils.safeRelativePath('/etc/passwd')).not.toThrow();
    expect(fdUtils.safeRelativePath('src/index.js')).toBe('src/index.js');
  });

  test('command allowlist rejects unknown commands', async () => {
    // Use a temporary workspace id format; command validation happens before execution.
    await expect(workspace.runWorkspaceCommand('ws-test1234', 'rm', ['-rf', '/'], { allowedCommands: ['npm', 'node'] }))
      .rejects.toThrow(/not allowed/i);
  });
});
