import { apiService } from '../../../services/api';
import type {
  AdminAnalytics,
  AdminAttemptDetail,
  AdminAttemptSummary,
  AdminProblem,
  DebuggingAttempt,
  DebuggingListingResponse,
  DebuggingProblemDetail,
  HistoryResponse,
  ResultData,
  RunCodeResponse,
} from '../types';

const unwrap = (r: any) => {
  if (r?.success === false) throw new Error(r.error || r.message || 'Request failed');
  return r?.data ?? r;
};

export interface SubmissionPayload {
  language: string;
  sourceCode?: string;
  files?: Array<{ name: string; content: string }>;
}

export const debuggingApi = {
  listProblems: async (params?: {
    difficulty?: string;
    topic?: string;
    language?: string;
    search?: string;
  }): Promise<DebuggingListingResponse> => unwrap(await apiService.get('/debugging/problems', params)),

  getProblem: async (problemId: string): Promise<DebuggingProblemDetail> =>
    unwrap(await apiService.get(`/debugging/problems/${problemId}`)),

  startProblem: async (problemId: string, language?: string): Promise<{ attempt: DebuggingAttempt; resumed: boolean; expired?: boolean }> =>
    unwrap(await apiService.post(`/debugging/problems/${problemId}/start`, language ? { language } : {})),

  getAttempt: async (attemptId: string): Promise<{ attempt: DebuggingAttempt }> =>
    unwrap(await apiService.get(`/debugging/attempts/${attemptId}`)),

  saveAttempt: async (attemptId: string, payload: SubmissionPayload): Promise<{
    savedAt: string;
    serverTime: string;
    timeRemainingSeconds: number;
    language: string;
  }> => unwrap(await apiService.put(`/debugging/attempts/${attemptId}/save`, payload)),

  runCode: async (attemptId: string, payload: SubmissionPayload): Promise<RunCodeResponse> =>
    unwrap(await apiService.post(`/debugging/attempts/${attemptId}/run`, payload)),

  revealHint: async (attemptId: string, hintIndex: number): Promise<{
    hintIndex: number;
    hintId: string;
    text: string;
    penaltyMarks: number;
    alreadyRevealed: boolean;
    hints: DebuggingAttempt['hints'];
  }> => unwrap(await apiService.post(`/debugging/attempts/${attemptId}/hints`, { hintIndex })),

  submitAttempt: async (attemptId: string, payload: SubmissionPayload): Promise<ResultData> =>
    unwrap(await apiService.post(`/debugging/attempts/${attemptId}/submit`, payload)),

  getResult: async (attemptId: string): Promise<ResultData> =>
    unwrap(await apiService.get(`/debugging/attempts/${attemptId}/result`)),

  history: async (): Promise<HistoryResponse> => unwrap(await apiService.get('/debugging/history')),
};

export const debuggingAdminApi = {
  listProblems: async (params?: { search?: string; status?: string; topic?: string }): Promise<AdminProblem[]> =>
    unwrap(await apiService.get('/admin/debugging/problems', params)),
  getProblem: async (id: string): Promise<AdminProblem> =>
    unwrap(await apiService.get(`/admin/debugging/problems/${id}`)),
  createProblem: async (payload: any): Promise<AdminProblem> =>
    unwrap(await apiService.post('/admin/debugging/problems', payload)),
  updateProblem: async (id: string, payload: any): Promise<AdminProblem> =>
    unwrap(await apiService.put(`/admin/debugging/problems/${id}`, payload)),
  deleteProblem: async (id: string): Promise<{ archived: boolean; deleted: boolean; message: string }> =>
    unwrap(await apiService.delete(`/admin/debugging/problems/${id}`)),
  publishProblem: async (id: string): Promise<AdminProblem> =>
    unwrap(await apiService.post(`/admin/debugging/problems/${id}/publish`)),
  unpublishProblem: async (id: string): Promise<AdminProblem> =>
    unwrap(await apiService.post(`/admin/debugging/problems/${id}/unpublish`)),
  duplicateProblem: async (id: string): Promise<AdminProblem> =>
    unwrap(await apiService.post(`/admin/debugging/problems/${id}/duplicate`)),
  archiveProblem: async (id: string): Promise<AdminProblem> =>
    unwrap(await apiService.post(`/admin/debugging/problems/${id}/archive`)),
  addTestCases: async (id: string, testCases: any[]): Promise<AdminProblem> =>
    unwrap(await apiService.post(`/admin/debugging/problems/${id}/test-cases`, { testCases })),
  updateEvaluation: async (id: string, evaluationConfig: any): Promise<AdminProblem> =>
    unwrap(await apiService.put(`/admin/debugging/problems/${id}/evaluation`, { evaluationConfig })),
  previewProblem: async (id: string): Promise<DebuggingProblemDetail> =>
    unwrap(await apiService.get(`/admin/debugging/problems/${id}/preview`)),
  listAttempts: async (params?: { problemId?: string; status?: string; userId?: string; page?: number; limit?: number }): Promise<{
    attempts: AdminAttemptSummary[];
    pagination: { page: number; limit: number; total: number; pages: number };
  }> => unwrap(await apiService.get('/admin/debugging/attempts', params)),
  getAttempt: async (id: string): Promise<AdminAttemptDetail> =>
    unwrap(await apiService.get(`/admin/debugging/attempts/${id}`)),
  analytics: async (): Promise<AdminAnalytics> =>
    unwrap(await apiService.get('/admin/debugging/analytics')),
  seed: async (): Promise<any> => unwrap(await apiService.post('/admin/debugging/seed')),
};
