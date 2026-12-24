import mongoose, { Schema, Document } from 'mongoose';

export interface DoSubmissionDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  submittedAt: Date;
  finalEnvironmentSnapshot: any;
  taskResults: any[];
  evaluationStatus: 'PENDING' | 'COMPLETED' | 'FAILED';
  score: number | null;
  maxMarks: number | null;
  percentage: number | null;
  idempotencyKey: string;
  timeSpentSeconds: number;
}

const DoSubmissionSchema = new Schema<DoSubmissionDoc>(
  {
    attemptId: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    submittedAt: { type: Date, default: Date.now },
    finalEnvironmentSnapshot: { type: Schema.Types.Mixed, default: {} },
    taskResults: { type: Schema.Types.Mixed, default: [] },
    evaluationStatus: { type: String, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
    score: { type: Number, default: null },
    maxMarks: { type: Number, default: null },
    percentage: { type: Number, default: null },
    idempotencyKey: { type: String, default: '' },
    timeSpentSeconds: { type: Number, default: 0 },
  },
  { timestamps: true },
);

DoSubmissionSchema.index({ attemptId: 1 }, { unique: true });

export const DevOpsSubmission = mongoose.model<DoSubmissionDoc>('DevOpsSubmission', DoSubmissionSchema);
export default DevOpsSubmission;
