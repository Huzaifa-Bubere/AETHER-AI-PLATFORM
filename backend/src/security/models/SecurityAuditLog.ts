import mongoose, { Schema, Document } from 'mongoose';

export interface SecAuditDoc extends Document {
  action: string;
  actorId: string;
  entityType: string;
  entityId: string;
  metadata: any;
  createdAt: Date;
}

const SecAuditSchema = new Schema<SecAuditDoc>(
  {
    action: { type: String, required: true, index: true },
    actorId: { type: String, default: '' },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export const SecurityAuditLog = mongoose.model<SecAuditDoc>('SecurityAuditLog', SecAuditSchema);
export default SecurityAuditLog;
