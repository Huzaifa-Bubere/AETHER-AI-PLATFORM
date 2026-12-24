import mongoose, { Schema, Document } from 'mongoose';

export interface SecEvaluationDoc extends Document {
  attemptId: string;
  submissionId: string;
  userId: string;
  assessmentId: string;
  taskId: string;
  taskOrder: number;
  evaluationVersion: string;
  findingsResult: any;
  securityCheckResults: any[];
  functionalResults: any;
  regressionResults: any;
  criterionScores: any[];
  totalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  codeQuality: any;
  feedback: any;
  aiFeedback: any;
  evaluatedAt: Date;
}

const SecEvaluationSchema = new Schema<SecEvaluationDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    submissionId: { type: String, default: '' },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    taskId: { type: String, required: true },
    taskOrder: { type: Number, default: 1 },
    evaluationVersion: { type: String, default: 'sec-eval-v1' },
    findingsResult: { type: Schema.Types.Mixed, default: {} },
    securityCheckResults: { type: Schema.Types.Mixed, default: [] },
    functionalResults: { type: Schema.Types.Mixed, default: {} },
    regressionResults: { type: Schema.Types.Mixed, default: {} },
    criterionScores: { type: Schema.Types.Mixed, default: [] },
    totalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    codeQuality: { type: Schema.Types.Mixed, default: {} },
    feedback: { type: Schema.Types.Mixed, default: {} },
    aiFeedback: { type: Schema.Types.Mixed, default: { available: false } },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

SecEvaluationSchema.index({ attemptId: 1, taskOrder: 1 }, { unique: true });

export const SecurityEvaluation = mongoose.model<SecEvaluationDoc>('SecurityEvaluation', SecEvaluationSchema);
export default SecurityEvaluation;
