import { apiService } from '../../../services/api';
import type { SecAiResponse, SecAssessmentCard, SecAttemptResponse, SecAttemptView, SecCommandResult, SecSecurityCheckResponse, SecSubmitResponse } from '../types';

const unwrap = (r: any) => (r?.success === false ? ((): never => { throw new Error(r.error || r.message || 'Request failed'); })() : (r?.data ?? r));

export const securityApi = {
  listAssessments: async (filters: Record<string, string | undefined> = {}): Promise<SecAssessmentCard[]> => {
    const params: any = {};
    for (const [k, v] of Object.entries(filters)) if (v) params[k] = v;
    return unwrap(await apiService.get('/security/assessments', params));
  },
  getAssessment: async (id: string): Promise<{ assessment: any; taskCount: number }> => unwrap(await apiService.get(`/security/assessments/${id}`)),
  start: async (assessmentId: string, acceptInstructions = true): Promise<{ attempt: SecAttemptView; resumed: boolean }> =>
    unwrap(await apiService.post('/security/attempts/start', { assessmentId, acceptInstructions })),
  getAttempt: async (id: string): Promise<SecAttemptResponse> => unwrap(await apiService.get(`/security/attempts/${id}`)),
  startWorkspace: async (id: string): Promise<{ files: string[] }> => unwrap(await apiService.post(`/security/attempts/${id}/workspace/start`, {})),
  listFiles: async (id: string): Promise<{ files: string[] }> => unwrap(await apiService.get(`/security/attempts/${id}/files`)),
  readFile: async (id: string, filePath: string): Promise<{ path: string; content: string }> =>
    unwrap(await apiService.get(`/security/attempts/${id}/files/content`, { path: filePath })),
  saveFiles: async (id: string, files: Array<{ path: string; content: string }>, extra: any = {}) =>
    unwrap(await apiService.put(`/security/attempts/${id}/files`, { files, ...extra })),
  createFile: async (id: string, path: string, content = '') => unwrap(await apiService.post(`/security/attempts/${id}/files`, { path, content })),
  createFolder: async (id: string, path: string) => unwrap(await apiService.post(`/security/attempts/${id}/files/folder`, { path })),
  renameFile: async (id: string, fromPath: string, toPath: string) => unwrap(await apiService.post(`/security/attempts/${id}/files/rename`, { fromPath, toPath })),
  deleteFile: async (id: string, filePath: string) => unwrap(await apiService.delete(`/security/attempts/${id}/files?path=${encodeURIComponent(filePath)}`)),
  reset: async (id: string) => unwrap(await apiService.post(`/security/attempts/${id}/reset`, {})),
  run: async (id: string, payload: { target: 'command' | 'build' | 'run' | 'test'; command?: string }): Promise<{ target: string; result: SecCommandResult; passed?: boolean }> =>
    unwrap(await apiService.post(`/security/attempts/${id}/run`, payload)),
  securityCheck: async (id: string): Promise<SecSecurityCheckResponse> => unwrap(await apiService.post(`/security/attempts/${id}/security-check`, {}, { timeout: 90000 })),
  submitTask: async (id: string, payload: { files: Array<{ path: string; content: string }>; findings: any[]; timeSpentSeconds?: number }): Promise<SecSubmitResponse> =>
    unwrap(await apiService.post(`/security/attempts/${id}/submit`, payload, { timeout: 300000 })),
  aiAssist: async (id: string, payload: { type: string; message: string; filePath?: string; code?: string }): Promise<SecAiResponse> =>
    unwrap(await apiService.post(`/security/attempts/${id}/ai-assistance`, payload, { timeout: 60000 })),
  result: async (id: string): Promise<any> => unwrap(await apiService.get(`/security/attempts/${id}/result`)),
  history: async (): Promise<any> => unwrap(await apiService.get('/security/history')),
};

export const securityAdminApi = {
  listAssessments: async (params: any = {}) => unwrap(await apiService.get('/admin/security/assessments', params)),
  getAssessment: async (id: string) => unwrap(await apiService.get(`/admin/security/assessments/${id}`)),
  createAssessment: async (payload: any) => unwrap(await apiService.post('/admin/security/assessments', payload)),
  updateAssessment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/security/assessments/${id}`, payload)),
  deleteAssessment: async (id: string) => unwrap(await apiService.delete(`/admin/security/assessments/${id}`)),
  publishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/security/assessments/${id}/publish`, {})),
  unpublishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/security/assessments/${id}/unpublish`, {})),
  archiveAssessment: async (id: string) => unwrap(await apiService.post(`/admin/security/assessments/${id}/archive`, {})),
  duplicateAssessment: async (id: string) => unwrap(await apiService.post(`/admin/security/assessments/${id}/duplicate`, {})),
  previewAssessment: async (id: string) => unwrap(await apiService.get(`/admin/security/assessments/${id}/preview`)),
  createTask: async (assessmentId: string, payload: any) => unwrap(await apiService.post(`/admin/security/assessments/${assessmentId}/tasks`, payload)),
  updateTask: async (taskId: string, payload: any) => unwrap(await apiService.put(`/admin/security/tasks/${taskId}`, payload)),
  deleteTask: async (taskId: string) => unwrap(await apiService.delete(`/admin/security/tasks/${taskId}`)),
  listTests: async (params: any = {}) => unwrap(await apiService.get('/admin/security/tests', params)),
  createTest: async (payload: any) => unwrap(await apiService.post('/admin/security/tests', payload)),
  updateTest: async (testId: string, payload: any) => unwrap(await apiService.put(`/admin/security/tests/${testId}`, payload)),
  deleteTest: async (testId: string) => unwrap(await apiService.delete(`/admin/security/tests/${testId}`)),
  listAttempts: async (params: any = {}) => unwrap(await apiService.get('/admin/security/attempts', params)),
  getAttempt: async (id: string) => unwrap(await apiService.get(`/admin/security/attempts/${id}`)),
  analytics: async () => unwrap(await apiService.get('/admin/security/analytics')),
  auditLogs: async (params: any = {}) => unwrap(await apiService.get('/admin/security/audit-logs', params)),
  seed: async () => unwrap(await apiService.post('/admin/security/seed', {}, { timeout: 300000 })),
};
