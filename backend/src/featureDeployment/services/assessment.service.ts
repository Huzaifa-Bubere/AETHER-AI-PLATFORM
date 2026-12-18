import { FeatureDeploymentAssessment } from '../models/FeatureDeploymentAssessment';
import { FeatureDeploymentProjectTemplate } from '../models/FeatureDeploymentProjectTemplate';
import { FD_DEFAULT_CRITERIA, FD_DEFAULT_EVALUATION_CONFIG, FD_DEFAULT_TEST_CONFIG, FD_LIMITS } from '../constants';
import { createHttpError } from './utils';
import * as projectTemplateService from './projectTemplate.service';

function normalizeAssessmentPayload(payload: any, userId: string, existing?: any): any {
  const templateId = String(payload?.templateId || existing?.templateId || '').trim();
  if (!templateId) throw createHttpError(400, 'templateId is required');
  const template = null;
  const title = String(payload?.title || existing?.title || '').trim();
  if (!title) throw createHttpError(400, 'title is required');
  const maxMarks = Number(payload?.maxMarks ?? existing?.maxMarks ?? 100);
  if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > FD_LIMITS.maxMarks) throw createHttpError(400, 'Invalid maxMarks');
  const criteria = Array.isArray(payload?.evaluationConfig?.criteria)
    ? payload.evaluationConfig.criteria
    : (existing?.evaluationConfig?.criteria || FD_DEFAULT_CRITERIA);
  const total = criteria.reduce((s: number, c: any) => s + Number(c?.maxMarks || 0), 0);
  if (total !== maxMarks) throw createHttpError(400, 'Evaluation criteria marks must equal maxMarks');
  const durationMinutes = Number(payload?.durationMinutes ?? existing?.durationMinutes ?? 180);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > FD_LIMITS.maxDurationMinutes) throw createHttpError(400, 'Invalid durationMinutes');
  const maxAttempts = Number(payload?.maxAttempts ?? existing?.maxAttempts ?? 5);
  if (!Number.isFinite(maxAttempts) || maxAttempts <= 0 || maxAttempts > FD_LIMITS.maxAttempts) throw createHttpError(400, 'Invalid maxAttempts');

  const requirements = Array.isArray(payload?.requirements)
    ? payload.requirements.map((r: any, i: number) => ({
        requirementId: String(r?.requirementId || `req-${i + 1}`),
        title: String(r?.title || '').trim(),
        description: String(r?.description || ''),
        category: String(r?.category || 'functional'),
        priority: String(r?.priority || 'medium'),
        mandatory: r?.mandatory !== false,
        weight: Number(r?.weight) > 0 ? Number(r.weight) : 1,
        associatedTests: Array.isArray(r?.associatedTests) ? r.associatedTests.map(String) : [],
        validationCriteria: String(r?.validationCriteria || ''),
      }))
    : (existing?.requirements || []);

  return {
    title,
    description: String(payload?.description ?? existing?.description ?? ''),
    problemStatement: String(payload?.problemStatement ?? existing?.problemStatement ?? ''),
    existingFunctionality: Array.isArray(payload?.existingFunctionality) ? payload.existingFunctionality.map(String) : (existing?.existingFunctionality || []),
    requiredFeature: String(payload?.requiredFeature ?? existing?.requiredFeature ?? ''),
    functionalRequirements: Array.isArray(payload?.functionalRequirements) ? payload.functionalRequirements.map(String) : (existing?.functionalRequirements || []),
    nonFunctionalRequirements: Array.isArray(payload?.nonFunctionalRequirements) ? payload.nonFunctionalRequirements.map(String) : (existing?.nonFunctionalRequirements || []),
    acceptanceCriteria: Array.isArray(payload?.acceptanceCriteria) ? payload.acceptanceCriteria.map(String) : (existing?.acceptanceCriteria || []),
    restrictions: Array.isArray(payload?.restrictions) ? payload.restrictions.map(String) : (existing?.restrictions || []),
    technologyStack: Array.isArray(payload?.technologyStack) ? payload.technologyStack.map(String) : (existing?.technologyStack || []),
    difficulty: String(payload?.difficulty ?? existing?.difficulty ?? 'Intermediate'),
    estimatedMinutes: Number(payload?.estimatedMinutes ?? existing?.estimatedMinutes ?? 120),
    durationMinutes,
    maxMarks,
    maxAttempts,
    templateId,
    templateVersion: Number(payload?.templateVersion ?? existing?.templateVersion ?? 1),
    requirements,
    evaluationConfig: {
      ...FD_DEFAULT_EVALUATION_CONFIG,
      ...(existing?.evaluationConfig || {}),
      ...(payload?.evaluationConfig || {}),
      criteria,
      maxMarks,
    },
    testConfig: {
      ...FD_DEFAULT_TEST_CONFIG,
      ...(existing?.testConfig || {}),
      ...(payload?.testConfig || {}),
    },
    status: payload?.status === 'PUBLISHED' ? 'PUBLISHED' : (payload?.status === 'ARCHIVED' ? 'ARCHIVED' : (existing?.status || 'DRAFT')),
    availableFrom: payload?.availableFrom ? new Date(payload.availableFrom) : (existing?.availableFrom || null),
    availableUntil: payload?.availableUntil ? new Date(payload.availableUntil) : (existing?.availableUntil || null),
    createdBy: existing?.createdBy || userId,
    updatedBy: userId,
  };
}

/** Remove hidden test material before sending an assessment to a candidate. */
export function sanitizeAssessmentForCandidate(assessment: any): any {
  if (!assessment) return assessment;
  const clone = JSON.parse(JSON.stringify(assessment));
  if (clone.testConfig) {
    delete clone.testConfig.hiddenTests;
    delete clone.testConfig.hiddenTestCommand;
  }
  return clone;
}

export async function createAssessment(payload: any, userId: string): Promise<any> {
  const template = await FeatureDeploymentProjectTemplate.findById(String(payload?.templateId || '')).lean();
  if (!template) throw createHttpError(400, 'templateId references a missing template');
  const data = normalizeAssessmentPayload(payload, userId);
  const doc = await FeatureDeploymentAssessment.create({ ...data, version: 1 });
  return doc.toObject();
}

export async function listAssessmentsAdmin(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params?.status) q.status = params.status;
  if (params?.search) q.title = { $regex: String(params.search), $options: 'i' };
  return FeatureDeploymentAssessment.find(q).sort({ updatedAt: -1 }).lean();
}

export async function getAssessmentAdmin(id: string): Promise<any> {
  const doc = await FeatureDeploymentAssessment.findById(id).lean();
  if (!doc) throw createHttpError(404, 'Assessment not found');
  return doc;
}

export async function updateAssessment(id: string, payload: any, userId: string): Promise<any> {
  const existing = await FeatureDeploymentAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  if (payload?.templateId) {
    const template = await FeatureDeploymentProjectTemplate.findById(String(payload.templateId)).lean();
    if (!template) throw createHttpError(400, 'templateId references a missing template');
  }
  const data = normalizeAssessmentPayload(payload, userId, existing.toObject());
  Object.assign(existing, data, { version: (existing.version || 1) + 1 });
  await existing.save();
  return existing.toObject();
}

export async function deleteAssessment(id: string): Promise<any> {
  const res = await FeatureDeploymentAssessment.deleteOne({ _id: id });
  if (!res.deletedCount) throw createHttpError(404, 'Assessment not found');
  return { deleted: true };
}

export async function duplicateAssessment(id: string, userId: string): Promise<any> {
  const existing = await getAssessmentAdmin(id);
  const copy = { ...existing };
  delete copy._id;
  delete copy.createdAt;
  delete copy.updatedAt;
  copy.title = `${existing.title} (Copy)`;
  copy.status = 'DRAFT';
  copy.createdBy = userId;
  const doc = await FeatureDeploymentAssessment.create(copy);
  return doc.toObject();
}

export async function publishAssessment(id: string, userId: string, override = false): Promise<any> {
  const existing = await FeatureDeploymentAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  const template = await FeatureDeploymentProjectTemplate.findById(existing.templateId).lean();
  if (!template || template.status !== 'PUBLISHED') throw createHttpError(400, 'Template must be published before assessment');
  if (!existing.requirements || existing.requirements.length === 0) throw createHttpError(400, 'At least one requirement is required');
  const criteriaTotal = (existing.evaluationConfig?.criteria || []).reduce((sum: number, c: any) => sum + Number(c?.maxMarks || 0), 0);
  if (criteriaTotal !== Number(existing.maxMarks)) throw createHttpError(400, 'Evaluation criteria total must equal maxMarks');
  if (!template.baselineTestResults?.valid && !override) {
    throw createHttpError(400, 'Starter project baseline checks must pass before publishing');
  }
  existing.status = 'PUBLISHED';
  existing.updatedBy = userId;
  if (override && !template.baselineTestResults?.valid) {
    existing.evaluationConfig = { ...(existing.evaluationConfig || {}), publishOverride: { at: new Date().toISOString(), by: userId } };
  }
  await existing.save();
  return existing.toObject();
}

export async function unpublishAssessment(id: string, userId: string): Promise<any> {
  const existing = await FeatureDeploymentAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'DRAFT';
  existing.updatedBy = userId;
  await existing.save();
  return existing.toObject();
}

export async function archiveAssessment(id: string, userId: string): Promise<any> {
  const existing = await FeatureDeploymentAssessment.findById(id);
  if (!existing) throw createHttpError(404, 'Assessment not found');
  existing.status = 'ARCHIVED';
  existing.updatedBy = userId;
  await existing.save();
  return existing.toObject();
}

export async function previewAssessmentAdmin(id: string): Promise<any> {
  const assessment = await getAssessmentAdmin(id);
  const template = await FeatureDeploymentProjectTemplate.findById(assessment.templateId).lean();
  return { assessment, template };
}

export async function listUserAssessments(userId: string, filters: any = {}): Promise<any> {
  const q: any = { status: 'PUBLISHED' };
  if (filters?.difficulty) q.difficulty = filters.difficulty;
  if (filters?.technology) q.technologyStack = filters.technology;
  if (filters?.search) q.title = { $regex: String(filters.search), $options: 'i' };
  const assessments = await FeatureDeploymentAssessment.find(q).sort({ updatedAt: -1 }).lean();
  return assessments.map(sanitizeAssessmentForCandidate);
}

export async function getUserAssessment(userId: string, id: string): Promise<any> {
  const assessment = await FeatureDeploymentAssessment.findById(id).lean();
  if (!assessment || assessment.status !== 'PUBLISHED') throw createHttpError(404, 'Assessment not found');
  if (assessment.availableFrom && new Date(assessment.availableFrom) > new Date()) throw createHttpError(403, 'Assessment is not available yet');
  if (assessment.availableUntil && new Date(assessment.availableUntil) < new Date()) throw createHttpError(403, 'Assessment is no longer available');
  const template = await FeatureDeploymentProjectTemplate.findById(assessment.templateId).lean();
  return { assessment: sanitizeAssessmentForCandidate(assessment), template };
}
