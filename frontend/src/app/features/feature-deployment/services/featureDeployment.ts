import { apiService } from '../../../services/api';
import type { FdAssessmentCard, FdAssessmentDetail, FdAttempt, FdCommandResult, FdPreviewStart } from '../types';

const unwrap = (r: any) => (r?.success === false ? ((): never => { throw new Error(r.error || r.message || 'Request failed'); })() : (r?.data ?? r));

export const featureDeploymentApi = {
  listAssessments: async (filters: { difficulty?: string; technology?: string; search?: string } = {}): Promise<FdAssessmentCard[]> => {
    const params: any = {};
    if (filters.difficulty) params.difficulty = filters.difficulty;
    if (filters.technology) params.technology = filters.technology;
    if (filters.search) params.search = filters.search;
    return unwrap(await apiService.get('/feature-deployment/assessments', params));
  },
  getAssessment: async (id: string): Promise<FdAssessmentDetail> => unwrap(await apiService.get(`/feature-deployment/assessments/${id}`)),
  start: async (id: string): Promise<{ attempt: FdAttempt; resumed: boolean }> => unwrap(await apiService.post(`/feature-deployment/assessments/${id}/start`, {})),
  getAttempt: async (id: string): Promise<{ attempt: FdAttempt }> => unwrap(await apiService.get(`/feature-deployment/attempts/${id}`)),
  save: async (id: string, files: Array<{ path: string; content: string }>, extra: any = {}) => unwrap(await apiService.put(`/feature-deployment/attempts/${id}/save`, { files, ...extra })),
  listFiles: async (id: string): Promise<{ files: string[] }> => unwrap(await apiService.get(`/feature-deployment/attempts/${id}/files`)),
  readFile: async (id: string, filePath: string): Promise<{ path: string; content: string }> => unwrap(await apiService.get(`/feature-deployment/attempts/${id}/files/${encodeURI(filePath)}`)),
  writeFile: async (id: string, filePath: string, content: string) => unwrap(await apiService.put(`/feature-deployment/attempts/${id}/files/${encodeURI(filePath)}`, { content })),
  createFile: async (id: string, path: string, content = '') => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/files`, { path, content })),
  createFolder: async (id: string, path: string) => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/folders`, { path })),
  renameFile: async (id: string, fromPath: string, toPath: string) => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/files/rename`, { fromPath, toPath })),
  deleteFile: async (id: string, filePath: string) => unwrap(await apiService.delete(`/feature-deployment/attempts/${id}/files/${encodeURI(filePath)}`)),
  reset: async (id: string) => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/reset`, {})),
  runCommand: async (id: string, command: string): Promise<FdCommandResult> => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/commands`, { command })),
  build: async (id: string): Promise<{ build: FdCommandResult }> => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/build`, {})),
  test: async (id: string): Promise<{ test: FdCommandResult }> => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/test`, {})),
  startPreview: async (id: string): Promise<FdPreviewStart> => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/preview/start`, {})),
  stopPreview: async (id: string) => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/preview/stop`, {})),
  previewLogs: async (id: string): Promise<{ running: boolean; logs: string }> => unwrap(await apiService.get(`/feature-deployment/attempts/${id}/preview/logs`)),
  submit: async (id: string, files: Array<{ path: string; content: string }>, extra: any = {}) => unwrap(await apiService.post(`/feature-deployment/attempts/${id}/submit`, { files, ...extra })),
  result: async (id: string) => unwrap(await apiService.get(`/feature-deployment/attempts/${id}/result`)),
  history: async () => unwrap(await apiService.get('/feature-deployment/history')),
};

export const featureDeploymentAdminApi = {
  listAssessments: async (params: any = {}) => unwrap(await apiService.get('/admin/feature-deployment/assessments', params)),
  getAssessment: async (id: string) => unwrap(await apiService.get(`/admin/feature-deployment/assessments/${id}`)),
  createAssessment: async (payload: any) => unwrap(await apiService.post('/admin/feature-deployment/assessments', payload)),
  updateAssessment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/feature-deployment/assessments/${id}`, payload)),
  deleteAssessment: async (id: string) => unwrap(await apiService.delete(`/admin/feature-deployment/assessments/${id}`)),
  publishAssessment: async (id: string, override = false) => unwrap(await apiService.post(`/admin/feature-deployment/assessments/${id}/publish`, { override })),
  unpublishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/feature-deployment/assessments/${id}/unpublish`, {})),
  archiveAssessment: async (id: string) => unwrap(await apiService.post(`/admin/feature-deployment/assessments/${id}/archive`, {})),
  duplicateAssessment: async (id: string) => unwrap(await apiService.post(`/admin/feature-deployment/assessments/${id}/duplicate`, {})),
  previewAssessment: async (id: string) => unwrap(await apiService.get(`/admin/feature-deployment/assessments/${id}/preview`)),
  listTemplates: async (params: any = {}) => unwrap(await apiService.get('/admin/feature-deployment/templates', params)),
  getTemplate: async (id: string) => unwrap(await apiService.get(`/admin/feature-deployment/templates/${id}`)),
  createTemplate: async (payload: any) => unwrap(await apiService.post('/admin/feature-deployment/templates', payload)),
  updateTemplate: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/feature-deployment/templates/${id}`, payload)),
  deleteTemplate: async (id: string) => unwrap(await apiService.delete(`/admin/feature-deployment/templates/${id}`)),
  uploadTemplate: async (formData: FormData) => unwrap(await apiService.upload('/admin/feature-deployment/templates/upload', formData, 120000)),
  importGitTemplate: async (payload: any) => unwrap(await apiService.post('/admin/feature-deployment/templates/import-git', payload)),
  validateTemplate: async (id: string) => unwrap(await apiService.post(`/admin/feature-deployment/templates/${id}/validate`, {}, { timeout: 240000 })),
  publishTemplate: async (id: string, override = false) => unwrap(await apiService.post(`/admin/feature-deployment/templates/${id}/publish`, { override })),
  listAttempts: async (params: any = {}) => unwrap(await apiService.get('/admin/feature-deployment/attempts', params)),
  getAttempt: async (id: string) => unwrap(await apiService.get(`/admin/feature-deployment/attempts/${id}`)),
  analytics: async () => unwrap(await apiService.get('/admin/feature-deployment/analytics')),
  seed: async () => unwrap(await apiService.post('/admin/feature-deployment/seed', {}, { timeout: 300000 })),
};
