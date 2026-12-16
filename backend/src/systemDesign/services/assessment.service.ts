import mongoose from 'mongoose';
import { SystemDesignAssessment } from '../models/SystemDesignAssessment';
import { SystemDesignComponent } from '../models/SystemDesignComponent';
import { SystemDesignAttempt } from '../models/SystemDesignAttempt';
import { SystemDesignEvaluation } from '../models/SystemDesignEvaluation';
import {
  SD_CATEGORY_LABELS,
  SD_DIFFICULTY_LABELS,
  SD_STARTER_MODE_LABELS,
} from '../constants';
import {
  assertAssessmentPublishable,
  buildAssessmentPayload,
  isValidObjectId,
  listAllComponentsRaw,
  publicComponentDef,
} from './component.service';
import { toComponentMap, validateDiagram } from './diagram.service';
import { publicEvaluation } from './evaluation.service';
import { isPlainObject, SdHttpError, slugify } from './utils';

function serializeComponent(def: any) {
  return publicComponentDef(def);
}

function baseUserAssessment(a: any) {
  const mode = a.starter?.mode ?? 'BLANK';
  return {
    id: String(a._id),
    slug: a.slug,
    title: a.title,
    description: a.description ?? '',
    category: a.category,
    categoryLabel: SD_CATEGORY_LABELS[a.category] ?? a.category,
    difficulty: a.difficulty,
    difficultyLabel: SD_DIFFICULTY_LABELS[a.difficulty] ?? a.difficulty,
    durationMinutes: a.durationMinutes,
    maxMarks: a.maxMarks,
    tags: a.tags ?? [],
    starterMode: mode,
    starterModeLabel: SD_STARTER_MODE_LABELS[mode] ?? mode,
    hintsCount: (a.hints ?? []).length,
    version: a.version ?? 1,
    availableFrom: a.availableFrom ?? null,
    availableUntil: a.availableUntil ?? null,
    allowResubmission: Boolean(a.allowResubmission),
    reviewPreviousAttempts: a.reviewPreviousAttempts !== false,
  };
}

export function userAssessmentFilter(now = new Date()) {
  return {
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    $and: [
      { $or: [{ availableFrom: null }, { availableFrom: { $exists: false } }, { availableFrom: { $lte: now } }] },
      { $or: [{ availableUntil: null }, { availableUntil: { $exists: false } }, { availableUntil: { $gte: now } }] },
    ],
  };
}

async function loadAttemptStats(userId: string, assessmentIds: mongoose.Types.ObjectId[]) {
  const oid = new mongoose.Types.ObjectId(userId);
  const attempts = await SystemDesignAttempt.find({ userId: oid, assessmentId: { $in: assessmentIds } })
    .select('assessmentId status attemptNumber totalScore maxMarks percentage timeSpentSeconds startedAt submittedAt expiresAt')
    .sort({ attemptNumber: 1 })
    .lean();
  const byAssessment = new Map<string, any[]>();
  for (const a of attempts) {
    const key = String((a as any).assessmentId);
    const list = byAssessment.get(key) ?? [];
    list.push(a);
    byAssessment.set(key, list);
  }
  return byAssessment;
}

function summarizeAttempts(list: any[]) {
  const evaluated = list.filter(a => typeof a.percentage === 'number' && (a.status === 'EVALUATED' || a.status === 'SUBMITTED'));
  const best = evaluated.reduce<any | null>((acc, a) => (!acc || a.percentage > acc.percentage ? a : acc), null);
  const avgPercentage = evaluated.length
    ? Math.round((evaluated.reduce((s, a) => s + Number(a.percentage || 0), 0) / evaluated.length) * 100) / 100
    : null;
  const inProgress = list.find(a => a.status === 'IN_PROGRESS') ?? null;
  const last = list[list.length - 1] ?? null;
  return {
    attemptsCount: list.length,
    completedCount: evaluated.length,
    bestScore: best ? { totalScore: best.totalScore, maxMarks: best.maxMarks, percentage: best.percentage, attemptId: String(best._id) } : null,
    averagePercentage: avgPercentage,
    inProgressAttemptId: inProgress ? String(inProgress._id) : null,
    lastAttemptAt: last ? last.submittedAt ?? last.startedAt ?? null : null,
    lastStatus: last ? last.status : null,
    progressStatus: inProgress ? 'IN_PROGRESS' : evaluated.length ? 'COMPLETED' : list.length ? 'IN_PROGRESS' : 'NOT_STARTED',
  };
}

export async function listUserAssessments(userId: string, filters: { difficulty?: string; category?: string; search?: string } = {}) {
  const query: any = { ...userAssessmentFilter() };
  if (filters.difficulty && ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'].includes(filters.difficulty)) {
    query.difficulty = filters.difficulty;
  }
  if (filters.category) query.category = filters.category;
  if (filters.search) {
    const safe = String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80);
    query.$and = [
      ...(query.$and ?? []),
      { $or: [{ title: { $regex: safe, $options: 'i' } }, { description: { $regex: safe, $options: 'i' } }, { tags: { $regex: safe, $options: 'i' } }] },
    ];
  }

  const assessments = await SystemDesignAssessment.find(query)
    .select('-evaluationConfig -createdBy -updatedBy')
    .sort({ createdAt: 1 })
    .lean();
  const statsMap = await loadAttemptStats(userId, assessments.map(a => a._id as mongoose.Types.ObjectId));

  const data = assessments.map((a: any) => ({
    ...baseUserAssessment(a),
    progress: summarizeAttempts(statsMap.get(String(a._id)) ?? []),
  }));

  const totals = data.reduce(
    (acc, item) => {
      acc.assessments += 1;
      acc.attempts += item.progress.attemptsCount;
      acc.completed += item.progress.completedCount;
      if (typeof item.progress.averagePercentage === 'number') {
        acc.percentages.push(item.progress.averagePercentage);
      }
      return acc;
    },
    { assessments: 0, attempts: 0, completed: 0, percentages: [] as number[] },
  );

  const bestOverall = data
    .map(d => d.progress.bestScore?.percentage)
    .filter((v): v is number => typeof v === 'number');

  return {
    assessments: data,
    statistics: {
      totalAssessments: totals.assessments,
      totalAttempts: totals.attempts,
      completedAssessments: data.filter(d => d.progress.completedCount > 0).length,
      averageScorePercentage: totals.percentages.length
        ? Math.round((totals.percentages.reduce((a, b) => a + b, 0) / totals.percentages.length) * 100) / 100
        : null,
      bestScorePercentage: bestOverall.length ? Math.max(...bestOverall) : null,
    },
  };
}

async function findPublishedAssessment(assessmentId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment = await SystemDesignAssessment.findOne({ _id: assessmentId, ...userAssessmentFilter() }).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  return assessment;
}

export async function getUserAssessment(userId: string, assessmentId: string) {
  const assessment: any = await findPublishedAssessment(assessmentId);
  const allComponents = await listAllComponentsRaw();
  const allowedKeys: string[] = assessment.allowedComponentKeys ?? [];
  const starterKeys = new Set<string>((assessment.starter?.diagram?.nodes ?? []).map((n: any) => n.componentKey));
  const allowedSet = new Set(allowedKeys);
  const components = allComponents
    .filter((c: any) => !c.isArchived && c.isActive && (allowedSet.size === 0 || allowedSet.has(c.key) || starterKeys.has(c.key)))
    .map(serializeComponent);

  const attempts = await SystemDesignAttempt.find({ userId: new mongoose.Types.ObjectId(userId), assessmentId: assessment._id })
    .select('attemptNumber status totalScore maxMarks percentage timeSpentSeconds startedAt submittedAt lastSavedAt')
    .sort({ attemptNumber: -1 })
    .lean();
  const reviewAllowed = assessment.reviewPreviousAttempts !== false;
  const previousAttempts = attempts.map((a: any) => ({
    id: String(a._id),
    attemptNumber: a.attemptNumber,
    status: a.status,
    totalScore: reviewAllowed ? a.totalScore : null,
    maxMarks: reviewAllowed ? a.maxMarks : null,
    percentage: reviewAllowed ? a.percentage : null,
    timeSpentSeconds: reviewAllowed ? a.timeSpentSeconds : null,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
  }));

  const hints = (assessment.hints ?? []).map((h: any) => ({
    id: h.id,
    availableAfterMinutes: h.availableAfterMinutes,
    penaltyMarks: h.penaltyMarks,
  }));

  return {
    assessment: {
      ...baseUserAssessment(assessment),
      problemStatement: assessment.problemStatement ?? '',
      functionalRequirements: assessment.functionalRequirements ?? [],
      nonFunctionalRequirements: assessment.nonFunctionalRequirements ?? [],
      constraints: assessment.constraints ?? [],
      instructions: assessment.instructions ?? [],
      expectedTraffic: assessment.expectedTraffic ?? '',
      expectedUsers: assessment.expectedUsers ?? '',
      dataStorageRequirements: assessment.dataStorageRequirements ?? '',
      performanceConstraints: assessment.performanceConstraints ?? '',
      availabilityRequirements: assessment.availabilityRequirements ?? '',
      designConstraints: assessment.designConstraints ?? '',
      hintsEnabled: assessment.hintsEnabled !== false,
      starter: {
        mode: assessment.starter?.mode ?? 'BLANK',
        label: assessment.starter?.label ?? '',
        diagram: assessment.starter?.diagram ?? { nodes: [], edges: [] },
        lockedNodeIds: assessment.starter?.lockedNodeIds ?? [],
        lockedEdgeIds: assessment.starter?.lockedEdgeIds ?? [],
      },
      evaluationOverview: (assessment.evaluationConfig?.criteria ?? []).map((c: any) => ({
        key: c.key,
        label: c.label,
        maxMarks: c.maxMarks,
      })),
      hints,
      previousAttempts,
      progress: summarizeAttempts(attempts),
    },
    components,
  };
}

// ── Admin: assessment management ─────────────────────────────────────────────

export async function listAssessmentsAdmin(filters: { status?: string; search?: string } = {}) {
  const query: any = {};
  if (filters.status) query.status = filters.status;
  if (filters.search) {
    const safe = String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80);
    query.$or = [{ title: { $regex: safe, $options: 'i' } }, { slug: { $regex: safe, $options: 'i' } }];
  }
  const rows = await SystemDesignAssessment.find(query).sort({ updatedAt: -1 }).lean();
  const ids = rows.map(r => r._id);
  const attemptCounts = await SystemDesignAttempt.aggregate([
    { $match: { assessmentId: { $in: ids } } },
    { $group: { _id: '$assessmentId', total: { $sum: 1 }, evaluated: { $sum: { $cond: [{ $eq: ['$status', 'EVALUATED'] }, 1, 0] } } } },
  ]);
  const countBy = new Map(attemptCounts.map((r: any) => [String(r._id), r]));
  return rows.map((row: any) => {
    const counts: any = countBy.get(String(row._id)) ?? { total: 0, evaluated: 0 };
    return {
      ...row,
      id: String(row._id),
      attemptsCount: counts.total,
      evaluatedCount: counts.evaluated,
    };
  });
}

export async function getAssessmentAdmin(assessmentId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment = await SystemDesignAssessment.findById(assessmentId).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  return assessment;
}

async function ensureUniqueSlug(slug: string, excludeId?: string) {
  let candidate = slug || 'assessment';
  let suffix = 2;
  for (let i = 0; i < 50; i++) {
    const existing = await SystemDesignAssessment.findOne({ slug: candidate }).select('_id').lean();
    if (!existing || (excludeId && String(existing._id) === String(excludeId))) return candidate;
    candidate = `${slug}-${suffix}`;
    suffix += 1;
  }
  return `${slug}-${Date.now()}`;
}

export async function createAssessment(body: any, userId: string) {
  const allComponents = await listAllComponentsRaw();
  const payload = buildAssessmentPayload(body, allComponents);
  payload.slug = await ensureUniqueSlug(payload.slug);
  payload.status = 'DRAFT';
  const created = await SystemDesignAssessment.create({ ...payload, createdBy: userId, updatedBy: userId });
  return created.toObject();
}

export async function updateAssessment(assessmentId: string, body: any, userId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const existing = await SystemDesignAssessment.findById(assessmentId);
  if (!existing) throw new SdHttpError(404, 'Assessment not found');
  const allComponents = await listAllComponentsRaw();
  const payload = buildAssessmentPayload(body, allComponents, existing);
  const wantsSlugChange = body && typeof body.slug === 'string' && slugify(body.slug) !== existing.slug;
  if (wantsSlugChange || payload.slug !== existing.slug) {
    payload.slug = await ensureUniqueSlug(payload.slug !== existing.slug ? payload.slug : existing.slug, assessmentId);
  }
  if (existing.status === 'PUBLISHED' && payload.status === 'DRAFT' && body?.status === undefined) {
    // Keep the published state unless the admin explicitly changes it via publish/unpublish.
    payload.status = 'PUBLISHED';
  }
  const updated = await SystemDesignAssessment.findByIdAndUpdate(
    assessmentId,
    { $set: { ...payload, version: (existing.version ?? 1) + 1, updatedBy: userId } },
    { new: true },
  ).lean();
  return updated;
}

export async function deleteAssessment(assessmentId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const existing = await SystemDesignAssessment.findById(assessmentId);
  if (!existing) throw new SdHttpError(404, 'Assessment not found');
  const attempts = await SystemDesignAttempt.countDocuments({ assessmentId: existing._id });
  if (attempts > 0) {
    existing.status = 'ARCHIVED';
    existing.archivedAt = new Date();
    existing.visibility = 'HIDDEN';
    await existing.save();
    return { archived: true, deleted: false, message: 'Assessment has attempts, so it was archived instead of deleted.' };
  }
  await SystemDesignAssessment.deleteOne({ _id: existing._id });
  return { archived: false, deleted: true, message: 'Assessment deleted.' };
}

export async function duplicateAssessment(assessmentId: string, userId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const source = await SystemDesignAssessment.findById(assessmentId).lean();
  if (!source) throw new SdHttpError(404, 'Assessment not found');
  const { _id, createdAt, updatedAt, publishedAt, archivedAt, ...rest } = source as any;
  const baseSlug = slugify(`${source.slug}-copy`);
  const slug = await ensureUniqueSlug(baseSlug);
  const copy = await SystemDesignAssessment.create({
    ...rest,
    slug,
    title: `${source.title} (Copy)`.slice(0, 160),
    status: 'DRAFT',
    publishedAt: null,
    archivedAt: null,
    version: 1,
    createdBy: userId,
    updatedBy: userId,
  });
  return copy.toObject();
}

export async function publishAssessment(assessmentId: string, userId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment = await SystemDesignAssessment.findById(assessmentId);
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  assertAssessmentPublishable(assessment.toObject());
  assessment.status = 'PUBLISHED';
  assessment.publishedAt = new Date();
  assessment.updatedBy = userId as any;
  await assessment.save();
  return assessment.toObject();
}

export async function unpublishAssessment(assessmentId: string, userId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment = await SystemDesignAssessment.findByIdAndUpdate(
    assessmentId,
    { $set: { status: 'DRAFT', updatedBy: userId } },
    { new: true },
  ).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  return assessment;
}

export async function archiveAssessment(assessmentId: string, userId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment = await SystemDesignAssessment.findByIdAndUpdate(
    assessmentId,
    { $set: { status: 'ARCHIVED', archivedAt: new Date(), visibility: 'HIDDEN', updatedBy: userId } },
    { new: true },
  ).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  return assessment;
}

export async function listAttemptsAdmin(filters: { status?: string; assessmentId?: string; page?: number; limit?: number } = {}) {
  const query: any = {};
  if (filters.status) query.status = filters.status;
  if (filters.assessmentId) {
    if (!isValidObjectId(filters.assessmentId)) throw new SdHttpError(400, 'Invalid assessment id');
    query.assessmentId = new mongoose.Types.ObjectId(filters.assessmentId);
  }
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
  const [rows, total] = await Promise.all([
    SystemDesignAttempt.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('userId', 'email profile.firstName profile.lastName')
      .populate('assessmentId', 'title category difficulty')
      .select('userId assessmentId assessmentVersion attemptNumber status startedAt lastSavedAt submittedAt timeSpentSeconds totalScore maxMarks percentage')
      .lean(),
    SystemDesignAttempt.countDocuments(query),
  ]);
  return {
    attempts: rows.map((a: any) => ({
      id: String(a._id),
      user: a.userId
        ? {
            id: String(a.userId._id),
            email: a.userId.email,
            name: `${a.userId.profile?.firstName ?? ''} ${a.userId.profile?.lastName ?? ''}`.trim() || a.userId.email,
          }
        : null,
      assessment: a.assessmentId
        ? { id: String(a.assessmentId._id), title: a.assessmentId.title, category: a.assessmentId.category, difficulty: a.assessmentId.difficulty }
        : null,
      assessmentVersion: a.assessmentVersion,
      attemptNumber: a.attemptNumber,
      status: a.status,
      startedAt: a.startedAt,
      lastSavedAt: a.lastSavedAt,
      submittedAt: a.submittedAt,
      timeSpentSeconds: a.timeSpentSeconds,
      totalScore: a.totalScore,
      maxMarks: a.maxMarks,
      percentage: a.percentage,
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getAttemptAdmin(attemptId: string) {
  if (!isValidObjectId(attemptId)) throw new SdHttpError(404, 'Attempt not found');
  const attempt: any = await SystemDesignAttempt.findById(attemptId)
    .populate('userId', 'email profile.firstName profile.lastName')
    .populate('assessmentId', 'title category difficulty maxMarks starter')
    .lean();
  if (!attempt) throw new SdHttpError(404, 'Attempt not found');
  const evaluation: any = attempt.evaluationId
    ? await SystemDesignEvaluation.findOne({ attemptId: attempt._id }).lean()
    : null;

  return {
    id: String(attempt._id),
    user: attempt.userId
      ? {
          id: String(attempt.userId._id),
          email: attempt.userId.email,
          name: `${attempt.userId.profile?.firstName ?? ''} ${attempt.userId.profile?.lastName ?? ''}`.trim() || attempt.userId.email,
        }
      : null,
    assessment: attempt.assessmentId
      ? {
          id: String(attempt.assessmentId._id),
          title: attempt.assessmentId.title,
          category: attempt.assessmentId.category,
          difficulty: attempt.assessmentId.difficulty,
          maxMarks: attempt.assessmentId.maxMarks,
        }
      : null,
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt,
    submittedAt: attempt.submittedAt,
    expiresAt: attempt.expiresAt,
    timeSpentSeconds: attempt.timeSpentSeconds,
    totalScore: attempt.totalScore,
    maxMarks: attempt.maxMarks,
    percentage: attempt.percentage,
    architecture: attempt.finalArchitecture ?? attempt.architecture ?? { nodes: [], edges: [] },
    revealedHints: attempt.revealedHints ?? [],
    evaluation: evaluation
      ? {
          ...publicEvaluation(evaluation as any),
          // Admins can inspect hidden rule outcomes when present in storage.
          criteria: (evaluation.criteria ?? []).map((c: any) => ({
            ...c,
            checks: (c.checks ?? []).map((chk: any) => ({ ...chk })),
          })),
          aiFeedback: evaluation.aiFeedback,
          engineVersion: evaluation.engineVersion,
          evaluatedAt: evaluation.evaluatedAt,
        }
      : null,
  };
}

export async function getAdminAnalytics() {
  const [statusRows, attemptRows, evaluatedAgg, timeAgg, byAssessment] = await Promise.all([
    SystemDesignAssessment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    SystemDesignAttempt.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    SystemDesignEvaluation.aggregate([
      { $group: { _id: null, avgPercentage: { $avg: '$percentage' }, avgScore: { $avg: '$totalScore' }, count: { $sum: 1 } } },
    ]),
    SystemDesignAttempt.aggregate([
      { $match: { status: 'EVALUATED' } },
      { $group: { _id: null, avgTime: { $avg: '$timeSpentSeconds' } } },
    ]),
    SystemDesignAssessment.aggregate([
      { $lookup: { from: 'systemdesignattempts', localField: '_id', foreignField: 'assessmentId', as: 'attempts' } },
      {
        $project: {
          title: 1,
          category: 1,
          difficulty: 1,
          status: 1,
          attempts: { $size: '$attempts' },
          evaluated: { $size: { $filter: { input: '$attempts', as: 'a', cond: { $eq: ['$$a.status', 'EVALUATED'] } } } },
          avgPercentage: {
            $avg: {
              $map: {
                input: { $filter: { input: '$attempts', as: 'a', cond: { $eq: ['$$a.status', 'EVALUATED'] } } },
                as: 'e',
                in: '$$e.percentage',
              },
            },
          },
        },
      },
      { $sort: { attempts: -1 } },
      { $limit: 20 },
    ]),
  ]);

  const statusCounts = Object.fromEntries(statusRows.map((r: any) => [r._id, r.count]));
  const attemptCounts = Object.fromEntries(attemptRows.map((r: any) => [r._id, r.count]));
  const evaluated = evaluatedAgg[0] ?? null;

  return {
    assessments: {
      total: statusRows.reduce((s: number, r: any) => s + r.count, 0),
      published: statusCounts.PUBLISHED ?? 0,
      draft: statusCounts.DRAFT ?? 0,
      archived: statusCounts.ARCHIVED ?? 0,
    },
    attempts: {
      total: attemptRows.reduce((s: number, r: any) => s + r.count, 0),
      inProgress: attemptCounts.IN_PROGRESS ?? 0,
      submitted: attemptCounts.SUBMITTED ?? 0,
      evaluated: attemptCounts.EVALUATED ?? 0,
      averagePercentage: evaluated ? Math.round(Number(evaluated.avgPercentage || 0) * 100) / 100 : null,
      averageScore: evaluated ? Math.round(Number(evaluated.avgScore || 0) * 100) / 100 : null,
      averageTimeSpentSeconds: timeAgg[0]?.avgTime ? Math.round(Number(timeAgg[0].avgTime)) : null,
    },
    byAssessment: byAssessment.map((row: any) => ({
      id: String(row._id),
      title: row.title,
      category: row.category,
      difficulty: row.difficulty,
      status: row.status,
      attempts: row.attempts,
      evaluated: row.evaluated,
      averagePercentage: typeof row.avgPercentage === 'number' ? Math.round(row.avgPercentage * 100) / 100 : null,
    })),
  };
}

/** Validate an admin starter diagram preview without saving. */
export async function validateStarterPreview(diagram: unknown) {
  const allComponents = await listAllComponentsRaw();
  const components = toComponentMap(allComponents);
  const result = validateDiagram(diagram, { components, enforceAllowed: false });
  return { valid: result.valid, errors: result.errors, warnings: result.propertyIssues, architecture: result.architecture };
}
