import mongoose, { Schema, Document } from 'mongoose';

export interface SecAttemptDoc extends Document {
  userId: string;
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  workspaceId: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  currentTask: number;
  taskStatuses: Record<string, 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED'>;
  files: Array<{ path: string; content: string; updatedAt?: Date }>;
  findings: any[];
  startedAt: Date;
  lastSavedAt: Date | null;
  expiresAt: Date;
  submittedAt: Date | null;
  endTime: Date | null;
  timeSpentSeconds: number;
  taskScores: Record<string, { score: number | null; maxMarks: number | null; percentage: number | null; evaluationId: string | null }>;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  evaluationId: string | null;
  runCount: number;
  commandCount: number;
  aiUsage: { count: number; lastUsedAt: Date | null; requests: Array<{ type: string; at: Date }> };
  instructionsAcceptedAt: Date | null;
  snapshot: any;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema({ path: { type: String, required: true }, content: { type: String, default: '' }, updatedAt: { type: Date, default: null } }, { _id: false });

const SecAttemptSchema = new Schema<SecAttemptDoc>(
  {
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, default: 1 },
    workspaceId: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'], default: 'IN_PROGRESS' },
    currentTask: { type: Number, default: 1 },
    taskStatuses: { type: Schema.Types.Mixed, default: {} },
    files: { type: [FileSchema], default: [] },
    findings: { type: Schema.Types.Mixed, default: [] },
    startedAt: { type: Date, default: Date.now },
    lastSavedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    endTime: { type: Date, default: null },
    timeSpentSeconds: { type: Number, default: 0 },
    taskScores: { type: Schema.Types.Mixed, default: {} },
    score: { type: Number, default: null },
    maxMarks: { type: Number, default: 100 },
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

export const SecurityAttempt = mongoose.model<SecAttemptDoc>('SecurityAttempt', SecAttemptSchema);
export default SecurityAttempt;
