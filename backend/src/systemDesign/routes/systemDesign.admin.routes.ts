import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import {
  archiveAssessment,
  createAssessment,
  deleteAssessment,
  duplicateAssessment,
  getAdminAnalytics,
  getAssessmentAdmin,
  getAttemptAdmin,
  listAssessmentsAdmin,
  listAttemptsAdmin,
  publishAssessment,
  unpublishAssessment,
  updateAssessment,
  validateStarterPreview,
} from '../services/assessment.service';
import {
  createComponentAdmin,
  deleteComponentAdmin,
  listComponentsAdmin,
  updateComponentAdmin,
} from '../services/component.service';
import { seedSystemDesign } from '../services/seed.service';
import logger from '../../utils/logger';

/**
 * Admin System Design management API.
 * Mounted under /api/admin/system-design with authenticateToken + requireAdmin.
 */
const router = Router();

// ── Assessments ──────────────────────────────────────────────────────────────

router.get(
  '/assessments',
  asyncHandler(async (req, res) => {
    const data = await listAssessmentsAdmin({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ success: true, data });
  }),
);

router.post(
  '/assessments',
  asyncHandler(async (req: any, res) => {
    const created = await createAssessment(req.body, req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} created assessment ${created._id}`);
    res.status(201).json({ success: true, data: created });
  }),
);

router.get(
  '/assessments/:assessmentId',
  asyncHandler(async (req, res) => {
    const data = await getAssessmentAdmin(String(req.params.assessmentId));
    res.json({ success: true, data });
  }),
);

router.put(
  '/assessments/:assessmentId',
  asyncHandler(async (req: any, res) => {
    const updated = await updateAssessment(String(req.params.assessmentId), req.body, req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} updated assessment ${req.params.assessmentId}`);
    res.json({ success: true, data: updated });
  }),
);

router.delete(
  '/assessments/:assessmentId',
  asyncHandler(async (req: any, res) => {
    const data = await deleteAssessment(String(req.params.assessmentId));
    logger.info(`[system-design] admin ${req.user.userId} deleted assessment ${req.params.assessmentId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/assessments/:assessmentId/duplicate',
  asyncHandler(async (req: any, res) => {
    const data = await duplicateAssessment(String(req.params.assessmentId), req.user.userId);
    res.status(201).json({ success: true, data });
  }),
);

router.post(
  '/assessments/:assessmentId/publish',
  asyncHandler(async (req: any, res) => {
    const data = await publishAssessment(String(req.params.assessmentId), req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} published assessment ${req.params.assessmentId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/assessments/:assessmentId/unpublish',
  asyncHandler(async (req: any, res) => {
    const data = await unpublishAssessment(String(req.params.assessmentId), req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} unpublished assessment ${req.params.assessmentId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/assessments/:assessmentId/archive',
  asyncHandler(async (req: any, res) => {
    const data = await archiveAssessment(String(req.params.assessmentId), req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} archived assessment ${req.params.assessmentId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/starter-diagram/preview',
  asyncHandler(async (req, res) => {
    const data = await validateStarterPreview(req.body?.diagram);
    res.json({ success: true, data });
  }),
);

// ── Component library ────────────────────────────────────────────────────────

router.get(
  '/components',
  asyncHandler(async (_req, res) => {
    const data = await listComponentsAdmin();
    res.json({ success: true, data });
  }),
);

router.post(
  '/components',
  asyncHandler(async (req: any, res) => {
    const data = await createComponentAdmin(req.body, req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} created component ${data.key}`);
    res.status(201).json({ success: true, data });
  }),
);

router.put(
  '/components/:componentId',
  asyncHandler(async (req: any, res) => {
    const data = await updateComponentAdmin(String(req.params.componentId), req.body, req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} updated component ${req.params.componentId}`);
    res.json({ success: true, data });
  }),
);

router.delete(
  '/components/:componentId',
  asyncHandler(async (req: any, res) => {
    const data = await deleteComponentAdmin(String(req.params.componentId));
    logger.info(`[system-design] admin ${req.user.userId} removed component ${req.params.componentId}`);
    res.json({ success: true, data });
  }),
);

// ── Attempts ─────────────────────────────────────────────────────────────────

router.get(
  '/attempts',
  asyncHandler(async (req, res) => {
    const data = await listAttemptsAdmin({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      assessmentId: typeof req.query.assessmentId === 'string' ? req.query.assessmentId : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId',
  asyncHandler(async (req, res) => {
    const data = await getAttemptAdmin(String(req.params.attemptId));
    res.json({ success: true, data });
  }),
);

router.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const data = await getAdminAnalytics();
    res.json({ success: true, data });
  }),
);

router.post(
  '/seed',
  asyncHandler(async (req: any, res) => {
    const data = await seedSystemDesign(req.user.userId);
    logger.info(`[system-design] admin ${req.user.userId} ran default seed`);
    res.json({ success: true, data });
  }),
);

export default router;
