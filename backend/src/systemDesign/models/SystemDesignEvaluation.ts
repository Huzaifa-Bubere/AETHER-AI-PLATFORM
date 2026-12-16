import mongoose, { Schema } from 'mongoose';

const criterionResultSchema = new Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    maxMarks: { type: Number, required: true },
    awardedMarks: { type: Number, required: true },
    checks: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false },
);

/**
 * SystemDesignEvaluation — authoritative, versioned result for one attempt.
 *
 * Written once at submission. Rule-based scores are computed on the server and
 * AI feedback is stored separately; AI output never changes the numeric score.
 */
const schema = new Schema(
  {
    attemptId: { type: Schema.Types.ObjectId, ref: 'SystemDesignAttempt', required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assessmentId: { type: Schema.Types.ObjectId, ref: 'SystemDesignAssessment', required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    engineVersion: { type: String, required: true },

    criteria: { type: [criterionResultSchema], default: [] },
    totalScore: { type: Number, required: true },
    rawScore: { type: Number, required: true },
    maxMarks: { type: Number, required: true },
    percentage: { type: Number, required: true },
    hintPenalty: { type: Number, default: 0 },

    ruleViolations: { type: [Schema.Types.Mixed], default: [] },
    missingComponents: { type: [Schema.Types.Mixed], default: [] },
    forbiddenComponents: { type: [Schema.Types.Mixed], default: [] },
    invalidConnections: { type: [Schema.Types.Mixed], default: [] },
    requiredConnectionsMissing: { type: [Schema.Types.Mixed], default: [] },
    propertyIssues: { type: [Schema.Types.Mixed], default: [] },
    warnings: { type: [Schema.Types.Mixed], default: [] },
    stats: { type: Schema.Types.Mixed, default: {} },

    aiFeedback: {
      available: { type: Boolean, default: false },
      summary: { type: String, default: '' },
      strengths: { type: [String], default: [] },
      weaknesses: { type: [String], default: [] },
      bottlenecks: { type: [String], default: [] },
      missingConsiderations: { type: [String], default: [] },
      suggestions: { type: [String], default: [] },
      alternatives: { type: [String], default: [] },
    },

    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

schema.index({ assessmentId: 1, totalScore: 1 });
schema.index({ userId: 1, evaluatedAt: -1 });

export const SystemDesignEvaluation = mongoose.model('SystemDesignEvaluation', schema);
