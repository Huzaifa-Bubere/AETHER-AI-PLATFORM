import { SECURITY_SAMPLES, sampleAssessmentPayload, sampleTaskPayload, sampleTestCases } from '../seed/sampleAssessments';
import { SecurityAssessment } from '../models/SecurityAssessment';
import { SecurityTask } from '../models/SecurityTask';
import { SecurityTestCase } from '../models/SecurityTestCase';
import * as assessmentService from './assessment.service';

/**
 * Idempotent seed for the sample Security Round assessments. Re-running updates
 * the existing sample records (by title) and replaces their task tests.
 */
export async function seedSecurity(userId = 'admin-seed'): Promise<any> {
  const created: any = { assessments: [], failures: [] };
  for (const sample of SECURITY_SAMPLES) {
    try {
      const existing = await SecurityAssessment.findOne({ title: sample.title });
      let assessment: any;
      if (existing) {
        assessment = await assessmentService.updateAssessment(String(existing._id), sampleAssessmentPayload(sample), userId);
      } else {
        assessment = await assessmentService.createAssessment(sampleAssessmentPayload(sample), userId);
      }
      const assessmentId = String(assessment._id || assessment);

      const existingTask = await SecurityTask.findOne({ assessmentId, title: sample.title });
      let task: any;
      if (existingTask) {
        task = await assessmentService.updateTaskAdmin(String(existingTask._id), sampleTaskPayload(sample, assessment), userId);
      } else {
        task = await assessmentService.createTaskAdmin(assessmentId, sampleTaskPayload(sample, assessment), userId);
      }
      const taskId = String(task._id || task);

      await SecurityTestCase.deleteMany({ taskId });
      for (const tc of sampleTestCases(sample)) {
        await assessmentService.createTestCaseAdmin(taskId, tc, userId);
      }
      await assessmentService.publishAssessment(assessmentId, userId);
      created.assessments.push({
        id: assessmentId,
        title: sample.title,
        difficulty: sample.difficulty,
        category: sample.category,
        assessmentType: sample.assessmentType,
      });
    } catch (err: any) {
      created.failures.push({ title: sample.title, error: err?.message || 'seed failed' });
    }
  }
  return created;
}
