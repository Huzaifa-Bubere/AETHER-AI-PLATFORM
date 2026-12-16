import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import { assessmentLimiter, evaluationLimiter } from '../../middleware/rateLimiter';
import {
  getUserAssessment,
  listUserAssessments,
} from '../services/assessment.service';
import {
  buildAttempt,
  getAttempt,
  getResult,
  getHistory,
  previewAttempt,
  runAttemptCommand,
  saveAttempt,
  startAttempt,
  submitAttempt,
  testAttempt,
} from '../services/attempt.service';
import * as workspace from '../services/workspace.service';

const router = Router();
router.use(assessmentLimiter);

router.get('/assessments', asyncHandler(async (req: any, res) => {
  const data = await listUserAssessments(req.user.userId, {
    difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
    technology: typeof req.query.technology === 'string' ? req.query.technology : undefined,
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
  const data = await saveAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const attempt = await getAttempt(req.user.userId, String(req.params.attemptId));
  const files = await workspace.listWorkspaceFiles(attempt.attempt.workspaceId);
  res.json({ success: true, data: { files } });
}));

router.get('/attempts/:attemptId/files/*', asyncHandler(async (req: any, res) => {
  const attemptData = await getAttempt(req.user.userId, String(req.params.attemptId));
  const filePath = String(req.params[0] || '');
  const content = await workspace.readWorkspaceFile(attemptData.attempt.workspaceId, filePath);
  res.json({ success: true, data: { path: filePath, content } });
}));

router.put('/attempts/:attemptId/files/*', asyncHandler(async (req: any, res) => {
  const attemptData = await getAttempt(req.user.userId, String(req.params.attemptId));
  const filePath = String(req.params[0] || '');
  await workspace.writeWorkspaceFile(attemptData.attempt.workspaceId, filePath, String(req.body?.content ?? ''));
  res.json({ success: true, data: { path: filePath } });
}));

router.post('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const attemptData = await getAttempt(req.user.userId, String(req.params.attemptId));
  await workspace.createWorkspaceFile(attemptData.attempt.workspaceId, String(req.body?.path || ''), String(req.body?.content ?? ''));
  res.status(201).json({ success: true, data: { path: req.body?.path } });
}));

router.delete('/attempts/:attemptId/files/*', asyncHandler(async (req: any, res) => {
  const attemptData = await getAttempt(req.user.userId, String(req.params.attemptId));
  const filePath = String(req.params[0] || '');
  await workspace.deleteWorkspaceFile(attemptData.attempt.workspaceId, filePath);
  res.json({ success: true, data: { deleted: true } });
}));

router.post('/attempts/:attemptId/commands', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await runAttemptCommand(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/build', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await buildAttempt(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/test', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await testAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/preview/start', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await previewAttempt(req.user.userId, String(req.params.attemptId), 'start');
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/preview/stop', asyncHandler(async (req: any, res) => {
  const data = await previewAttempt(req.user.userId, String(req.params.attemptId), 'stop');
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/submit', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await submitAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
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
