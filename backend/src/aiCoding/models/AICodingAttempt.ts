import mongoose, { Schema, Document } from 'mongoose';

export interface AcAttemptFile {
  path: string;
  content: string;
  updatedAt?: Date;
}

export interface AcAttemptDoc extends Document {
  userId: string;
  assessmentId: string;
  assessmentVersion: number;
  templateId: string;
  templateVersion: number;
  attemptNumber: number;
  workspaceId: string;
  currentStage: number;
  stageStatuses: {
    1: 'LOCKED' | 'AWAITING_APPROVAL' | 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED';
    2: 'LOCKED' | 'AWAITING_APPROVAL' | 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED';
  };
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  technologyStack: string[];
  files: AcAttemptFile[];
  startedAt: Date;
  lastSavedAt: Date | null;
  expiresAt: Date;
  stageDeadlines: Record<string, Date | null>;
  submittedAt: Date | null;
  endTime: Date | null;
  timeSpentSeconds: number;
  stageScores: {
    1: { score: number | null; maxMarks: number | null; percentage: number | null; evaluationId: string | null };
    2: { score: number | null; maxMarks: number | null; percentage: number | null; evaluationId: string | null };
  };
  score: number | null;
  percentage: number | null;
  evaluationId: string | null;
  runCount: number;
  commandCount: number;
  aiUsage: {
    count: number;
    lastUsedAt: Date | null;
    requests: Array<{ type: string; at: Date }>;
  };
  instructionsAcceptedAt: Date | null;
  snapshot: any;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<AcAttemptFile>(
  {
    path: { type: String, required: true },
    content: { type: String, default: '' },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const StageScoreSchema = new Schema(
  {
    score: { type: Number, default: null },
    maxMarks: { type: Number, default: null },
    percentage: { type: Number, default: null },
    evaluationId: { type: String, default: null },
  },
  { _id: false },
);

const AcAttemptSchema = new Schema<AcAttemptDoc>(
  {
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    templateId: { type: String, required: true },
    templateVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, default: 1 },
    workspaceId: { type: String, required: true, unique: true, index: true },
    currentStage: { type: Number, default: 1 },
    stageStatuses: {
      1: { type: String, enum: ['LOCKED', 'AWAITING_APPROVAL', 'IN_PROGRESS', 'SUBMITTED', 'EVALUATED'], default: 'IN_PROGRESS' },
      2: { type: String, enum: ['LOCKED', 'AWAITING_APPROVAL', 'IN_PROGRESS', 'SUBMITTED', 'EVALUATED'], default: 'LOCKED' },
    },
    status: { type: String, enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'], default: 'IN_PROGRESS' },
    technologyStack: { type: [String], default: [] },
    files: { type: [FileSchema], default: [] },
    startedAt: { type: Date, default: Date.now },
    lastSavedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    stageDeadlines: { type: Schema.Types.Mixed, default: {} },
    submittedAt: { type: Date, default: null },
    endTime: { type: Date, default: null },
    timeSpentSeconds: { type: Number, default: 0 },
    stageScores: {
      1: { type: StageScoreSchema, default: () => ({ score: null, maxMarks: null, percentage: null, evaluationId: null }) },
      2: { type: StageScoreSchema, default: () => ({ score: null, maxMarks: null, percentage: null, evaluationId: null }) },
    },
    score: { type: Number, default: null },
    percentage: { type: Number, default: null },
    evaluationId: { type: String, default: null },
    runCount: { type: Number, default: 0 },
    commandCount: { type: Number, default: 0 },
    aiUsage: {
      count: { type: Number, default: 0 },
      lastUsedAt: { type: Date, default: null },
      requests: { type: [{ type: { type: String }, at: { type: Date } }], default: [] },
    },
    instructionsAcceptedAt: { type: Date, default: null },
    snapshot: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export const AICodingAttempt = mongoose.model<AcAttemptDoc>('AICodingAttempt', AcAttemptSchema);
export default AICodingAttempt;
