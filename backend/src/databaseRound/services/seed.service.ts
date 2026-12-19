import { SAMPLE_DB_ASSESSMENTS } from '../seed/sampleAssessments';
import { DatabaseAssessment } from '../models/DatabaseAssessment';
import * as assessmentService from './assessment.service';

/** Idempotent seed for the 15 admin-managed Database Round sample assessments. */
export async function seedDatabaseRound(userId = 'admin-seed'): Promise<any> {
  const created: any = { assessments: [], failures: [] };
  for (const sample of SAMPLE_DB_ASSESSMENTS) {
    try {
      const existing = await DatabaseAssessment.findOne({ title: sample.title });
      let doc: any;
      if (existing) {
        doc = await assessmentService.updateAssessment(String(existing._id), { ...sample, status: 'DRAFT' }, userId);
      } else {
        doc = await assessmentService.createAssessment({ ...sample, status: 'DRAFT' }, userId);
      }
      const id = String(doc._id || doc);
      await assessmentService.publishAssessment(id, userId);
      const published = await assessmentService.getAssessmentAdmin(id);
      created.assessments.push({
        id,
        title: published.title,
        category: published.category,
        difficulty: published.difficulty,
        type: published.assessmentType,
        version: published.version,
        hiddenTests: published.testConfig?.hiddenTests?.length || 0,
        publicTests: published.testConfig?.publicTests?.length || 0,
      });
    } catch (err: any) {
      created.failures.push({ title: sample.title, error: err?.message || 'failed' });
    }
  }
  return created;
}
