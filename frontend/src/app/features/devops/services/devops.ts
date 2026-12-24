import { apiService } from '../../../services/api';
import type {
  DoAiResponse, DoAssessmentCard, DoAttemptResponse, DoAttemptView, DoCheckResponse,
  DoEnvironmentInfo, DoSubmitResponse, DoTerminalResult,
} from '../types';

const unwrap = (r: any) => (r?.success === false ? ((): never => { throw new Error(r.error || r.message || 'Request failed'); })() : (r?.data ?? r));

export const devopsApi = {
  listAssessments: async (filters: Record<string, string | undefined> = {}): Promise<DoAssessmentCard[]> => {
    const params: any = {};
    for (const [k, v] of Object.entries(filters)) if (v) params[k] = v;
    return unwrap(await apiService.get('/devops/assessments', params));
  },
  getAssessment: async (id: string): Promise<{ assessment: any; taskCount: number }> => unwrap(await apiService.get(`/devops/assessments/${id}`)),
  start: async (assessmentId: string, acceptInstructions = true): Promise<{ attempt: DoAttemptView; resumed: boolean }> =>
    unwrap(await apiService.post('/devops/attempts/start', { assessmentId, acceptInstructions })),
  getAttempt: async (id: string): Promise<DoAttemptResponse> => unwrap(await apiService.get(`/devops/attempts/${id}`)),
  startEnvironment: async (id: string): Promise<DoEnvironmentInfo> => unwrap(await apiService.post(`/devops/attempts/${id}/environment/start`, {})),
  environmentStatus: async (id: string): Promise<DoEnvironmentInfo> => unwrap(await apiService.get(`/devops/attempts/${id}/environment/status`)),
  terminalConnect: async (id: string): Promise<any> => unwrap(await apiService.post(`/devops/attempts/${id}/terminal/connect`, {})),
  terminalExecute: async (id: string, command: string, timeoutMs?: number): Promise<DoTerminalResult> =>
    unwrap(await apiService.post(`/devops/attempts/${id}/terminal/execute`, { command, timeoutMs }, { timeout: 45000 })),
  listFiles: async (id: string): Promise<{ files: string[]; cwd?: string }> => unwrap(await apiService.get(`/devops/attempts/${id}/files`)),
  readFile: async (id: string, path: string): Promise<{ path: string; content: string }> =>
    unwrap(await apiService.get(`/devops/attempts/${id}/files/content`, { path })),
  saveFiles: async (id: string, files: Array<{ path: string; content: string }>) =>
    unwrap(await apiService.put(`/devops/attempts/${id}/files`, { files })),
  createFile: async (id: string, path: string, content = '') => unwrap(await apiService.post(`/devops/attempts/${id}/files`, { path, content })),
  createFolder: async (id: string, path: string) => unwrap(await apiService.post(`/devops/attempts/${id}/files/folder`, { path })),
  renameFile: async (id: string, fromPath: string, toPath: string) => unwrap(await apiService.post(`/devops/attempts/${id}/files/rename`, { fromPath, toPath })),
  deleteFile: async (id: string, filePath: string) => unwrap(await apiService.delete(`/devops/attempts/${id}/files?path=${encodeURIComponent(filePath)}`)),
  reset: async (id: string) => unwrap(await apiService.post(`/devops/attempts/${id}/reset`, {})),
  getTasks: async (id: string): Promise<{ currentTask: string; tasks: any[] }> => unwrap(await apiService.get(`/devops/attempts/${id}/tasks`)),
  checkTask: async (id: string, taskId: string): Promise<DoCheckResponse> =>
    unwrap(await apiService.post(`/devops/attempts/${id}/tasks/${taskId}/check`, {}, { timeout: 90000 })),
  hints: async (id: string, payload: { taskId?: string; count?: number; revealAll?: boolean } = {}): Promise<any> =>
    unwrap(await apiService.post(`/devops/attempts/${id}/hints`, payload)),
  aiAssist: async (id: string, payload: { type: string; message?: string; filePath?: string }): Promise<DoAiResponse> =>
    unwrap(await apiService.post(`/devops/attempts/${id}/ai-assistance`, payload, { timeout: 60000 })),
  submit: async (id: string, payload: { files?: Array<{ path: string; content: string }>; idempotencyKey?: string } = {}): Promise<DoSubmitResponse> =>
    unwrap(await apiService.post(`/devops/attempts/${id}/submit`, payload, { timeout: 300000 })),
  result: async (id: string): Promise<any> => unwrap(await apiService.get(`/devops/attempts/${id}/result`)),
  history: async (): Promise<any> => unwrap(await apiService.get('/devops/history')),
};

export const devopsAdminApi = {
  listAssessments: async (params: any = {}) => unwrap(await apiService.get('/admin/devops/assessments', params)),
  getAssessment: async (id: string) => unwrap(await apiService.get(`/admin/devops/assessments/${id}`)),
  createAssessment: async (payload: any) => unwrap(await apiService.post('/admin/devops/assessments', payload)),
  updateAssessment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/devops/assessments/${id}`, payload)),
  deleteAssessment: async (id: string) => unwrap(await apiService.delete(`/admin/devops/assessments/${id}`)),
  publishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/devops/assessments/${id}/publish`, {})),
  unpublishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/devops/assessments/${id}/unpublish`, {})),
  archiveAssessment: async (id: string) => unwrap(await apiService.post(`/admin/devops/assessments/${id}/archive`, {})),
  duplicateAssessment: async (id: string) => unwrap(await apiService.post(`/admin/devops/assessments/${id}/duplicate`, {})),
  previewAssessment: async (id: string) => unwrap(await apiService.get(`/admin/devops/assessments/${id}/preview`)),
  createTask: async (assessmentId: string, payload: any) => unwrap(await apiService.post(`/admin/devops/assessments/${assessmentId}/tasks`, payload)),
  updateTask: async (taskId: string, payload: any) => unwrap(await apiService.put(`/admin/devops/tasks/${taskId}`, payload)),
  duplicateTask: async (taskId: string) => unwrap(await apiService.post(`/admin/devops/tasks/${taskId}/duplicate`, {})),
  deleteTask: async (taskId: string) => unwrap(await apiService.delete(`/admin/devops/tasks/${taskId}`)),
  listTests: async (params: any = {}) => unwrap(await apiService.get('/admin/devops/tests', params)),
  createTest: async (payload: any) => unwrap(await apiService.post('/admin/devops/tests', payload)),
  updateTest: async (testId: string, payload: any) => unwrap(await apiService.put(`/admin/devops/tests/${testId}`, payload)),
  deleteTest: async (testId: string) => unwrap(await apiService.delete(`/admin/devops/tests/${testId}`)),
  listEnvironments: async () => unwrap(await apiService.get('/admin/devops/environments')),
  createEnvironment: async (payload: any) => unwrap(await apiService.post('/admin/devops/environments', payload)),
  updateEnvironment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/devops/environments/${id}`, payload)),
  deleteEnvironment: async (id: string) => unwrap(await apiService.delete(`/admin/devops/environments/${id}`)),
  listAttempts: async (params: any = {}) => unwrap(await apiService.get('/admin/devops/attempts', params)),
  getAttempt: async (id: string) => unwrap(await apiService.get(`/admin/devops/attempts/${id}`)),
  analytics: async () => unwrap(await apiService.get('/admin/devops/analytics')),
  auditLogs: async (params: any = {}) => unwrap(await apiService.get('/admin/devops/audit-logs', params)),
  seed: async () => unwrap(await apiService.post('/admin/devops/seed', {}, { timeout: 300000 })),
};
