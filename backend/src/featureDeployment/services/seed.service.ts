import { SAMPLE_TEMPLATES, SAMPLE_ASSESSMENTS } from '../seed/sampleProjects';
import * as projectTemplateService from './projectTemplate.service';
import * as assessmentService from './assessment.service';

export async function seedFeatureDeployment(userId = 'admin-seed'): Promise<any> {
  const created: any = { templates: [], assessments: [] };
  for (const template of SAMPLE_TEMPLATES) {
    const t = await projectTemplateService.createTemplateAdmin({ ...template, status: 'PUBLISHED' }, userId);
    created.templates.push(String(t._id));
    const assessmentPayload = SAMPLE_ASSESSMENTS.find((a) => a.technologyStack.join(',') === template.technologyStack.join(','));
    if (assessmentPayload) {
      const a = await assessmentService.createAssessment({ ...assessmentPayload, templateId: String(t._id), templateVersion: t.version || 1, status: 'PUBLISHED' }, userId);
      created.assessments.push(String(a._id));
    }
  }
  return created;
}
