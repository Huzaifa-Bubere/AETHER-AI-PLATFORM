import { DebuggingProblem } from '../models/DebuggingProblem';
import { SAMPLE_PROBLEMS } from '../seed/sampleProblems';
import { buildProblemPayload } from './problem.service';

/**
 * Upsert the sample debugging problems through the same validation pipeline
 * as the admin API, so seeded data can never be malformed or leak hidden fields
 * into a public payload.
 */
export async function seedDebuggingProblems() {
  let created = 0;
  let updated = 0;
  const errors: string[] = [];
  for (const sample of SAMPLE_PROBLEMS) {
    try {
      const built = buildProblemPayload({ ...sample, isPublished: true });
      const existing = await DebuggingProblem.findOne({ slug: built.slug }).select('_id').lean();
      if (existing) {
        await DebuggingProblem.updateOne(
          { _id: (existing as any)._id },
          { $set: { ...built, archived: false, version: Math.max(1, (await DebuggingProblem.findById((existing as any)._id).lean() as any)?.version || 1) } },
        );
        updated += 1;
      } else {
        await DebuggingProblem.create({ ...built, archived: false, version: 1 });
        created += 1;
      }
    } catch (err: any) {
      errors.push(`${sample.slug}: ${err?.message || 'unknown seed error'}`);
    }
  }
  return { total: SAMPLE_PROBLEMS.length, created, updated, failed: errors.length, errors };
}
