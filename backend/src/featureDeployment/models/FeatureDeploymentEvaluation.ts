import mongoose, { Schema, Document } from 'mongoose';

export interface FdEvaluationDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  evaluationVersion: string;
  buildResult: any;
  testResult: any;
  regressionResult: any;
  hiddenResult: any;
  acceptanceResults: any[];
  criterionScores: any[];
  finalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  codeQuality: any;
  performance: any;
  aiFeedback: any;
  evaluatedAt: Date;
}

const FdEvaluationSchema = new Schema<FdEvaluationDoc>(
  {
    attemptId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    evaluationVersion: { type: String, default: 'fd-eval-v1' },
    buildResult: { type: Schema.Types.Mixed, default: {} },
    testResult: { type: Schema.Types.Mixed, default: {} },
    regressionResult: { type: Schema.Types.Mixed, default: {} },
    hiddenResult: { type: Schema.Types.Mixed, default: {} },
    acceptanceResults: { type: [Schema.Types.Mixed], default: [] },
    criterionScores: { type: [Schema.Types.Mixed], default: [] },
    finalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    codeQuality: { type: Schema.Types.Mixed, default: {} },
    performance: { type: Schema.Types.Mixed, default: {} },
    aiFeedback: { type: Schema.Types.Mixed, default: { available: false } },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const FeatureDeploymentEvaluation = mongoose.model<FdEvaluationDoc>(
  'FeatureDeploymentEvaluation',
  FdEvaluationSchema,
);
export default FeatureDeploymentEvaluation;
