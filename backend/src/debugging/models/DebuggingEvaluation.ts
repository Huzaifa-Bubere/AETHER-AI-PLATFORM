import mongoose, { Schema } from 'mongoose';

const testResultSchema = new Schema(
  {
    index: { type: Number, default: 0 },
    label: { type: String, default: '' },
    group: { type: String, default: 'normal' },
    visibility: { type: String, enum: ['public', 'hidden'], default: 'public' },
    passed: { type: Boolean, default: false },
    status: { type: String, default: 'failed' },
    input: { type: String, default: '' },
    expectedOutput: { type: String, default: '' },
    actualOutput: { type: String, default: '' },
    error: { type: String, default: '' },
    runtimeMs: { type: Number, default: 0 },
    memoryKb: { type: Number, default: null },
    weight: { type: Number, default: 1 },
  },
  { _id: false },
);

const schema = new Schema(
  {
    attemptId: { type: Schema.Types.ObjectId, ref: 'DebuggingAttempt', required: true, index: true, unique: true },
    problemId: { type: Schema.Types.ObjectId, ref: 'DebuggingProblem', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    engineVersion: { type: String, default: 'dbg-eval-v1' },
    language: { type: String, default: '' },
    submittedCode: { type: String, default: '' },
    compilationStatus: { type: String, default: 'NOT_APPLICABLE' },
    runtimeStatus: { type: String, default: 'OK' },
    testResults: { type: [testResultSchema], default: [] },
    testSummary: {
      total: { type: Number, default: 0 },
      passed: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      publicTotal: { type: Number, default: 0 },
      publicPassed: { type: Number, default: 0 },
      hiddenTotal: { type: Number, default: 0 },
      hiddenPassed: { type: Number, default: 0 },
    },
    criterionScores: {
      type: [
        {
          key: { type: String, default: '' },
          label: { type: String, default: '' },
          earned: { type: Number, default: 0 },
          maxMarks: { type: Number, default: 0 },
          detail: { type: String, default: '' },
        },
      ],
      default: [],
    },
    performance: {
      avgRuntimeMs: { type: Number, default: 0 },
      maxRuntimeMs: { type: Number, default: 0 },
      maxMemoryKb: { type: Number, default: null },
      timeLimitMs: { type: Number, default: 5000 },
    },
    codeQuality: { type: Schema.Types.Mixed, default: {} },
    hintPenalty: { type: Number, default: 0 },
    aiFeedback: { type: Schema.Types.Mixed, default: {} },
    finalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

schema.index({ problemId: 1, evaluatedAt: -1 });
schema.index({ userId: 1, evaluatedAt: -1 });

export { schema as debuggingEvaluationSchema };
export const DebuggingEvaluation = mongoose.model('DebuggingEvaluation', schema);
export default DebuggingEvaluation;
