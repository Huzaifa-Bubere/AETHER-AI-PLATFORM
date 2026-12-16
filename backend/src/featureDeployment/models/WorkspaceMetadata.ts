import mongoose, { Schema, Document } from 'mongoose';

export interface FdWorkspaceMetadataDoc extends Document {
  workspaceId: string;
  attemptId: string;
  userId: string;
  provider: string;
  status: 'ACTIVE' | 'STOPPED' | 'EXPIRED' | 'CLEANED';
  rootPath: string;
  limits: any;
  createdAt: Date;
  expiresAt: Date;
  cleanupStatus: string;
  lastActivityAt: Date;
}

const FdWorkspaceMetadataSchema = new Schema<FdWorkspaceMetadataDoc>(
  {
    workspaceId: { type: String, required: true, unique: true, index: true },
    attemptId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    provider: { type: String, default: 'local-isolated' },
    status: { type: String, enum: ['ACTIVE', 'STOPPED', 'EXPIRED', 'CLEANED'], default: 'ACTIVE' },
    rootPath: { type: String, required: true },
    limits: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    cleanupStatus: { type: String, default: 'pending' },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const WorkspaceMetadata = mongoose.model<FdWorkspaceMetadataDoc>(
  'WorkspaceMetadata',
  FdWorkspaceMetadataSchema,
);
export default WorkspaceMetadata;
