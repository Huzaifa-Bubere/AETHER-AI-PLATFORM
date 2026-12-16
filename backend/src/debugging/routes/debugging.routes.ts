import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import { assessmentLimiter, evaluationLimiter } from '../../middleware/rateLimiter';
import { getUserProblem, listUserProblems } from '../services/problem.service';
import {
  getAttempt,
  getHistory,
  getResult,
  revealHint,
  runAttemptCode,
  saveAttempt,
  startAttempt,
  submitAttempt,
} from '../services/attempt.service';

/**
 * Candidate-facing Debugging Round API.
 * Mounted with authenticateToken + requireCandidate in app.ts.
 * Every attempt route is scoped to req.user.userId inside the service layer.
 */
const router = Router();

router.use(assessmentLimiter);

router.get(
  '/problems',
  asyncHandler(async (req: any, res) => {
    const data = await listUserProblems(req.user.userId, {
      difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
      topic: typeof req.query.topic === 'string' ? req.query.topic : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      language: typeof req.query.language === 'string' ? req.query.language : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ success: true, data });
  }),
);

router.get(
  '/problems/:problemId',
  asyncHandler(async (req: any, res) => {
    const data = await getUserProblem(req.user.userId, String(req.params.problemId));
    res.json({ success: true, data });
  }),
);

router.post(
  '/problems/:problemId/start',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await startAttempt(
      req.user.userId,
      String(req.params.problemId),
      typeof req.body?.language === 'string' ? req.body.language : undefined,
    );
    res.status(data.resumed ? 200 : 201).json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId',
  asyncHandler(async (req: any, res) => {
    const data = await getAttempt(req.user.userId, String(req.params.attemptId));
    res.json({ success: true, data });
  }),
);

router.put(
  '/attempts/:attemptId/save',
  asyncHandler(async (req: any, res) => {
    const data = await saveAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/run',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await runAttemptCode(req.user.userId, String(req.params.attemptId), req.body ?? {});
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/hints',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await revealHint(
      req.user.userId,
      String(req.params.attemptId),
      Number(req.body?.hintIndex ?? req.body?.index),
    );
    res.json({ success: true, data });
  }),
);

router.post(
  '/attempts/:attemptId/submit',
  evaluationLimiter,
  asyncHandler(async (req: any, res) => {
    const data = await submitAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
    res.json({ success: true, data });
  }),
);

router.get(
  '/attempts/:attemptId/result',
  asyncHandler(async (req: any, res) => {
    const data = await getResult(req.user.userId, String(req.params.attemptId));
    res.json({ success: true, data });
  }),
);

router.get(
  '/history',
  asyncHandler(async (req: any, res) => {
    const data = await getHistory(req.user.userId, Number(req.query.limit) || 30);
    res.json({ success: true, data });
  }),
);

export default router;
