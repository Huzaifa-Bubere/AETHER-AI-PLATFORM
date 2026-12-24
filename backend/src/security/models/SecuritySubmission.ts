import mongoose, { Schema, Document } from 'mongoose';

export interface SecSubmissionDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  taskId: string;
  taskOrder: number;
  projectSnapshotReference: string;
  files: Array<{ path: string; content: string }>;
  findings: any[];
  fileChanges: { modified: string[]; created: string[]; deleted: string[] };
  submittedAt: Date;
  evaluationStatus: 'PENDING' | 'COMPLETED' | 'FAILED';
  evaluationResult: any;
  idempotencyKey: string;
  timeSpentSeconds: number;
}

const SubmissionFileSchema = new Schema(
  { path: { type: String, required: true }, content: { type: String, default: '' } },
  { _id: false },
);

const SecSubmissionSchema = new Schema<SecSubmissionDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    taskId: { type: String, required: true },
    taskOrder: { type: Number, default: 1 },
    projectSnapshotReference: { type: String, default: '' },
    files: { type: [SubmissionFileSchema], default: [] },
    findings: { type: Schema.Types.Mixed, default: [] },
    fileChanges: { type: Schema.Types.Mixed, default: {} },
    submittedAt: { type: Date, default: Date.now },
    evaluationStatus: { type: String, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
    evaluationResult: { type: Schema.Types.Mixed, default: null },
    idempotencyKey: { type: String, default: '' },
    timeSpentSeconds: { type: Number, default: 0 },
  },
  { timestamps: true },
);

SecSubmissionSchema.index({ attemptId: 1, taskOrder: 1 }, { unique: true });

export const SecuritySubmission = mongoose.model<SecSubmissionDoc>('SecuritySubmission', SecSubmissionSchema);
export default SecuritySubmission;
