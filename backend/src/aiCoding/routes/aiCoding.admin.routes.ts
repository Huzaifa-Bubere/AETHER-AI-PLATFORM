import { Router } from 'express';
import multer from 'multer';
import { asyncHandler } from '../../middleware/errorHandler';
import logger from '../../utils/logger';
import * as assessmentService from '../services/assessment.service';
import * as projectTemplateService from '../services/projectTemplate.service';
import * as attemptService from '../services/attempt.service';
import { seedAiCoding } from '../services/seed.service';

const router = Router();
const archiveUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
const stageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

// ---- Assessments ----
router.get('/assessments', asyncHandler(async (req, res) => {
  const data = await assessmentService.listAssessmentsAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ success: true, data });
}));

router.post('/assessments', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.createAssessment(req.body ?? {}, req.user.userId);
  logger.info(`[ai-coding] admin ${req.user.userId} created assessment ${data._id}`);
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

// ---- Stages ----
router.get('/assessments/:assessmentId/stages', asyncHandler(async (req, res) => {
  const data = await assessmentService.listStagesAdmin(String(req.params.assessmentId));
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/stages', asyncHandler(async (req: any, res) => {
  const body = req.body ?? {};
  const stageType = body.stageType === 'feature' ? 'feature' : 'repair';
  const data = await assessmentService.upsertStageAdmin(String(req.params.assessmentId), stageType, body, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.put('/stages/:stageId', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.updateStageById(String(req.params.stageId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/stages/:stageId', asyncHandler(async (req, res) => {
  const data = await assessmentService.deleteStageById(String(req.params.stageId));
  res.json({ success: true, data });
}));

router.post('/stages/:stageId/tests', asyncHandler(async (req: any, res) => {
  const data = await assessmentService.addStageTestsAdmin(String(req.params.stageId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

// Upload test files from a ZIP archive for a stage (kind = hidden | visible | regression).
router.post('/stages/:stageId/tests/upload', (req: any, res, next) => {
  stageUpload.single('archive')(req, res, (err: any) => {
    if (err) {
      res.status(400).json({ success: false, error: err?.message || 'Archive upload failed' });
      return;
    }
    next();
  });
}, asyncHandler(async (req: any, res) => {
  const kind = ['hidden', 'visible', 'regression'].includes(String(req.body?.kind)) ? String(req.body.kind) : 'hidden';
  const { extractArchiveFiles } = await import('../../featureDeployment/services/projectTemplate.service');
  const tests = await extractArchiveFiles(req.file?.buffer);
  const data = await assessmentService.addStageTestsAdmin(String(req.params.stageId), { kind, tests }, req.user.userId);
  res.json({ success: true, data });
}));

// ---- Templates ----
router.get('/templates', asyncHandler(async (req, res) => {
  const data = await projectTemplateService.listTemplatesAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ success: true, data });
}));

router.post('/templates', asyncHandler(async (req: any, res) => {
  const data = await projectTemplateService.createTemplateAdmin(req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.post('/templates/upload', (req: any, res, next) => {
  archiveUpload.single('archive')(req, res, (err: any) => {
    if (err) {
      res.status(400).json({ success: false, error: err?.message || 'Archive upload failed' });
      return;
    }
    next();
  });
}, asyncHandler(async (req: any, res) => {
  const field = (name: string) => (typeof req.body?.[name] === 'string' ? req.body[name] : undefined);
  const payload = {
    name: field('name'),
    description: field('description'),
    technologyStack: field('technologyStack'),
    runtime: field('runtime'),
    buildCommand: field('buildCommand'),
    testCommand: field('testCommand'),
    previewCommand: field('previewCommand'),
    startCommand: field('startCommand'),
    allowedCommands: field('allowedCommands'),
  };
  if (!payload.name) {
    res.status(400).json({ success: false, error: 'name is required' });
    return;
  }
  const data = await projectTemplateService.createTemplateFromArchiveAdmin(payload, req.file?.buffer as Buffer, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.post('/templates/import-git', asyncHandler(async (req: any, res) => {
  const data = await projectTemplateService.importTemplateFromGitAdmin(req.body ?? {}, req.user.userId);
  res.status(201).json({ success: true, data });
}));

router.get('/templates/:templateId', asyncHandler(async (req, res) => {
  const data = await projectTemplateService.getTemplateAdmin(String(req.params.templateId));
  res.json({ success: true, data });
}));

router.put('/templates/:templateId', asyncHandler(async (req: any, res) => {
  const data = await projectTemplateService.updateTemplateAdmin(String(req.params.templateId), req.body ?? {}, req.user.userId);
  res.json({ success: true, data });
}));

router.delete('/templates/:templateId', asyncHandler(async (req, res) => {
  const data = await projectTemplateService.deleteTemplateAdmin(String(req.params.templateId));
  res.json({ success: true, data });
}));

router.post('/templates/:templateId/validate', asyncHandler(async (req, res) => {
  const data = await projectTemplateService.validateTemplateAdmin(String(req.params.templateId));
  res.json({ success: true, data });
}));

router.post('/templates/:templateId/publish', asyncHandler(async (req, res) => {
  const data = await projectTemplateService.publishTemplateAdmin(String(req.params.templateId));
  res.json({ success: true, data });
}));

// ---- Attempts, transition approval, analytics, seed ----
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

router.post('/attempts/:attemptId/transition/approve', asyncHandler(async (req: any, res) => {
  const data = await attemptService.approveStageTransition(String(req.params.attemptId), req.user.userId);
  res.json({ success: true, data });
}));

router.get('/analytics', asyncHandler(async (_req, res) => {
  const data = await attemptService.getAdminAnalytics();
  res.json({ success: true, data });
}));

router.post('/seed', asyncHandler(async (req: any, res) => {
  const data = await seedAiCoding(req.user.userId);
  res.json({ success: true, data });
}));

export default router;
