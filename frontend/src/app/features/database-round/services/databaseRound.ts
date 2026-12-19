import { apiService } from '../../../services/api';
import type { DatabaseAssessmentCard, DatabaseAttempt, ExplainResult, QueryExecutionResult, VisualSchema } from '../types';

const unwrap = (r: any) => (r?.success === false ? ((): never => { throw new Error(r.error || r.message || 'Request failed'); })() : (r?.data ?? r));

export const databaseRoundApi = {
  listAssessments: async (filters: { difficulty?: string; category?: string; engine?: string; search?: string } = {}): Promise<DatabaseAssessmentCard[]> => {
    const params: any = {};
    if (filters.difficulty) params.difficulty = filters.difficulty;
    if (filters.category) params.category = filters.category;
    if (filters.engine) params.engine = filters.engine;
    if (filters.search) params.search = filters.search;
    return unwrap(await apiService.get('/database/assessments', params));
  },
  getAssessment: async (id: string) => unwrap(await apiService.get(`/database/assessments/${id}`)),
  start: async (id: string): Promise<{ attempt: DatabaseAttempt; resumed: boolean }> => unwrap(await apiService.post(`/database/assessments/${id}/start`, {})),
  getAttempt: async (id: string): Promise<{ attempt: DatabaseAttempt }> => unwrap(await apiService.get(`/database/attempts/${id}`)),
  save: async (id: string, payload: any) => unwrap(await apiService.put(`/database/attempts/${id}/save`, payload)),
  executeQuery: async (id: string, sql: string, timeoutMs?: number): Promise<QueryExecutionResult> => unwrap(await apiService.post(`/database/attempts/${id}/query/execute`, { sql, timeoutMs }, { timeout: 30000 })),
  validateQuery: async (id: string, sql: string) => unwrap(await apiService.post(`/database/attempts/${id}/query/validate`, { sql }, { timeout: 120000 })),
  explainQuery: async (id: string, sql: string): Promise<ExplainResult> => unwrap(await apiService.post(`/database/attempts/${id}/query/explain`, { sql }, { timeout: 30000 })),
  validateSchema: async (id: string, visualSchema: VisualSchema, ddl: string) => unwrap(await apiService.post(`/database/attempts/${id}/schema/validate`, { visualSchema, ddl }, { timeout: 30000 })),
  executeSchema: async (id: string, ddl: string): Promise<QueryExecutionResult & { schema?: Array<{ type: string; name: string; sql: string }> }> => unwrap(await apiService.post(`/database/attempts/${id}/schema/execute`, { ddl }, { timeout: 30000 })),
  revealHint: async (id: string, hintId: string) => unwrap(await apiService.post(`/database/attempts/${id}/hints/${hintId}`, {})),
  submit: async (id: string, payload: any) => unwrap(await apiService.post(`/database/attempts/${id}/submit`, payload, { timeout: 180000 })),
  result: async (id: string) => unwrap(await apiService.get(`/database/attempts/${id}/result`)),
  history: async () => unwrap(await apiService.get('/database/history')),
};

export const databaseAdminApi = {
  listAssessments: async (params: any = {}) => unwrap(await apiService.get('/admin/database/assessments', params)),
  getAssessment: async (id: string) => unwrap(await apiService.get(`/admin/database/assessments/${id}`)),
  createAssessment: async (payload: any) => unwrap(await apiService.post('/admin/database/assessments', payload)),
  updateAssessment: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/database/assessments/${id}`, payload)),
  deleteAssessment: async (id: string) => unwrap(await apiService.delete(`/admin/database/assessments/${id}`)),
  publishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/database/assessments/${id}/publish`, {})),
  unpublishAssessment: async (id: string) => unwrap(await apiService.post(`/admin/database/assessments/${id}/unpublish`, {})),
  archiveAssessment: async (id: string) => unwrap(await apiService.post(`/admin/database/assessments/${id}/archive`, {})),
  duplicateAssessment: async (id: string) => unwrap(await apiService.post(`/admin/database/assessments/${id}/duplicate`, {})),
  previewAssessment: async (id: string) => unwrap(await apiService.get(`/admin/database/assessments/${id}/preview`)),
  updateEvaluation: async (id: string, evaluationConfig: any) => unwrap(await apiService.put(`/admin/database/assessments/${id}/evaluation`, { evaluationConfig })),
  addTestCase: async (id: string, testCase: any) => unwrap(await apiService.post(`/admin/database/assessments/${id}/test-cases`, testCase)),
  listSchemas: async () => unwrap(await apiService.get('/admin/database/schemas')),
  createSchema: async (payload: any) => unwrap(await apiService.post('/admin/database/schemas', payload)),
  validateSchema: async (schema: any) => unwrap(await apiService.post('/admin/database/schemas/validate', { schema })),
  updateSchema: async (id: string, payload: any) => unwrap(await apiService.put(`/admin/database/schemas/${id}`, payload)),
  deleteSchema: async (id: string) => unwrap(await apiService.delete(`/admin/database/schemas/${id}`)),
  listDatasets: async () => unwrap(await apiService.get('/admin/database/datasets')),
  createDataset: async (payload: any) => unwrap(await apiService.post('/admin/database/datasets', payload)),
  deleteDataset: async (id: string) => unwrap(await apiService.delete(`/admin/database/datasets/${id}`)),
  listAttempts: async (params: any = {}) => unwrap(await apiService.get('/admin/database/attempts', params)),
  getAttempt: async (id: string) => unwrap(await apiService.get(`/admin/database/attempts/${id}`)),
  analytics: async () => unwrap(await apiService.get('/admin/database/analytics')),
  seed: async () => unwrap(await apiService.post('/admin/database/seed', {}, { timeout: 180000 })),
};
