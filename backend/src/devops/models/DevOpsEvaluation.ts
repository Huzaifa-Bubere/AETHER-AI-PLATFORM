import mongoose, { Schema, Document } from 'mongoose';

export interface DoEvaluationDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  taskId: string;
  taskOrder: number;
  taskTitle: string;
  category: string;
  evaluationVersion: string;
  checkResults: any[];
  visibleResults: any[];
  hiddenTestSummary: any;
  criterionScores: any[];
  totalScore: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  feedback: any;
  aiFeedback: any;
  evaluatedAt: Date;
}

const DoEvaluationSchema = new Schema<DoEvaluationDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    taskId: { type: String, required: true },
    taskOrder: { type: Number, default: 1 },
    taskTitle: { type: String, default: '' },
    category: { type: String, default: '' },
    evaluationVersion: { type: String, default: 'devops-eval-v1' },
    checkResults: { type: Schema.Types.Mixed, default: [] },
    visibleResults: { type: Schema.Types.Mixed, default: [] },
    hiddenTestSummary: { type: Schema.Types.Mixed, default: {} },
    criterionScores: { type: Schema.Types.Mixed, default: [] },
    totalScore: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
    feedback: { type: Schema.Types.Mixed, default: {} },
    aiFeedback: { type: Schema.Types.Mixed, default: { available: false } },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

DoEvaluationSchema.index({ attemptId: 1, taskId: 1 }, { unique: true });

export const DevOpsEvaluation = mongoose.model<DoEvaluationDoc>('DevOpsEvaluation', DoEvaluationSchema);
export default DevOpsEvaluation;
