import { SystemDesignComponent } from '../models/SystemDesignComponent';
import { SystemDesignAssessment } from '../models/SystemDesignAssessment';
import { DEFAULT_COMPONENTS } from '../seed/componentLibrary';
import { SAMPLE_ASSESSMENTS } from '../seed/sampleAssessments';
import { COMPONENT_CATEGORY_LABELS } from '../constants';
import { buildAssessmentPayload } from './component.service';

/** Insert missing default components. Existing (possibly admin-edited) rows are untouched. */
export async function seedSystemDesignComponents(createdBy?: string | null): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  for (const def of DEFAULT_COMPONENTS) {
    const categoryLabel = COMPONENT_CATEGORY_LABELS[def.category] || def.category;
    const result = await SystemDesignComponent.updateOne(
      { key: def.key },
      {
        $setOnInsert: {
          ...def,
          categoryLabel,
          version: 1,
          isActive: true,
          isArchived: false,
          createdBy: createdBy || null,
          updatedBy: createdBy || null,
        },
      },
      { upsert: true },
    );
    if (result.upsertedCount > 0) created += 1;
    else skipped += 1;
  }
  return { created, skipped };
}

/** Insert missing sample assessments. Existing assessments (even if unpublished) are untouched. */
export async function seedSystemDesignAssessments(createdBy?: string | null): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  const now = new Date();
  const componentDefs = await SystemDesignComponent.find().lean();
  for (const sample of SAMPLE_ASSESSMENTS) {
    // Normalize and validate every sample through the same pipeline as admin
    // writes so seeded assessments satisfy schema requirements (e.g. maxMarks)
    // and can be edited later in the admin panel.
    const criteriaMarks = (sample.evaluationConfig?.criteria ?? []).reduce(
      (sum: number, c: any) => sum + Number(c.maxMarks || 0),
      0,
    );
    const maxMarks = criteriaMarks > 0 ? criteriaMarks : 100;
    const payload = buildAssessmentPayload({ ...sample, maxMarks } as any, componentDefs);
    const result = await SystemDesignAssessment.updateOne(
      { slug: payload.slug },
      {
        $setOnInsert: {
          ...payload,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          allowResubmission: true,
          reviewPreviousAttempts: true,
          hintsEnabled: true,
          aiFeedbackEnabled: true,
          version: 1,
          publishedAt: now,
          createdBy: createdBy || null,
          updatedBy: createdBy || null,
        },
      },
      { upsert: true },
    );
    if (result.upsertedCount > 0) created += 1;
    else skipped += 1;
  }
  return { created, skipped };
}

export async function seedSystemDesign(createdBy?: string | null) {
  const components = await seedSystemDesignComponents(createdBy);
  const assessments = await seedSystemDesignAssessments(createdBy);
  return { components, assessments };
}
