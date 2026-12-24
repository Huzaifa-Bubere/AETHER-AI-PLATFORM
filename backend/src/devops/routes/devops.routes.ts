import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler';
import { assessmentLimiter, evaluationLimiter, aiLimiter } from '../../middleware/rateLimiter';
import { getUserAssessment, listUserAssessments } from '../services/assessment.service';
import {
  checkTask, createAttemptFile, createAttemptFolder, deleteAttemptFile, getAttempt, getAttemptTasks,
  getEnvironmentStatus, getHistory, getHints, getResult, listAttemptFiles, readAttemptFile,
  renameAttemptFile, requestAiAssistance, resetEnvironment, saveAttempt, startAttempt,
  startEnvironment, submitAttempt, terminalConnect, terminalExecute,
} from '../services/attempt.service';

const router = Router();
router.use(assessmentLimiter);

// ---- Assessments ----
router.get('/assessments', asyncHandler(async (req: any, res) => {
  const q = req.query || {};
  const data = await listUserAssessments(req.user.userId, {
    difficulty: typeof q.difficulty === 'string' ? q.difficulty : undefined,
    category: typeof q.category === 'string' ? q.category : undefined,
    technology: typeof q.technology === 'string' ? q.technology : undefined,
    duration: typeof q.duration === 'string' ? q.duration : undefined,
    status: typeof q.status === 'string' ? q.status : undefined,
    search: typeof q.search === 'string' ? q.search : undefined,
  });
  res.json({ success: true, data });
}));

router.get('/assessments/:assessmentId', asyncHandler(async (req: any, res) => {
  const data = await getUserAssessment(req.user.userId, String(req.params.assessmentId));
  res.json({ success: true, data });
}));

// ---- Attempts ----
router.post('/attempts/start', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await startAttempt(req.user.userId, req.body ?? {});
  res.status(data.resumed ? 200 : 201).json({ success: true, data });
}));

router.get('/history', asyncHandler(async (req: any, res) => {
  const data = await getHistory(req.user.userId, Number(req.query.limit) || 30);
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId', asyncHandler(async (req: any, res) => {
  const data = await getAttempt(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/tasks', asyncHandler(async (req: any, res) => {
  const data = await getAttemptTasks(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/tasks/:taskId/check', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await checkTask(req.user.userId, String(req.params.attemptId), String(req.params.taskId));
  res.json({ success: true, data });
}));

// ---- Environment lifecycle ----
router.post('/attempts/:attemptId/environment/start', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await startEnvironment(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/environment/status', asyncHandler(async (req: any, res) => {
  const data = await getEnvironmentStatus(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

// ---- Terminal ----
router.post('/attempts/:attemptId/terminal/connect', asyncHandler(async (req: any, res) => {
  const data = await terminalConnect(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/terminal/execute', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await terminalExecute(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

// ---- Files ----
router.get('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const data = await listAttemptFiles(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/files/content', asyncHandler(async (req: any, res) => {
  const filePath = String(req.query.path || req.query.filePath || '');
  const data = await readAttemptFile(req.user.userId, String(req.params.attemptId), filePath);
  res.json({ success: true, data });
}));

router.get('/attempts/:attemptId/files/content/*filePath', asyncHandler(async (req: any, res) => {
  const filePath = String(req.params.filePath || req.params[0] || '');
  const data = await readAttemptFile(req.user.userId, String(req.params.attemptId), filePath);
  res.json({ success: true, data });
}));

router.put('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const data = await saveAttempt(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const data = await createAttemptFile(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.status(201).json({ success: true, data });
}));

router.post('/attempts/:attemptId/files/folder', asyncHandler(async (req: any, res) => {
  const data = await createAttemptFolder(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.status(201).json({ success: true, data });
}));

router.post('/attempts/:attemptId/files/rename', asyncHandler(async (req: any, res) => {
  const data = await renameAttemptFile(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.delete('/attempts/:attemptId/files', asyncHandler(async (req: any, res) => {
  const filePath = String(req.query.path || '');
  const data = await deleteAttemptFile(req.user.userId, String(req.params.attemptId), filePath);
  res.json({ success: true, data });
}));

router.delete('/attempts/:attemptId/files/*filePath', asyncHandler(async (req: any, res) => {
  const filePath = String(req.params.filePath || req.params[0] || '');
  const data = await deleteAttemptFile(req.user.userId, String(req.params.attemptId), filePath);
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/reset', evaluationLimiter, asyncHandler(async (req: any, res) => {
  const data = await resetEnvironment(req.user.userId, String(req.params.attemptId));
  res.json({ success: true, data });
}));

// ---- Hints, AI, submit, result ----
router.post('/attempts/:attemptId/hints', asyncHandler(async (req: any, res) => {
  const data = await getHints(req.user.userId, String(req.params.attemptId), req.body ?? {});
  res.json({ success: true, data });
}));

router.post('/attempts/:attemptId/ai-assistance', aiLimiter, asyncHandler(async (req: any, res) => {
  const data = await requestAiAssistance(req.user.userId, String(req.params.attemptId), req.body ?? {});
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

export default router;
