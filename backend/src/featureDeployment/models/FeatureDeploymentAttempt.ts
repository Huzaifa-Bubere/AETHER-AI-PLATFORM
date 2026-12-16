import mongoose, { Schema, Document } from 'mongoose';

export interface FdAttemptFile {
  path: string;
  content: string;
  updatedAt?: Date;
}

export interface FdAttemptDoc extends Document {
  userId: string;
  assessmentId: string;
  assessmentVersion: number;
  templateId: string;
  templateVersion: number;
  attemptNumber: number;
  workspaceId: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  language: string;
  technologyStack: string[];
  files: FdAttemptFile[];
  startedAt: Date;
  lastSavedAt: Date | null;
  submittedAt: Date | null;
  expiresAt: Date;
  timeSpentSeconds: number;
  score: number | null;
  percentage: number | null;
  evaluationId: string | null;
  changeSummary: any;
  runCount: number;
  commandCount: number;
  snapshot: any;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<FdAttemptFile>(
  {
    path: { type: String, required: true },
    content: { type: String, default: '' },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const FdAttemptSchema = new Schema<FdAttemptDoc>(
  {
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    templateId: { type: String, required: true },
    templateVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, default: 1 },
    workspaceId: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'], default: 'IN_PROGRESS' },
    language: { type: String, default: 'javascript' },
    technologyStack: { type: [String], default: [] },
    files: { type: [FileSchema], default: [] },
    startedAt: { type: Date, default: Date.now },
    lastSavedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    timeSpentSeconds: { type: Number, default: 0 },
    score: { type: Number, default: null },
    percentage: { type: Number, default: null },
    evaluationId: { type: String, default: null },
    changeSummary: { type: Schema.Types.Mixed, default: null },
    runCount: { type: Number, default: 0 },
    commandCount: { type: Number, default: 0 },
    snapshot: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export const FeatureDeploymentAttempt = mongoose.model<FdAttemptDoc>(
  'FeatureDeploymentAttempt',
  FdAttemptSchema,
);
export default FeatureDeploymentAttempt;
