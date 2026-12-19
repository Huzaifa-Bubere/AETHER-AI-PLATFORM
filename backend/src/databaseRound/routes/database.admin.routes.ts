import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import logger from '../../utils/logger';
import * as assessmentService from '../services/assessment.service';
import * as attemptService from '../services/attempt.service';
import { seedDatabaseRound } from '../services/seed.service';
import { validateSchemaDefinition } from '../services/sqlEngine.service';
import { normalizeSchema, createHttpError } from '../services/utils';

const router = Router();

// ---- Assessments ----
router.get('/assessments', asyncHandler(async (req, res) => {
  const data = await assessmentService.listAssessmentsAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ success: true, data });
}));

router.post('/assessments', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createAssessment(req.body || {}, req.user.userId);
  logger.info(`[database-round] admin ${req.user.userId} created assessment ${data._id}`);
  res.status(201).json({ success: true, data });
}));

router.get('/assessments/:assessmentId', asyncHandler(async (req, res) => {
  const data = await assessmentService.getAssessmentAdmin(String(req.params.assessmentId));
  res.json({ success: true, data });
}));

router.put('/assessments/:assessmentId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateAssessment(String(req.params.assessmentId), req.body || {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/assessments/:assessmentId', asyncHandler(async (req, res) => {
  const data = await assessmentService.deleteAssessment(String(req.params.assessmentId));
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

router.put('/assessments/:assessmentId/evaluation', asyncHandler(async (req: any, res) => {
  const current = await assessmentService.getAssessmentAdmin(String(req.params.assessmentId));
  const incoming = req.body?.evaluationConfig ?? req.body ?? {};
  const evaluationConfig = { ...(current.evaluationConfig || {}), ...incoming };
  const data = await assessmentService.updateAssessment(String(req.params.assessmentId), { evaluationConfig }, req.user.userId);
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/test-cases', asyncHandler(async (req: any, res) => {
  const current = await assessmentService.getAssessmentAdmin(String(req.params.assessmentId));
  const incoming = Array.isArray(req.body?.testCases) ? req.body.testCases : [req.body?.testCase ?? req.body];
  if (!incoming.length || incoming.some((t: any) => !t)) throw createHttpError(400, 'testCase or testCases is required');
  const publicTests = [...(current.testConfig?.publicTests || [])];
  const hiddenTests = [...(current.testConfig?.hiddenTests || [])];
  for (const tc of incoming) {
    const isHidden = tc.hidden === true || tc.visibility === 'hidden';
    if (isHidden) hiddenTests.push(tc); else publicTests.push(tc);
  }
  const data = await assessmentService.updateAssessment(String(req.params.assessmentId), {
    testConfig: { ...(current.testConfig || {}), publicTests, hiddenTests },
  }, req.user.userId);
  res.status(201).json({ success: true, data });
}));

// ---- Schema templates ----
router.get('/schemas', asyncHandler(async (_req, res) => {
  const data = await assessmentService.listSchemaTemplates();
  res.json({ success: true, data });
}));

router.post('/schemas', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createSchemaTemplate(req.body || {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.post('/schemas/validate', asyncHandler(async (req, res) => {
  const schema = normalizeSchema(req.body?.schema || req.body || {});
  const data = validateSchemaDefinition(schema);
  res.json({ success: true, data: { ...data, schema } });
}));

router.put('/schemas/:schemaId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateSchemaTemplate(String(req.params.schemaId), req.body || {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/schemas/:schemaId', asyncHandler(async (req, res) => {
  const data = await assessmentService.deleteSchemaTemplate(String(req.params.schemaId));
  res.json({ success: true, data });
}));

// ---- Datasets ----
router.get('/datasets', asyncHandler(async (_req, res) => {
  const data = await assessmentService.listDatasets();
  res.json({ success: true, data });
}));

router.post('/datasets', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createDataset(req.body || {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.delete('/datasets/:datasetId', asyncHandler(async (req, res) => {
  const data = await assessmentService.deleteDataset(String(req.params.datasetId));
  res.json({ success: true, data });
}));

// ---- Attempts + analytics ----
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

router.post('/seed', asyncHandler(async (req: any, res) => {
  const data = await seedDatabaseRound(req.user.userId);
  res.json({ success: true, data });
}));

export default router;
