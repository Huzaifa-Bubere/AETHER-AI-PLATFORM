import mongoose, { Schema, Document } from 'mongoose';

export interface DatabaseEvaluationDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  assessmentVersion: number;
  category: string;
  assessmentType: string;
  evaluationVersion: string;
  testResults: any[];
  publicTestResults: any[];
  hiddenSummary: any;
  criterionScores: any[];
  passedCriteria: any[];
  failedCriteria: any[];
  suggestions: string[];
  queryStats: any;
  optimizationResult: any;
  designResult: any;
  normalizationResult: any;
  aiFeedback: any;
  finalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  evaluatedAt: Date;
}

const DatabaseEvaluationSchema = new Schema<DatabaseEvaluationDoc>(
  {
    attemptId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    category: { type: String, default: '' },
    assessmentType: { type: String, default: 'QUERY' },
    evaluationVersion: { type: String, default: 'db-eval-v1' },
    testResults: { type: Schema.Types.Mixed, default: [] },
    publicTestResults: { type: Schema.Types.Mixed, default: [] },
    hiddenSummary: { type: Schema.Types.Mixed, default: {} },
    criterionScores: { type: Schema.Types.Mixed, default: [] },
    passedCriteria: { type: Schema.Types.Mixed, default: [] },
    failedCriteria: { type: Schema.Types.Mixed, default: [] },
    suggestions: { type: [String], default: [] },
    queryStats: { type: Schema.Types.Mixed, default: {} },
    optimizationResult: { type: Schema.Types.Mixed, default: null },
    designResult: { type: Schema.Types.Mixed, default: null },
    normalizationResult: { type: Schema.Types.Mixed, default: null },
    aiFeedback: { type: Schema.Types.Mixed, default: null },
    finalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const DatabaseEvaluation = mongoose.model<DatabaseEvaluationDoc>('DatabaseEvaluation', DatabaseEvaluationSchema);
export default DatabaseEvaluation;
