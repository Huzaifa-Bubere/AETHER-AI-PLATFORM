import { DEVOPS_SAMPLES, DEVOPS_TEMPLATE_DEFINITIONS, sampleAssessmentPayload, sampleTaskPayload, sampleTestPayloads } from '../seed/sampleAssessments';
import { DevOpsAssessment } from '../models/DevOpsAssessment';
import { DevOpsTask } from '../models/DevOpsTask';
import { DevOpsTestCase } from '../models/DevOpsTestCase';
import { DevOpsEnvironmentTemplate } from '../models/DevOpsEnvironmentTemplate';
import * as assessmentService from './assessment.service';
import * as envTemplateService from './envTemplate.service';

/**
 * Idempotent seed for the DevOps Round sample assessments and environment
 * templates. Re-running updates existing sample records (matched by title/name).
 */
export async function seedDevOps(userId = 'admin-seed'): Promise<any> {
  const result: any = { templates: [], assessments: [], failures: [] };
  const templateByName = new Map<string, any>();
  for (const def of DEVOPS_TEMPLATE_DEFINITIONS) {
    try {
      const tpl = await envTemplateService.upsertTemplateByName(def, userId);
      templateByName.set(def.name, tpl);
      result.templates.push({ id: String(tpl._id), name: tpl.name, environmentType: tpl.environmentType });
    } catch (err: any) {
      result.failures.push({ template: def.name, error: err?.message || 'template seed failed' });
    }
  }
  for (const sample of DEVOPS_SAMPLES) {
    try {
      const template = templateByName.get(sample.templateName) || (await DevOpsEnvironmentTemplate.findOne({ name: sample.templateName }).lean());
      if (!template) throw new Error(`Environment template not found: ${sample.templateName}`);
      const templateId = String(template._id);
      const existing = await DevOpsAssessment.findOne({ title: sample.title });
      let assessment: any;
      if (existing) {
        assessment = await assessmentService.updateAssessment(String(existing._id), sampleAssessmentPayload(sample, templateId), userId);
      } else {
        assessment = await assessmentService.createAssessment(sampleAssessmentPayload(sample, templateId), userId);
      }
      const assessmentId = String(assessment._id || assessment);

      const existingTask = await DevOpsTask.findOne({ assessmentId, title: sample.task.title });
      let task: any;
      if (existingTask) {
        task = await assessmentService.updateTaskAdmin(String(existingTask._id), sampleTaskPayload(sample), userId);
      } else {
        task = await assessmentService.createTaskAdmin(assessmentId, sampleTaskPayload(sample), userId);
      }
      const taskId = String(task._id || task);

      await DevOpsTestCase.deleteMany({ taskId });
      for (const tc of sampleTestPayloads(sample)) {
        await assessmentService.createTestCaseAdmin(taskId, tc, userId);
      }
      await assessmentService.publishAssessment(assessmentId, userId);
      result.assessments.push({ id: assessmentId, title: sample.title, difficulty: sample.difficulty, category: sample.category });
      result.assessments[result.assessments.length - 1].taskId = taskId;
    } catch (err: any) {
      result.failures.push({ title: sample.title, error: err?.message || 'seed failed' });
    }
  }
  return result;
}
