import mongoose, { Schema, Document } from 'mongoose';

export interface AcEvaluationDoc extends Document {
  attemptId: string;
  submissionId: string;
  userId: string;
  assessmentId: string;
  stage: number;
  stageType: 'repair' | 'feature';
  evaluationVersion: string;
  buildResults: any;
  visibleTestResults: any;
  hiddenTestResults: any;
  regressionResults: any;
  defectResults: any[];
  acceptanceResults: any[];
  criterionScores: any[];
  categoryScores: any[];
  totalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  codeQuality: any;
  performance: any;
  distinctions: any;
  feedback: any;
  aiFeedback: any;
  evaluatedAt: Date;
}

const AcEvaluationSchema = new Schema<AcEvaluationDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    submissionId: { type: String, default: '' },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    stage: { type: Number, required: true },
    stageType: { type: String, enum: ['repair', 'feature'], default: 'repair' },
    evaluationVersion: { type: String, default: 'ac-eval-v1' },
    buildResults: { type: Schema.Types.Mixed, default: {} },
    visibleTestResults: { type: Schema.Types.Mixed, default: {} },
    hiddenTestResults: { type: Schema.Types.Mixed, default: {} },
    regressionResults: { type: Schema.Types.Mixed, default: {} },
    defectResults: { type: Schema.Types.Mixed, default: [] },
    acceptanceResults: { type: Schema.Types.Mixed, default: [] },
    criterionScores: { type: Schema.Types.Mixed, default: [] },
    categoryScores: { type: Schema.Types.Mixed, default: [] },
    totalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    codeQuality: { type: Schema.Types.Mixed, default: {} },
    performance: { type: Schema.Types.Mixed, default: {} },
    distinctions: { type: Schema.Types.Mixed, default: {} },
    feedback: { type: Schema.Types.Mixed, default: {} },
    aiFeedback: { type: Schema.Types.Mixed, default: { available: false } },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

AcEvaluationSchema.index({ attemptId: 1, stage: 1 }, { unique: true });

export const AICodingEvaluation = mongoose.model<AcEvaluationDoc>('AICodingEvaluation', AcEvaluationSchema);
export default AICodingEvaluation;
