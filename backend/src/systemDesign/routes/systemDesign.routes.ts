import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import { assessmentLimiter, evaluationLimiter } from '../../middleware/rateLimiter';
import {
  getResult,
  getAttempt,
  getHistory,
  revealHint,
  saveAttempt,
  startAttempt,
  submitAttempt,
  validateAttempt,
} from '../services/attempt.service';
import { getUserAssessment, listUserAssessments } from '../services/assessment.service';

/**
 * Candidate-facing System Design Round API.
 * Mounted with authenticateToken + requireCandidate in app.ts.
 * Every attempt route is scoped to req.user.userId inside the service layer.
 */
const router = Router();

router.use(assessmentLimiter);

router.get(
  '/assessments',
  asyncHandler(async (req: any, res) => {
    const data = await listUserAssessments(req.user.userId, {
      difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty.toUpperCase() : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ success: true, data });
  }),
);

router.get(
  '/assessments/:assessmentId',
  asyncHandler(async (req: any, res) => {
    const data = await getUserAssessment(req.user.userId, req.params.assessmentId);
    res.json({ success: true, data });
  }),
);

router.post(
  '/assessments/:assessmentId/start',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await startAttempt(req.user.userId, req.params.assessmentId);
    res.status(data.resumed ? 200 : 201).json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId',
  asyncHandler(async (req: any, res) => {
    const data = await getAttempt(req.user.userId, req.params.attemptId);
    res.json({ success: true, data });
  }),
);

router.put(
  '/attempts/:attemptId/save',
  asyncHandler(async (req: any, res) => {
    const data = await saveAttempt(req.user.userId, req.params.attemptId, req.body?.architecture);
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/validate',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await validateAttempt(req.user.userId, req.params.attemptId, req.body?.architecture);
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/hints/:hintId/reveal',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await revealHint(req.user.userId, req.params.attemptId, String(req.params.hintId));
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/submit',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await submitAttempt(req.user.userId, req.params.attemptId, req.body?.architecture);
    res.json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId/result',
  asyncHandler(async (req: any, res) => {
    const data = await getResult(req.user.userId, req.params.attemptId);
    res.json({ success: true, data });
  }),
);

router.get(
  '/history',
  asyncHandler(async (req: any, res) => {
    const data = await getHistory(req.user.userId);
    res.json({ success: true, data });
  }),
);

export default router;
