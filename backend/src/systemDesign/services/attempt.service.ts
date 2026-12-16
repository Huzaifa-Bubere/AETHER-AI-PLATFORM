import mongoose from 'mongoose';
import { SystemDesignAssessment } from '../models/SystemDesignAssessment';
import { SystemDesignAttempt } from '../models/SystemDesignAttempt';
import { SystemDesignComponent } from '../models/SystemDesignComponent';
import { SystemDesignEvaluation } from '../models/SystemDesignEvaluation';
import {
  MAX_ATTEMPTS_PER_ASSESSMENT,
  SD_CATEGORY_LABELS,
  SD_DIFFICULTY_LABELS,
} from '../constants';
import { recordActivity } from '../../services/activity.service';
import { publicComponentDef, isValidObjectId } from './component.service';
import { toComponentMap, validateDiagram } from './diagram.service';
import {
  emptyAiFeedback,
  evaluateDesign,
  generateAiFeedback,
  publicEvaluation,
  validateDesignAgainstRules,
} from './evaluation.service';
import { userAssessmentFilter } from './assessment.service';
import { SdHttpError } from './utils';

function plainComponentDef(c: any) {
  return {
    key: c.key,
    name: c.name,
    description: c.description ?? '',
    category: c.category,
    categoryLabel: c.categoryLabel || c.category,
    icon: c.icon || 'Box',
    defaultConfig: c.defaultConfig ?? {},
    propertySchema: c.propertySchema ?? [],
    inputHandles: c.inputHandles?.length ? c.inputHandles : [{ id: 'in', label: 'Input' }],
    outputHandles: c.outputHandles?.length ? c.outputHandles : [{ id: 'out', label: 'Output' }],
    supportedConnections: c.supportedConnections ?? [],
    version: c.version ?? 1,
    isActive: true,
    isArchived: false,
  };
}

function assessmentSummaryForAttempt(assessment: any) {
  return {
    id: String(assessment._id),
    title: assessment.title,
    category: assessment.category,
    categoryLabel: SD_CATEGORY_LABELS[assessment.category] ?? assessment.category,
    difficulty: assessment.difficulty,
    difficultyLabel: SD_DIFFICULTY_LABELS[assessment.difficulty] ?? assessment.difficulty,
    durationMinutes: assessment.durationMinutes,
    maxMarks: assessment.maxMarks,
    allowResubmission: Boolean(assessment.allowResubmission),
    reviewPreviousAttempts: assessment.reviewPreviousAttempts !== false,
    hintsEnabled: assessment.hintsEnabled !== false,
  };
}

export function publicAttempt(attempt: any, assessment: any) {
  const now = Date.now();
  const started = new Date(attempt.startedAt).getTime();
  const expiresAt = new Date(attempt.expiresAt);
  const remaining = attempt.status === 'IN_PROGRESS'
    ? Math.max(0, Math.floor((expiresAt.getTime() - now) / 1000))
    : 0;
  const elapsedMinutes = Math.floor((now - started) / 60000);
  const revealed = attempt.revealedHints ?? [];
  return {
    id: String(attempt._id),
    assessmentId: String(attempt.assessmentId),
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    lastSavedAt: attempt.lastSavedAt ?? null,
    submittedAt: attempt.submittedAt ?? null,
    expiresAt: attempt.expiresAt,
    serverTime: new Date(now).toISOString(),
    timeRemainingSeconds: remaining,
    timeLimitSeconds: (assessment.durationMinutes ?? 0) * 60,
    timeSpentSeconds: attempt.timeSpentSeconds ?? 0,
    architecture: attempt.architecture ?? { nodes: [], edges: [] },
    maxMarks: attempt.maxMarks,
    totalScore: attempt.totalScore ?? null,
    percentage: attempt.percentage ?? null,
    revealedHints: revealed.map((h: any) => ({ hintId: h.hintId, revealedAt: h.revealedAt, penaltyMarks: h.penaltyMarks })),
    lockedNodeIds: attempt.snapshot?.lockedNodeIds ?? [],
    lockedEdgeIds: attempt.snapshot?.lockedEdgeIds ?? [],
    assessment: assessmentSummaryForAttempt(assessment),
    components: (attempt.snapshot?.componentDefinitions ?? []).map(publicComponentDef),
    hints: (assessment.hints ?? []).map((h: any) => {
      const isRevealed = revealed.find((r: any) => r.hintId === h.id);
      return {
        id: h.id,
        availableAfterMinutes: h.availableAfterMinutes ?? 0,
        penaltyMarks: h.penaltyMarks ?? 0,
        available: attempt.status === 'IN_PROGRESS' && elapsedMinutes >= (h.availableAfterMinutes ?? 0),
        revealed: Boolean(isRevealed),
        text: isRevealed ? h.text : undefined,
      };
    }),
  };
}

async function ownedAttempt(userId: string, attemptId: string) {
  if (!isValidObjectId(attemptId)) throw new SdHttpError(404, 'Attempt not found');
  const attempt = await SystemDesignAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw new SdHttpError(404, 'Attempt not found');
  return attempt;
}

function snapshotLockOptions(attempt: any) {
  const starter = attempt.snapshot?.starterDiagram;
  const lockedNodeIds: string[] = attempt.snapshot?.lockedNodeIds ?? [];
  const lockedEdgeIds: string[] = attempt.snapshot?.lockedEdgeIds ?? [];
  return {
    allowedKeys: attempt.snapshot?.allowedComponentKeys ?? [],
    lockedNodeIds,
    lockedEdgeIds,
    lockedStarter: {
      nodes: (starter?.nodes ?? []) as Array<{ id: string; componentKey: string }>,
      edges: (starter?.edges ?? []) as Array<{ id: string; source: string; target: string; connectionType: string }>,
    },
  };
}

export async function startAttempt(userId: string, assessmentId: string) {
  if (!isValidObjectId(assessmentId)) throw new SdHttpError(404, 'Assessment not found');
  const assessment: any = await SystemDesignAssessment.findOne({ _id: assessmentId, ...userAssessmentFilter() }).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found or not available');

  const oid = new mongoose.Types.ObjectId(userId);

  const active = await SystemDesignAttempt.findOne({ userId: oid, assessmentId: assessment._id, status: 'IN_PROGRESS' }).sort({ attemptNumber: -1 });
  if (active) {
    if (new Date(active.expiresAt).getTime() > Date.now()) {
      return { attempt: publicAttempt(active.toObject(), assessment), resumed: true };
    }
    active.status = 'ABANDONED';
    await active.save();
  }

  const previousSubmitted = await SystemDesignAttempt.findOne({
    userId: oid,
    assessmentId: assessment._id,
    status: { $in: ['SUBMITTED', 'EVALUATED'] },
  }).select('_id').lean();
  if (previousSubmitted && !assessment.allowResubmission) {
    throw new SdHttpError(409, 'This assessment does not allow another attempt');
  }

  const attemptCount = await SystemDesignAttempt.countDocuments({ userId: oid, assessmentId: assessment._id });
  if (attemptCount >= MAX_ATTEMPTS_PER_ASSESSMENT) {
    throw new SdHttpError(409, 'Maximum number of attempts reached for this assessment');
  }

  const allComponents = await SystemDesignComponent.find({}).lean();
  const components = toComponentMap(allComponents);
  const allowedKeys: string[] = assessment.allowedComponentKeys ?? [];
  const starterRaw = assessment.starter?.diagram ?? { nodes: [], edges: [] };
  // Starter items can be locked either by explicit id list or by their own
  // `locked: true` flag (used by the sample assessments). Derive both so the
  // server enforces the same locks the editor shows.
  const rawStarterNodes: any[] = Array.isArray(starterRaw?.nodes) ? starterRaw.nodes : [];
  const rawStarterEdges: any[] = Array.isArray(starterRaw?.edges) ? starterRaw.edges : [];
  const lockedNodeIds: string[] = Array.from(new Set<string>([
    ...(assessment.starter?.lockedNodeIds ?? []),
    ...rawStarterNodes.filter(n => n && n.locked === true && typeof n.id === 'string').map(n => n.id as string),
  ]));
  const lockedEdgeIds: string[] = Array.from(new Set<string>([
    ...(assessment.starter?.lockedEdgeIds ?? []),
    ...rawStarterEdges.filter(e => e && e.locked === true && typeof e.id === 'string').map(e => e.id as string),
  ]));
  const starterValidation = validateDiagram(starterRaw, {
    components,
    enforceAllowed: false,
    lockedNodeIds: [],
    lockedEdgeIds: [],
  });
  const starterArchitecture = {
    nodes: starterValidation.architecture.nodes.map(n => ({
      ...n,
      locked: lockedNodeIds.includes(n.id) || Boolean(n.locked),
    })),
    edges: starterValidation.architecture.edges.map(e => ({
      ...e,
      locked: lockedEdgeIds.includes(e.id) || Boolean(e.locked),
    })),
  };

  const starterKeys = new Set(starterArchitecture.nodes.map(n => n.componentKey));
  const componentDefinitions = allComponents
    .filter(c => {
      if (c.isArchived || !c.isActive) return false;
      if (allowedKeys.length === 0) return true;
      return allowedKeys.includes(c.key) || starterKeys.has(c.key);
    })
    .map(plainComponentDef);

  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + assessment.durationMinutes * 60000);
  const snapshot = {
    maxMarks: assessment.maxMarks,
    allowedComponentKeys: allowedKeys,
    evaluationConfig: assessment.evaluationConfig ?? {},
    componentDefinitions,
    lockedNodeIds,
    lockedEdgeIds,
    starterDiagram: starterArchitecture,
  };

  let created: any = null;
  let lastError: any = null;
  for (let offset = 0; offset < 3 && !created; offset++) {
    try {
      created = await SystemDesignAttempt.create({
        userId: oid,
        assessmentId: assessment._id,
        assessmentVersion: assessment.version ?? 1,
        attemptNumber: attemptCount + 1 + offset,
        status: 'IN_PROGRESS',
        startedAt,
        expiresAt,
        architecture: starterArchitecture,
        maxMarks: assessment.maxMarks,
        snapshot,
      });
    } catch (error: any) {
      lastError = error;
      if (error?.code !== 11000) throw error;
    }
  }
  if (!created) {
    if (lastError && lastError.code !== 11000) throw lastError;
    throw new SdHttpError(409, 'Could not start an attempt. Please retry.');
  }

  return { attempt: publicAttempt(created.toObject(), assessment), resumed: false };
}

export async function getAttempt(userId: string, attemptId: string) {
  const attempt = await ownedAttempt(userId, attemptId);
  const assessment: any = await SystemDesignAssessment.findById(attempt.assessmentId).lean();
  const fallbackAssessment = {
    _id: attempt.assessmentId,
    title: 'System design assessment',
    category: '',
    difficulty: '',
    durationMinutes: Math.round((new Date(attempt.expiresAt).getTime() - new Date(attempt.startedAt).getTime()) / 60000),
    maxMarks: attempt.maxMarks,
    hints: [],
  };
  return { attempt: publicAttempt(attempt.toObject(), assessment ?? fallbackAssessment) };
}

export async function saveAttempt(userId: string, attemptId: string, architecture: unknown) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new SdHttpError(409, 'This attempt is no longer editable');
  }
  const now = new Date();
  if (now.getTime() > new Date(attempt.expiresAt).getTime()) {
    throw new SdHttpError(409, 'Assessment time has expired. Submit your design to finish.');
  }
  const components = toComponentMap(attempt.snapshot?.componentDefinitions ?? []);
  const validation = validateDiagram(architecture, {
    components,
    ...snapshotLockOptions(attempt),
  });
  if (!validation.valid) {
    throw new SdHttpError(400, validation.errors[0] || 'Invalid architecture', { errors: validation.errors });
  }

  const updated = await SystemDesignAttempt.findOneAndUpdate(
    { _id: attempt._id, userId: attempt.userId, status: 'IN_PROGRESS' },
    { $set: { architecture: validation.architecture, lastSavedAt: now } },
    { new: true },
  ).lean();
  if (!updated) throw new SdHttpError(409, 'Attempt state changed. Reload and try again.');

  return {
    savedAt: updated.lastSavedAt,
    serverTime: now.toISOString(),
    architecture: updated.architecture,
    stats: {
      components: validation.architecture.nodes.length,
      connections: validation.architecture.edges.length,
    },
    propertyIssues: validation.propertyIssues,
  };
}

export async function validateAttempt(userId: string, attemptId: string, architecture?: unknown) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new SdHttpError(409, 'Validation is only available while the attempt is in progress');
  }
  const components = toComponentMap(attempt.snapshot?.componentDefinitions ?? []);
  const raw = architecture !== undefined ? architecture : attempt.architecture;
  const validation = validateDesignAgainstRules({
    maxMarks: attempt.snapshot?.maxMarks ?? attempt.maxMarks,
    evaluationConfig: attempt.snapshot?.evaluationConfig ?? {},
    architecture: raw,
    components,
  });
  const remaining = Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
  return {
    valid: validation.valid,
    stats: validation.stats,
    issues: validation.issues,
    timeRemainingSeconds: remaining,
    serverTime: new Date().toISOString(),
  };
}

export async function revealHint(userId: string, attemptId: string, hintId: string) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw new SdHttpError(409, 'Hints are only available during an active attempt');
  const assessment: any = await SystemDesignAssessment.findById(attempt.assessmentId).lean();
  if (!assessment) throw new SdHttpError(404, 'Assessment not found');
  if (assessment.hintsEnabled === false) throw new SdHttpError(403, 'Hints are disabled for this assessment');
  const hint = (assessment.hints ?? []).find((h: any) => h.id === hintId);
  if (!hint) throw new SdHttpError(404, 'Hint not found');

  const already = (attempt.revealedHints ?? []).find((h: any) => h.hintId === hintId);
  if (already) {
    return { hintId, text: hint.text, penaltyMarks: already.penaltyMarks, alreadyRevealed: true };
  }

  const elapsedMinutes = Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 60000);
  if (elapsedMinutes < (hint.availableAfterMinutes ?? 0)) {
    throw new SdHttpError(409, `This hint becomes available after ${hint.availableAfterMinutes} minutes`);
  }

  attempt.revealedHints.push({
    hintId,
    revealedAt: new Date(),
    penaltyMarks: Math.max(0, Number(hint.penaltyMarks) || 0),
  });
  await attempt.save();
  return { hintId, text: hint.text, penaltyMarks: hint.penaltyMarks ?? 0, alreadyRevealed: false };
}

function computeTimeSpent(startedAt: Date, submittedAt: Date, durationMinutes: number): number {
  const raw = Math.round((submittedAt.getTime() - startedAt.getTime()) / 1000);
  return Math.min(Math.max(0, raw), Math.max(0, durationMinutes * 60));
}

export async function submitAttempt(userId: string, attemptId: string, architecture?: unknown) {
  const attempt = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') {
    throw new SdHttpError(409, 'This attempt has already been submitted');
  }

  const components = toComponentMap(attempt.snapshot?.componentDefinitions ?? []);
  const raw = architecture !== undefined ? architecture : attempt.architecture;
  const validation = validateDiagram(raw, { components, ...snapshotLockOptions(attempt) });
  if (!validation.valid) {
    throw new SdHttpError(400, validation.errors[0] || 'Invalid architecture', { errors: validation.errors });
  }

  const submittedAt = new Date();
  const claimed = await SystemDesignAttempt.findOneAndUpdate(
    { _id: attempt._id, userId: attempt.userId, status: 'IN_PROGRESS' },
    {
      $set: {
        status: 'SUBMITTED',
        submittedAt,
        lastSavedAt: submittedAt,
        architecture: validation.architecture,
        finalArchitecture: validation.architecture,
      },
    },
    { new: true },
  ).lean();
  if (!claimed) throw new SdHttpError(409, 'This attempt has already been submitted');

  try {
    const evaluation = evaluateDesign({
      maxMarks: claimed.snapshot?.maxMarks ?? claimed.maxMarks,
      evaluationConfig: claimed.snapshot?.evaluationConfig ?? {},
      architecture: validation.architecture,
      components,
      revealedHints: claimed.revealedHints ?? [],
    });

    const assessment: any = await SystemDesignAssessment.findById(claimed.assessmentId).lean();
    let aiFeedback = emptyAiFeedback('AI feedback is disabled for this assessment.');
    if (assessment?.aiFeedbackEnabled !== false) {
      aiFeedback = await generateAiFeedback({
        assessment: assessment ?? {},
        architecture: validation.architecture,
        components,
        evaluation,
      });
    }

    const durationMinutes = assessment?.durationMinutes ?? Math.round((new Date(claimed.expiresAt).getTime() - new Date(claimed.startedAt).getTime()) / 60000);
    const timeSpentSeconds = computeTimeSpent(new Date(claimed.startedAt), submittedAt, durationMinutes);

    const evaluationDoc = await SystemDesignEvaluation.create({
      attemptId: claimed._id,
      userId: claimed.userId,
      assessmentId: claimed.assessmentId,
      assessmentVersion: claimed.assessmentVersion,
      engineVersion: evaluation.engineVersion,
      criteria: evaluation.criteria,
      totalScore: evaluation.totalScore,
      rawScore: evaluation.rawScore,
      maxMarks: evaluation.maxMarks,
      percentage: evaluation.percentage,
      hintPenalty: evaluation.hintPenalty,
      ruleViolations: evaluation.ruleViolations,
      missingComponents: evaluation.missingComponents,
      forbiddenComponents: evaluation.forbiddenComponents,
      invalidConnections: evaluation.invalidConnections,
      requiredConnectionsMissing: evaluation.requiredConnectionsMissing,
      propertyIssues: evaluation.propertyIssues,
      warnings: evaluation.warnings,
      stats: { ...evaluation.stats, correctComponents: evaluation.correctComponents.length, timeSpentSeconds },
      aiFeedback,
      evaluatedAt: new Date(),
    });

    await SystemDesignAttempt.updateOne(
      { _id: claimed._id, status: 'SUBMITTED' },
      {
        $set: {
          status: 'EVALUATED',
          evaluationId: evaluationDoc._id,
          totalScore: evaluation.totalScore,
          maxMarks: evaluation.maxMarks,
          percentage: evaluation.percentage,
          timeSpentSeconds,
          activityRecorded: true,
        },
      },
    );

    await recordActivity({
      userId,
      eventType: 'SYSTEM_DESIGN_COMPLETED',
      entityType: 'SYSTEM_DESIGN_ATTEMPT',
      entityId: String(claimed._id),
      entityLabel: assessment?.title ?? 'System design assessment',
      metadata: {
        assessmentId: String(claimed.assessmentId),
        assessmentVersion: claimed.assessmentVersion,
        totalScore: evaluation.totalScore,
        maxMarks: evaluation.maxMarks,
        percentage: evaluation.percentage,
        category: assessment?.category,
        difficulty: assessment?.difficulty,
      },
    });

    return getResult(userId, attemptId);
  } catch (error) {
    // Release the claim so the candidate can retry instead of being stuck.
    await SystemDesignAttempt.updateOne(
      { _id: claimed._id, status: 'SUBMITTED' },
      { $set: { status: 'IN_PROGRESS' } },
    ).catch(() => {});
    throw error;
  }
}

export async function getResult(userId: string, attemptId: string) {
  const attempt: any = await ownedAttempt(userId, attemptId);
  if (attempt.status !== 'EVALUATED' && attempt.status !== 'SUBMITTED') {
    throw new SdHttpError(409, 'This attempt has not been submitted yet');
  }
  const evaluation: any = await SystemDesignEvaluation.findOne({ attemptId: attempt._id }).lean();
  if (!evaluation) throw new SdHttpError(404, 'Evaluation result is not available yet');
  const assessment: any = await SystemDesignAssessment.findById(attempt.assessmentId).lean();

  const publicEval = publicEvaluation({
    ...(evaluation as any),
    criteria: (evaluation.criteria ?? []).map((c: any) => ({
      key: c.key,
      label: c.label,
      maxMarks: c.maxMarks,
      awardedMarks: c.awardedMarks,
      checks: (c.checks ?? []).map((chk: any) => ({
        id: chk.id,
        label: chk.label,
        matched: chk.matched,
        weight: chk.weight,
        hidden: Boolean(chk.hidden),
      })),
    })),
  } as any);

  const timeSpentSeconds = attempt.timeSpentSeconds ??
    Math.max(0, Math.round((new Date(attempt.submittedAt ?? Date.now()).getTime() - new Date(attempt.startedAt).getTime()) / 1000));

  return {
    attemptId: String(attempt._id),
    assessmentId: String(attempt.assessmentId),
    assessmentVersion: attempt.assessmentVersion,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    timeSpentSeconds,
    timeLimitSeconds: assessment ? assessment.durationMinutes * 60 : null,
    assessment: assessment
      ? {
          ...assessmentSummaryForAttempt(assessment),
          problemStatement: assessment.problemStatement ?? '',
        }
      : null,
    evaluation: {
      ...publicEval,
      evaluatedAt: evaluation.evaluatedAt,
      aiFeedback: evaluation.aiFeedback ?? emptyAiFeedback('AI feedback is not available.'),
    },
    finalArchitecture: attempt.finalArchitecture ?? attempt.architecture ?? { nodes: [], edges: [] },
    components: (attempt.snapshot?.componentDefinitions ?? []).map(publicComponentDef),
    revealedHints: attempt.revealedHints ?? [],
  };
}

export async function getHistory(userId: string) {
  const oid = new mongoose.Types.ObjectId(userId);
  const rows = await SystemDesignAttempt.find({ userId: oid })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('assessmentId', 'title category difficulty durationMinutes maxMarks allowResubmission reviewPreviousAttempts')
    .lean();

  const attempts = rows.map((a: any) => {
    const assessment = a.assessmentId;
    const reviewAllowed = assessment?.reviewPreviousAttempts !== false;
    return {
      id: String(a._id),
      assessmentId: assessment?._id ? String(assessment._id) : null,
      assessmentTitle: assessment?.title ?? 'System design assessment',
      category: assessment?.category ?? null,
      categoryLabel: assessment?.category ? SD_CATEGORY_LABELS[assessment.category] ?? assessment.category : null,
      difficulty: assessment?.difficulty ?? null,
      attemptNumber: a.attemptNumber,
      status: a.status,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      timeSpentSeconds: a.timeSpentSeconds ?? 0,
      totalScore: reviewAllowed ? a.totalScore ?? null : null,
      maxMarks: reviewAllowed ? a.maxMarks ?? assessment?.maxMarks ?? null : null,
      percentage: reviewAllowed ? a.percentage ?? null : null,
      canReview: a.status === 'EVALUATED' && reviewAllowed,
    };
  });

  const evaluated = attempts.filter(a => typeof a.percentage === 'number');
  const percentages = evaluated.map(a => Number(a.percentage));
  return {
    attempts,
    statistics: {
      totalAttempts: attempts.length,
      completedAttempts: evaluated.length,
      averagePercentage: percentages.length
        ? Math.round((percentages.reduce((x, y) => x + y, 0) / percentages.length) * 100) / 100
        : null,
      bestPercentage: percentages.length ? Math.max(...percentages) : null,
    },
  };
}
