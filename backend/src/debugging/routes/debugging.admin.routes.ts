import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import logger from '../../utils/logger';
import {
  addTestCaseAdmin,
  archiveProblemAdmin,
  createProblemAdmin,
  deleteProblemAdmin,
  duplicateProblemAdmin,
  getAdminProblem,
  listAdminProblems,
  previewProblemAdmin,
  publishProblemAdmin,
  unpublishProblemAdmin,
  updateProblemAdmin,
} from '../services/problem.service';
import {
  getAdminAnalytics,
  getAdminAttempt,
  listAdminAttempts,
} from '../services/attempt.service';
import { seedDebuggingProblems } from '../services/seed.service';

/**
 * Admin Debugging Round API.
 * Mounted with apiLimiter + authenticateToken + requireAdmin in app.ts.
 */
const router = Router();

router.get(
  '/problems',
  asyncHandler(async (req, res) => {
    const data = await listAdminProblems({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      topic: typeof req.query.topic === 'string' ? req.query.topic : undefined,
    });
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems',
  asyncHandler(async (req: any, res) => {
    const data = await createProblemAdmin(req.body, req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} created problem ${data.slug}`);
    res.status(201).json({ success: true, data });
  }),
);

router.get(
  '/problems/:problemId',
  asyncHandler(async (req, res) => {
    const data = await getAdminProblem(String(req.params.problemId));
    res.json({ success: true, data });
  }),
);

router.put(
  '/problems/:problemId',
  asyncHandler(async (req: any, res) => {
    const data = await updateProblemAdmin(String(req.params.problemId), req.body, req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} updated problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.delete(
  '/problems/:problemId',
  asyncHandler(async (req: any, res) => {
    const data = await deleteProblemAdmin(String(req.params.problemId));
    logger.info(`[debugging] admin ${req.user.userId} deleted problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/publish',
  asyncHandler(async (req: any, res) => {
    const data = await publishProblemAdmin(String(req.params.problemId), req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} published problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/unpublish',
  asyncHandler(async (req: any, res) => {
    const data = await unpublishProblemAdmin(String(req.params.problemId), req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} unpublished problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/duplicate',
  asyncHandler(async (req: any, res) => {
    const data = await duplicateProblemAdmin(String(req.params.problemId), req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} duplicated problem ${req.params.problemId}`);
    res.status(201).json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/archive',
  asyncHandler(async (req: any, res) => {
    const data = await archiveProblemAdmin(String(req.params.problemId), req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} archived problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/test-cases',
  asyncHandler(async (req: any, res) => {
    const data = await addTestCaseAdmin(String(req.params.problemId), req.body?.testCases ?? req.body, req.user.userId);
    logger.info(`[debugging] admin ${req.user.userId} added test cases to problem ${req.params.problemId}`);
    res.status(201).json({ success: true, data });
  }),
);

router.put(
  '/problems/:problemId/evaluation',
  asyncHandler(async (req: any, res) => {
    const current: any = await getAdminProblem(String(req.params.problemId));
    const data = await updateProblemAdmin(
      String(req.params.problemId),
      { ...current, evaluationConfig: { ...(current.evaluationConfig || {}), ...(req.body?.evaluationConfig ?? req.body ?? {}) } },
      req.user.userId,
    );
    logger.info(`[debugging] admin ${req.user.userId} updated evaluation config for problem ${req.params.problemId}`);
    res.json({ success: true, data });
  }),
);

router.get(
  '/problems/:problemId/preview',
  asyncHandler(async (req, res) => {
    const data = await previewProblemAdmin(String(req.params.problemId));
    res.json({ success: true, data });
  }),
);

router.get(
  '/attempts',
  asyncHandler(async (req, res) => {
    const data = await listAdminAttempts({
      problemId: typeof req.query.problemId === 'string' ? req.query.problemId : undefined,
      userId: typeof req.query.userId === 'string' ? req.query.userId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId',
  asyncHandler(async (req, res) => {
    const data = await getAdminAttempt(String(req.params.attemptId));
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
  asyncHandler(async (_req, res) => {
    const data = await seedDebuggingProblems();
    res.json({ success: true, data });
  }),
);

export default router;
