import { apiService } from '../../../services/api';
import type {
  AdminAnalytics,
  AdminAssessment,
  AdminAttemptDetail,
  AdminAttemptSummary,
  AttemptData,
  HistoryData,
  ResultData,
  SdComponentDef,
  SdDiagram,
  UserAssessmentDetail,
  UserAssessmentSummary,
  ValidateResponse,
  AssessmentListing,
} from '../types';

const unwrap = (r: any) => {
  if (r?.success === false) throw new Error(r.error || 'Request failed');
  return r?.data ?? r;
};

export const systemDesignApi = {
  listAssessments: async (params?: { difficulty?: string; category?: string; search?: string }): Promise<{
    assessments: AssessmentListing[];
    statistics: {
      totalAssessments: number;
      totalAttempts: number;
      completedAssessments: number;
      averageScorePercentage: number | null;
      bestScorePercentage: number | null;
    };
  }> => unwrap(await apiService.get('/system-design/assessments', params)),

  getAssessment: async (assessmentId: string): Promise<{ assessment: UserAssessmentDetail; components: SdComponentDef[] }> =>
    unwrap(await apiService.get(`/system-design/assessments/${assessmentId}`)),

  startAssessment: async (assessmentId: string): Promise<{ attempt: AttemptData; resumed: boolean }> =>
    unwrap(await apiService.post(`/system-design/assessments/${assessmentId}/start`)),

  getAttempt: async (attemptId: string): Promise<{ attempt: AttemptData }> =>
    unwrap(await apiService.get(`/system-design/attempts/${attemptId}`)),

  saveAttempt: async (attemptId: string, architecture: SdDiagram) =>
    unwrap(await apiService.put(`/system-design/attempts/${attemptId}/save`, { architecture })),

  validateAttempt: async (attemptId: string, architecture?: SdDiagram): Promise<ValidateResponse> =>
    unwrap(await apiService.post(`/system-design/attempts/${attemptId}/validate`, { architecture })),

  revealHint: async (attemptId: string, hintId: string): Promise<{ hintId: string; text: string; penaltyMarks: number; alreadyRevealed: boolean }> =>
    unwrap(await apiService.post(`/system-design/attempts/${attemptId}/hints/${encodeURIComponent(hintId)}/reveal`)),

  submitAttempt: async (attemptId: string, architecture: SdDiagram): Promise<ResultData> =>
    unwrap(await apiService.post(`/system-design/attempts/${attemptId}/submit`, { architecture })),

  getResult: async (attemptId: string): Promise<ResultData> =>
    unwrap(await apiService.get(`/system-design/attempts/${attemptId}/result`)),

  history: async (): Promise<HistoryData> => unwrap(await apiService.get('/system-design/history')),
};

export const systemDesignAdminApi = {
  listAssessments: async (params?: { status?: string; search?: string }): Promise<AdminAssessment[]> =>
    unwrap(await apiService.get('/admin/system-design/assessments', params)),
  getAssessment: async (id: string): Promise<AdminAssessment> =>
    unwrap(await apiService.get(`/admin/system-design/assessments/${id}`)),
  createAssessment: async (payload: any): Promise<AdminAssessment> =>
    unwrap(await apiService.post('/admin/system-design/assessments', payload)),
  updateAssessment: async (id: string, payload: any): Promise<AdminAssessment> =>
    unwrap(await apiService.put(`/admin/system-design/assessments/${id}`, payload)),
  deleteAssessment: async (id: string): Promise<{ archived: boolean; deleted: boolean; message: string }> =>
    unwrap(await apiService.delete(`/admin/system-design/assessments/${id}`)),
  duplicateAssessment: async (id: string): Promise<AdminAssessment> =>
    unwrap(await apiService.post(`/admin/system-design/assessments/${id}/duplicate`)),
  publishAssessment: async (id: string): Promise<AdminAssessment> =>
    unwrap(await apiService.post(`/admin/system-design/assessments/${id}/publish`)),
  unpublishAssessment: async (id: string): Promise<AdminAssessment> =>
    unwrap(await apiService.post(`/admin/system-design/assessments/${id}/unpublish`)),
  archiveAssessment: async (id: string): Promise<AdminAssessment> =>
    unwrap(await apiService.post(`/admin/system-design/assessments/${id}/archive`)),

  listComponents: async (): Promise<SdComponentDef[]> => unwrap(await apiService.get('/admin/system-design/components')),
  createComponent: async (payload: any): Promise<SdComponentDef> =>
    unwrap(await apiService.post('/admin/system-design/components', payload)),
  updateComponent: async (id: string, payload: any): Promise<SdComponentDef> =>
    unwrap(await apiService.put(`/admin/system-design/components/${id}`, payload)),
  deleteComponent: async (id: string): Promise<{ archived: boolean; deleted: boolean; message: string }> =>
    unwrap(await apiService.delete(`/admin/system-design/components/${id}`)),

  listAttempts: async (params?: { status?: string; assessmentId?: string; page?: number; limit?: number }): Promise<{
    attempts: AdminAttemptSummary[];
    pagination: { page: number; limit: number; total: number; pages: number };
  }> => unwrap(await apiService.get('/admin/system-design/attempts', params)),
  getAttempt: async (id: string): Promise<AdminAttemptDetail> =>
    unwrap(await apiService.get(`/admin/system-design/attempts/${id}`)),

  analytics: async (): Promise<AdminAnalytics> => unwrap(await apiService.get('/admin/system-design/analytics')),
  seed: async (): Promise<any> => unwrap(await apiService.post('/admin/system-design/seed')),
};

export type { UserAssessmentSummary };
