import { SAMPLE_TEMPLATES, SAMPLE_ASSESSMENTS } from '../seed/sampleProjects';
import { FeatureDeploymentProjectTemplate } from '../models/FeatureDeploymentProjectTemplate';
import { FeatureDeploymentAssessment } from '../models/FeatureDeploymentAssessment';
import * as projectTemplateService from './projectTemplate.service';
import * as assessmentService from './assessment.service';

/**
 * Idempotent seed for the eight admin-managed sample assessments.
 * Each starter project is validated (build + baseline tests) before publishing.
 */
export async function seedFeatureDeployment(userId = 'admin-seed'): Promise<any> {
  const created: any = { templates: [], assessments: [], failures: [] };
  for (let i = 0; i < SAMPLE_TEMPLATES.length; i += 1) {
    const templatePayload: any = SAMPLE_TEMPLATES[i];
    const assessmentPayload: any = SAMPLE_ASSESSMENTS[i];
    try {
      let templateDoc = await FeatureDeploymentProjectTemplate.findOne({ name: templatePayload.name });
      if (templateDoc) {
        templateDoc = await projectTemplateService.updateTemplateAdmin(String(templateDoc._id), { ...templatePayload, status: 'DRAFT' }, userId) as any;
      } else {
        templateDoc = await projectTemplateService.createTemplateAdmin({ ...templatePayload, status: 'DRAFT' }, userId);
      }
      const templateId = String((templateDoc as any)._id || templateDoc);
      const validation = await projectTemplateService.validateTemplateAdmin(templateId);
      if (!validation.valid) {
        created.failures.push({ template: templatePayload.name, stage: 'validate', buildExit: validation.build?.exitCode, testExit: validation.test?.exitCode });
        continue;
      }
      await projectTemplateService.publishTemplateAdmin(templateId, false);
      const freshTemplate = await projectTemplateService.getTemplateAdmin(templateId);
      created.templates.push({ id: templateId, name: templatePayload.name, version: freshTemplate.version || 1 });

      let assessmentDoc = await FeatureDeploymentAssessment.findOne({ title: assessmentPayload.title });
      const payload = { ...assessmentPayload, templateId, templateVersion: freshTemplate.version || 1, status: 'DRAFT' };
      if (assessmentDoc) {
        assessmentDoc = await assessmentService.updateAssessment(String(assessmentDoc._id), payload, userId) as any;
      } else {
        assessmentDoc = await assessmentService.createAssessment(payload, userId);
      }
      const assessmentId = String((assessmentDoc as any)._id || assessmentDoc);
      await assessmentService.publishAssessment(assessmentId, userId, false);
      created.assessments.push({ id: assessmentId, title: assessmentPayload.title });
    } catch (err: any) {
      created.failures.push({ template: templatePayload.name, stage: 'seed', error: err?.message || 'failed' });
    }
  }
  return created;
}
