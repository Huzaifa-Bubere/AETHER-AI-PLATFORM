import mongoose, { Schema } from 'mongoose';

const revealedHintSchema = new Schema(
  {
    hintIndex: { type: Number, required: true },
    hintId: { type: String, default: '' },
    revealedAt: { type: Date, default: Date.now },
    penaltyMarks: { type: Number, default: 0 },
  },
  { _id: false },
);

const draftSchema = new Schema(
  {
    language: { type: String, required: true },
    sourceCode: { type: String, default: '' },
    files: {
      type: [{ name: { type: String, default: '' }, content: { type: String, default: '' } }],
      default: [],
    },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const executionEntrySchema = new Schema(
  {
    at: { type: Date, default: Date.now },
    language: { type: String, default: '' },
    status: { type: String, default: '' },
    passed: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    runtimeMs: { type: Number, default: 0 },
    memoryKb: { type: Number, default: null },
    error: { type: String, default: '' },
  },
  { _id: false },
);

/**
 * DebuggingAttempt — one candidate attempt at one version of a debugging problem.
 *
 * `snapshot` freezes the problem version (test cases including hidden ones,
 * language templates, bug metadata, hints and evaluation config) at start time,
 * so later admin edits cannot change an attempt already in progress. The
 * snapshot is never sent to the candidate.
 */
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    problemId: { type: Schema.Types.ObjectId, ref: 'DebuggingProblem', required: true, index: true },
    problemVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'],
      default: 'IN_PROGRESS',
      index: true,
    },
    language: { type: String, required: true },
    sourceCode: { type: String, default: '' },
    files: {
      type: [{ name: { type: String, default: '' }, content: { type: String, default: '' } }],
      default: [],
    },
    drafts: { type: [draftSchema], default: [] },

    startedAt: { type: Date, required: true },
    lastSavedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    timeSpentSeconds: { type: Number, default: 0 },

    runCount: { type: Number, default: 0 },
    executionHistory: { type: [executionEntrySchema], default: [] },
    revealedHints: { type: [revealedHintSchema], default: [] },

    maxMarks: { type: Number, default: 100 },
    score: { type: Number, default: null },
    percentage: { type: Number, default: null },
    evaluationId: { type: Schema.Types.ObjectId, ref: 'DebuggingEvaluation', default: null },
    activityRecorded: { type: Boolean, default: false },

    snapshot: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

schema.index({ userId: 1, createdAt: -1 });
schema.index({ userId: 1, problemId: 1, attemptNumber: 1 }, { unique: true });
schema.index({ problemId: 1, status: 1 });
schema.index({ status: 1, submittedAt: -1 });

export { schema as debuggingAttemptSchema };
export const DebuggingAttempt = mongoose.model('DebuggingAttempt', schema);
export default DebuggingAttempt;
