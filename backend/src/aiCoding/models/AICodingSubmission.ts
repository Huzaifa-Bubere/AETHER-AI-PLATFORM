import mongoose, { Schema, Document } from 'mongoose';

export interface AcSubmissionDoc extends Document {
  attemptId: string;
  userId: string;
  assessmentId: string;
  stage: number;
  stageType: 'repair' | 'feature';
  projectSnapshotReference: string;
  files: Array<{ path: string; content: string }>;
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

const AcSubmissionSchema = new Schema<AcSubmissionDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    stage: { type: Number, required: true },
    stageType: { type: String, enum: ['repair', 'feature'], required: true },
    projectSnapshotReference: { type: String, default: '' },
    files: { type: [SubmissionFileSchema], default: [] },
    fileChanges: { type: Schema.Types.Mixed, default: {} },
    submittedAt: { type: Date, default: Date.now },
    evaluationStatus: { type: String, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
    evaluationResult: { type: Schema.Types.Mixed, default: null },
    idempotencyKey: { type: String, default: '' },
    timeSpentSeconds: { type: Number, default: 0 },
  },
  { timestamps: true },
);

AcSubmissionSchema.index({ attemptId: 1, stage: 1 }, { unique: true });

export const AICodingSubmission = mongoose.model<AcSubmissionDoc>('AICodingSubmission', AcSubmissionSchema);
export default AICodingSubmission;
