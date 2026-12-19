import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import { assessmentLimiter, evaluationLimiter } from '../../middleware/rateLimiter';
import { getUserAssessment, listUserAssessments } from '../services/assessment.service';
import {
  executeAttemptQuery,
  executeAttemptSchema,
  explainAttemptQuery,
  getAttempt,
  getHistory,
  getResult,
  revealAttemptHint,
  saveAttempt,
  startAttempt,
  submitAttempt,
  validateAttemptQuery,
  validateAttemptSchema,
} from '../services/attempt.service';

const router = Router();
router.use(assessmentLimiter);

router.get('/assessments', asyncHandler(async (req: any, res) => {
  const data = await listUserAssessments(req.user.userId, {
    difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    engine: typeof req.query.engine === 'string' ? req.query.engine : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  res.json({ success: true, data });
}));

router.get('/assessments/:assessmentId', asyncHandler(async (req: any, res) => {
  const data = await getUserAssessment(req.user.userId, String(req.params.assessmentId));
  res.json({ success: true, data });
}));

router.post('/assessments/:assessmentId/start', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await startAttempt(req.user.userId, String(req.params.assessmentId));
  res.status(data.resumed ? 200 : 201).json({ success: true, data });
}));

router.get('/attempts/:attemptId', asyncHandler(async (req: any, res) => {
  const data = await getAttempt(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.put('/attempts/:attemptId/save', asyncHandler(async (req: any, res) => {
  const data = await saveAttempt(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/query/execute', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await executeAttemptQuery(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/query/validate', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await validateAttemptQuery(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/query/explain', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await explainAttemptQuery(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/schema/validate', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await validateAttemptSchema(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/schema/execute', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await executeAttemptSchema(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/hints/:hintId', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await revealAttemptHint(req.user.userId, String(req.params.attemptId), String(req.params.hintId));
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/submit', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await submitAttempt(req.user.userId, String(req.params.attemptId), req.body || {});
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/result', asyncHandler(async (req: any, res) => {
  const data = await getResult(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.get('/history', asyncHandler(async (req: any, res) => {
  const data = await getHistory(req.user.userId, Number(req.query.limit) || 30);
  res.json({ success: true, data });
}));

export default router;
