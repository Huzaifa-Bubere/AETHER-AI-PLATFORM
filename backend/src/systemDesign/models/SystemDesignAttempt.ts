import mongoose, { Schema } from 'mongoose';

const revealedHintSchema = new Schema(
  {
    hintId: { type: String, required: true },
    revealedAt: { type: Date, default: Date.now },
    penaltyMarks: { type: Number, default: 0 },
  },
  { _id: false },
);

/**
 * SystemDesignAttempt — one candidate attempt at one assessment version.
 *
 * The attempt snapshots the evaluation configuration, maximum marks and the
 * component definitions it was started with, so a later admin edit cannot
 * change the rules or component meanings of an attempt already in progress.
 */
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assessmentId: { type: Schema.Types.ObjectId, ref: 'SystemDesignAssessment', required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'], default: 'IN_PROGRESS', index: true },
    startedAt: { type: Date, required: true },
    lastSavedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },

    architecture: { type: Schema.Types.Mixed, default: () => ({ nodes: [], edges: [] }) },
    finalArchitecture: { type: Schema.Types.Mixed, default: null },

    timeSpentSeconds: { type: Number, default: 0 },
    revealedHints: { type: [revealedHintSchema], default: [] },

    evaluationId: { type: Schema.Types.ObjectId, ref: 'SystemDesignEvaluation', default: null },
    totalScore: { type: Number, default: null },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: null },

    // Immutable snapshot for this attempt (never returned to the client raw).
    snapshot: {
      maxMarks: { type: Number, default: 100 },
      allowedComponentKeys: { type: [String], default: [] },
      evaluationConfig: { type: Schema.Types.Mixed, default: {} },
      componentDefinitions: { type: [Schema.Types.Mixed], default: [] },
      lockedNodeIds: { type: [String], default: [] },
      lockedEdgeIds: { type: [String], default: [] },
      starterDiagram: { type: Schema.Types.Mixed, default: null },
    },

    activityRecorded: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ userId: 1, createdAt: -1 });
schema.index({ userId: 1, assessmentId: 1, attemptNumber: 1 }, { unique: true });
schema.index({ assessmentId: 1, status: 1 });

export const SystemDesignAttempt = mongoose.model('SystemDesignAttempt', schema);
