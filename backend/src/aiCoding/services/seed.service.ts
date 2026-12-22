import { SAMPLE_SAMPLES, sampleTemplate, sampleAssessment } from '../seed/sampleProjects';
import { AICodingProjectTemplate } from '../models/AICodingProjectTemplate';
import { AICodingAssessment } from '../models/AICodingAssessment';
import * as projectTemplateService from './projectTemplate.service';
import * as assessmentService from './assessment.service';

/**
 * Idempotent seed for the twelve sample AI Coding Round assessments
 * (4 Easy, 4 Medium, 4 Hard). Templates intentionally contain defects, so the
 * baseline build/test results are recorded but do not block publishing.
 */
export async function seedAiCoding(userId = 'admin-seed'): Promise<any> {
  const created: any = { templates: [], assessments: [], failures: [] };
  for (const sample of SAMPLE_SAMPLES) {
    try {
      const templatePayload: any = sampleTemplate(sample);
      let templateDoc: any = await AICodingProjectTemplate.findOne({ name: templatePayload.name });
      if (templateDoc) {
        templateDoc = await projectTemplateService.updateTemplateAdmin(String(templateDoc._id), { ...templatePayload, status: 'DRAFT' }, userId);
      } else {
        templateDoc = await projectTemplateService.createTemplateAdmin({ ...templatePayload, status: 'DRAFT' }, userId);
      }
      const templateId = String(templateDoc._id || templateDoc);
      try {
        await projectTemplateService.validateTemplateAdmin(templateId);
      } catch (err: any) {
        created.failures.push({ template: templatePayload.name, stage: 'validate', error: err?.message || 'validation failed' });
      }
      await projectTemplateService.publishTemplateAdmin(templateId);
      const freshTemplate: any = await projectTemplateService.getTemplateAdmin(templateId);
      created.templates.push({ id: templateId, name: templatePayload.name, version: freshTemplate.version || 1 });

      let assessmentDoc: any = await AICodingAssessment.findOne({ title: sample.title });
      const assessmentPayload: any = sampleAssessment(sample, freshTemplate);
      assessmentPayload.projectTemplateId = templateId;
      assessmentPayload.templateVersion = freshTemplate.version || 1;
      assessmentPayload.status = 'DRAFT';
      if (assessmentDoc) {
        assessmentDoc = await assessmentService.updateAssessment(String(assessmentDoc._id), assessmentPayload, userId);
      } else {
        assessmentDoc = await assessmentService.createAssessment(assessmentPayload, userId);
      }
      const assessmentId = String(assessmentDoc._id || assessmentDoc);
      await assessmentService.publishAssessment(assessmentId, userId);
      created.assessments.push({ id: assessmentId, title: sample.title, difficulty: sample.difficulty });
    } catch (err: any) {
      created.failures.push({ template: sample.title, stage: 'seed', error: err?.message || 'failed' });
    }
  }
  return created;
}
