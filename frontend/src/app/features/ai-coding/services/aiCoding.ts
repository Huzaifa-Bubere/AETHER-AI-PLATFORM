import { apiService } from '../../../services/api';
import type {
  AcAiResponse,
  AcAssessmentCard,
  AcAttemptView,
  AcCommandResult,
  AcPreviewStart,
  AcStageResponse,
  AcSubmitResponse,
} from '../types';

const unwrap = (r: any) => (r?.success === false ? ((): never => { throw new Error(r.error || r.message || 'Request failed'); })() : (r?.data ?? r));

export const aiCodingApi = {
  listAssessments: async (filters: Record<string, string | undefined> = {}): Promise<AcAssessmentCard[]> => {
    const params: any = {};
    for (const [k, v] of Object.entries(filters)) if (v) params[k] = v;
    return unwrap(await apiService.get('/ai-coding/assessments', params));
  },
  getAssessment: async (id: string): Promise<{ assessment: any; template: any }> => unwrap(await apiService.get(`/ai-coding/assessments/${id}`)),
  start: async (assessmentId: string, acceptInstructions = true): Promise<{ attempt: AcAttemptView; resumed: boolean }> =>
    unwrap(await apiService.post('/ai-coding/attempts/start', { assessmentId, acceptInstructions })),
  getAttempt: async (id: string): Promise<{ attempt: AcAttemptView; submissions: any[] }> => unwrap(await apiService.get(`/ai-coding/attempts/${id}`)),
  getStage: async (id: string): Promise<AcStageResponse> => unwrap(await apiService.get(`/ai-coding/attempts/${id}/stage`)),
  startWorkspace: async (id: string): Promise<{ workspaceId: string; status: string; files: string[] }> =>
    unwrap(await apiService.post(`/ai-coding/attempts/${id}/workspace/start`, {})),
  listFiles: async (id: string): Promise<{ files: string[] }> => unwrap(await apiService.get(`/ai-coding/attempts/${id}/files`)),
  readFile: async (id: string, filePath: string): Promise<{ path: string; content: string }> =>
    unwrap(await apiService.get(`/ai-coding/attempts/${id}/files/content`, { path: filePath })),
  saveFiles: async (id: string, files: Array<{ path: string; content: string }>, extra: any = {}) =>
    unwrap(await apiService.put(`/ai-coding/attempts/${id}/files`, { files, ...extra })),
  createFile: async (id: string, path: string, content = '') => unwrap(await apiService.post(`/ai-coding/attempts/${id}/files`, { path, content })),
  createFolder: async (id: string, path: string) => unwrap(await apiService.post(`/ai-coding/attempts/${id}/files/folder`, { path })),
  renameFile: async (id: string, fromPath: string, toPath: string) =>
    unwrap(await apiService.post(`/ai-coding/attempts/${id}/files/rename`, { fromPath, toPath })),
  deleteFile: async (id: string, filePath: string) => unwrap(await apiService.delete(`/ai-coding/attempts/${id}/files?path=${encodeURIComponent(filePath)}`)),
  reset: async (id: string) => unwrap(await apiService.post(`/ai-coding/attempts/${id}/reset`, {})),
  run: async (id: string, payload: { target: 'command' | 'build' | 'start'; command?: string }): Promise<any> =>
    unwrap(await apiService.post(`/ai-coding/attempts/${id}/run`, payload)),
  test: async (id: string): Promise<{ test: AcCommandResult }> => unwrap(await apiService.post(`/ai-coding/attempts/${id}/test`, {})),
  startPreview: async (id: string): Promise<AcPreviewStart> => unwrap(await apiService.post(`/ai-coding/attempts/${id}/preview/start`, {})),
  stopPreview: async (id: string) => unwrap(await apiService.post(`/ai-coding/attempts/${id}/preview/stop`, {})),
  previewLogs: async (id: string): Promise<{ running: boolean; logs: string }> => unwrap(await apiService.get(`/ai-coding/attempts/${id}/preview/logs`)),
  submitStage: async (id: string, files: Array<{ path: string; content: string }>, extra: any = {}): Promise<AcSubmitResponse> =>
    unwrap(await apiService.post(`/ai-coding/attempts/${id}/stage/submit`, { files, ...extra }, { timeout: 300000 })),
  transition: async (id: string) => unwrap(await apiService.post(`/ai-coding/attempts/${id}/stage/transition`, {})),
  aiAssist: async (id: string, payload: { type: string; message: string; filePath?: string; code?: string }): Promise<AcAiResponse> =>
    unwrap(await apiService.post(`/ai-coding/attempts/${id}/ai-assistance`, payload, { timeout: 60000 })),
  result: async (id: string): Promise<any> => unwrap(await apiService.get(`/ai-coding/attempts/${id}/result`)),
  history: async (): Promise<any> => unwrap(await apiService.get('/ai-coding/history')),
};

export const aiCodingAdminApi = {
  listAssessments: async (params: any = {}) => unwrap(await apiService.get('/admin/ai-coding/assessments', params)),
  getAssessment: async (id: string) => unwrap(await apiService.get(`/admin/ai-coding/assessments/${id}`)),
  createAssessment: async (payload: any) => unwrap(await apiService.post('/admin/ai-coding/assessments', payload)),
  updateAssessment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/ai-coding/assessments/${id}`, payload)),
  deleteAssessment: async (id: string) => unwrap(await apiService.delete(`/admin/ai-coding/assessments/${id}`)),
  publishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/assessments/${id}/publish`, {})),
  unpublishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/assessments/${id}/unpublish`, {})),
  archiveAssessment: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/assessments/${id}/archive`, {})),
  duplicateAssessment: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/assessments/${id}/duplicate`, {})),
  previewAssessment: async (id: string) => unwrap(await apiService.get(`/admin/ai-coding/assessments/${id}/preview`)),
  updateStage: async (stageId: string, payload: any) => unwrap(await apiService.put(`/admin/ai-coding/stages/${stageId}`, payload)),
  upsertStage: async (assessmentId: string, stageType: string, payload: any) =>
    unwrap(await apiService.post(`/admin/ai-coding/assessments/${assessmentId}/stages`, { stageType, ...payload })),
  addStageTests: async (stageId: string, payload: any) => unwrap(await apiService.post(`/admin/ai-coding/stages/${stageId}/tests`, payload)),
  listTemplates: async (params: any = {}) => unwrap(await apiService.get('/admin/ai-coding/templates', params)),
  getTemplate: async (id: string) => unwrap(await apiService.get(`/admin/ai-coding/templates/${id}`)),
  createTemplate: async (payload: any) => unwrap(await apiService.post('/admin/ai-coding/templates', payload)),
  updateTemplate: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/ai-coding/templates/${id}`, payload)),
  deleteTemplate: async (id: string) => unwrap(await apiService.delete(`/admin/ai-coding/templates/${id}`)),
  uploadTemplate: async (formData: FormData) => unwrap(await apiService.upload('/admin/ai-coding/templates/upload', formData, 120000)),
  importGitTemplate: async (payload: any) => unwrap(await apiService.post('/admin/ai-coding/templates/import-git', payload)),
  validateTemplate: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/templates/${id}/validate`, {}, { timeout: 240000 })),
  publishTemplate: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/templates/${id}/publish`, {})),
  listAttempts: async (params: any = {}) => unwrap(await apiService.get('/admin/ai-coding/attempts', params)),
  getAttempt: async (id: string) => unwrap(await apiService.get(`/admin/ai-coding/attempts/${id}`)),
  approveTransition: async (id: string) => unwrap(await apiService.post(`/admin/ai-coding/attempts/${id}/transition/approve`, {})),
  analytics: async () => unwrap(await apiService.get('/admin/ai-coding/analytics')),
  seed: async () => unwrap(await apiService.post('/admin/ai-coding/seed', {}, { timeout: 300000 })),
};
