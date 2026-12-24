import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import * as assessmentService from '../services/assessment.service';
import * as envTemplateService from '../services/envTemplate.service';
import * as attemptService from '../services/attempt.service';
import { listAuditLog } from '../services/audit.service';
import { seedDevOps } from '../services/seed.service';

const router = Router();

// ---- Assessments ----
router.get('/assessments', asyncHandler(async (req, res) => {
  const data = await assessmentService.listAssessmentsAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ success: true, data });
}));

router.post('/assessments', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createAssessment(req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.get('/assessments/:assessmentId', asyncHandler(async (req, res) => {
  const data = await assessmentService.getAssessmentAdmin(String(req.params.assessmentId));
  res.json({ success: true, data });
}));

router.put('/assessments/:assessmentId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateAssessment(String(req.params.assessmentId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/assessments/:assessmentId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.deleteAssessment(String(req.params.assessmentId), req.user.userId);
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/publish', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.publishAssessment(String(req.params.assessmentId), req.user.userId);
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/unpublish', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.unpublishAssessment(String(req.params.assessmentId), req.user.userId);
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/archive', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.archiveAssessment(String(req.params.assessmentId), req.user.userId);
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/duplicate', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.duplicateAssessment(String(req.params.assessmentId), req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.get('/assessments/:assessmentId/preview', asyncHandler(async (req, res) => {
  const data = await assessmentService.previewAssessmentAdmin(String(req.params.assessmentId));
  res.json({ success: true, data });
}));

// ---- Tasks ----
router.get('/assessments/:assessmentId/tasks', asyncHandler(async (req, res) => {
  const data = await assessmentService.listTasksAdmin(String(req.params.assessmentId));
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/tasks', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createTaskAdmin(String(req.params.assessmentId), req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.post('/tasks', asyncHandler(async (req: any, res) => {
  const assessmentId = String(req.body?.assessmentId || '').trim();
  if (!assessmentId) { res.status(400).json({ success: false, error: 'assessmentId is required' }); return; }
  const data = await assessmentService.createTaskAdmin(assessmentId, req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.put('/tasks/:taskId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateTaskAdmin(String(req.params.taskId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.post('/tasks/:taskId/duplicate', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.duplicateTaskAdmin(String(req.params.taskId), req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.delete('/tasks/:taskId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.deleteTaskAdmin(String(req.params.taskId), req.user.userId);
  res.json({ success: true, data });
}));

// ---- Test cases ----
router.get('/tests', asyncHandler(async (req, res) => {
  const data = await assessmentService.listTestsAdmin({
    taskId: typeof req.query.taskId === 'string' ? req.query.taskId : undefined,
    assessmentId: typeof req.query.assessmentId === 'string' ? req.query.assessmentId : undefined,
    visibility: typeof req.query.visibility === 'string' ? req.query.visibility : undefined,
    testCategory: typeof req.query.testCategory === 'string' ? req.query.testCategory : undefined,
  });
  res.json({ success: true, data });
}));

router.post('/tests', asyncHandler(async (req: any, res) => {
  const taskId = String(req.body?.taskId || '').trim();
  if (!taskId) { res.status(400).json({ success: false, error: 'taskId is required' }); return; }
  const data = await assessmentService.createTestCaseAdmin(taskId, req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.put('/tests/:testId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateTestCaseAdmin(String(req.params.testId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/tests/:testId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.deleteTestCaseAdmin(String(req.params.testId), req.user.userId);
  res.json({ success: true, data });
}));

// ---- Environment templates ----
router.get('/environments', asyncHandler(async (_req: any, res) => {
  const data = await envTemplateService.listEnvironmentTemplates();
  res.json({ success: true, data });
}));

router.get('/environments/:id', asyncHandler(async (req: any, res) => {
  const data = await envTemplateService.getEnvironmentTemplate(String(req.params.id));
  res.json({ success: true, data });
}));

router.post('/environments', asyncHandler(async (req: any, res) => {
  const data = await envTemplateService.createEnvironmentTemplate(req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.put('/environments/:id', asyncHandler(async (req: any, res) => {
  const data = await envTemplateService.updateEnvironmentTemplate(String(req.params.id), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/environments/:id', asyncHandler(async (req: any, res) => {
  const data = await envTemplateService.deleteEnvironmentTemplate(String(req.params.id), req.user.userId);
  res.json({ success: true, data });
}));

// ---- Attempts, analytics, audit, seed ----
router.get('/attempts', asyncHandler(async (req, res) => {
  const data = await attemptService.listAdminAttempts({
    userId: typeof req.query.userId === 'string' ? req.query.userId : undefined,
    assessmentId: typeof req.query.assessmentId === 'string' ? req.query.assessmentId : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    page: Number(req.query.page) || 1,
    limit: Number(req.query.limit) || 20,
  });
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId', asyncHandler(async (req, res) => {
  const data = await attemptService.getAdminAttempt(String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.get('/analytics', asyncHandler(async (_req, res) => {
  const data = await attemptService.getAdminAnalytics();
  res.json({ success: true, data });
}));

router.get('/audit-logs', asyncHandler(async (req, res) => {
  const data = await listAuditLog({
    entityType: typeof req.query.entityType === 'string' ? req.query.entityType : undefined,
    entityId: typeof req.query.entityId === 'string' ? req.query.entityId : undefined,
    action: typeof req.query.action === 'string' ? req.query.action : undefined,
    limit: Number(req.query.limit) || 50,
  });
  res.json({ success: true, data });
}));

router.post('/seed', asyncHandler(async (req: any, res) => {
  const data = await seedDevOps(req.user.userId);
  res.json({ success: true, data });
}));

export default router;
