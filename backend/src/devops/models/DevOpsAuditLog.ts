import mongoose, { Schema, Document } from 'mongoose';

export interface DoAuditDoc extends Document {
  action: string;
  actorId: string;
  entityType: string;
  entityId: string;
  metadata: any;
  createdAt: Date;
}

const DoAuditSchema = new Schema<DoAuditDoc>(
  {
    action: { type: String, required: true, index: true },
    actorId: { type: String, default: '' },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export const DevOpsAuditLog = mongoose.model<DoAuditDoc>('DevOpsAuditLog', DoAuditSchema);
export default DevOpsAuditLog;
