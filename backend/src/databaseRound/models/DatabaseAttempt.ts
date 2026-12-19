import mongoose, { Schema, Document } from 'mongoose';

export interface DatabaseAttemptDoc extends Document {
  userId: string;
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  query: string;
  queryTabs: Array<{ id: string; name: string; sql: string }>;
  activeTabId: string;
  queryHistory: Array<{ id: string; sql: string; status: string; executedAt: Date; durationMs: number }>;
  executionHistory: any[];
  visualSchema: any;
  generatedDDL: string;
  ddlEdited: boolean;
  explanation: string;
  startedAt: Date;
  lastSavedAt: Date | null;
  submittedAt: Date | null;
  expiresAt: Date;
  timeSpentSeconds: number;
  runCount: number;
  score: number | null;
  percentage: number | null;
  evaluationId: string | null;
  hintReveals: any[];
  snapshot: any;
  createdAt: Date;
  updatedAt: Date;
}

const DatabaseAttemptSchema = new Schema<DatabaseAttemptDoc>(
  {
    userId: { type: String, required: true, index: true },
    assessmentId: { type: String, required: true, index: true },
    assessmentVersion: { type: Number, default: 1 },
    attemptNumber: { type: Number, default: 1 },
    status: { type: String, enum: ['IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED'], default: 'IN_PROGRESS' },
    query: { type: String, default: '' },
    queryTabs: { type: Schema.Types.Mixed, default: [] },
    activeTabId: { type: String, default: 'tab-1' },
    queryHistory: { type: Schema.Types.Mixed, default: [] },
    executionHistory: { type: Schema.Types.Mixed, default: [] },
    visualSchema: { type: Schema.Types.Mixed, default: {} },
    generatedDDL: { type: String, default: '' },
    ddlEdited: { type: Boolean, default: false },
    explanation: { type: String, default: '', maxlength: 10000 },
    startedAt: { type: Date, default: Date.now },
    lastSavedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    timeSpentSeconds: { type: Number, default: 0 },
    runCount: { type: Number, default: 0 },
    score: { type: Number, default: null },
    percentage: { type: Number, default: null },
    evaluationId: { type: String, default: null },
    hintReveals: { type: Schema.Types.Mixed, default: [] },
    snapshot: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

DatabaseAttemptSchema.index({ userId: 1, assessmentId: 1, createdAt: -1 });

export const DatabaseAttempt = mongoose.model<DatabaseAttemptDoc>('DatabaseAttempt', DatabaseAttemptSchema);
export default DatabaseAttempt;
