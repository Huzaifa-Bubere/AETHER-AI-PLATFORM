import mongoose, { Schema, Document } from 'mongoose';

export interface DoEnvTemplateDoc extends Document {
  name: string;
  description: string;
  environmentType: string;
  runtimeImageOrSimulator: string;
  operatingSystem: string;
  installedTools: string[];
  startupConfiguration: any;
  initialFiles: Array<{ path: string; content: string }>;
  environmentVariables: Record<string, string>;
  resourceLimits: any;
  networkPolicy: any;
  cleanupPolicy: any;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema({ path: { type: String, required: true }, content: { type: String, default: '' } }, { _id: false });

const DoEnvTemplateSchema = new Schema<DoEnvTemplateDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 4000 },
    environmentType: { type: String, default: 'linux-sandbox', index: true },
    runtimeImageOrSimulator: { type: String, default: 'virtual-shell' },
    operatingSystem: { type: String, default: 'Linux (virtual shell)' },
    installedTools: { type: [String], default: [] },
    startupConfiguration: { type: Schema.Types.Mixed, default: {} },
    initialFiles: { type: [FileSchema], default: [] },
    environmentVariables: { type: Schema.Types.Mixed, default: {} },
    resourceLimits: { type: Schema.Types.Mixed, default: {} },
    networkPolicy: { type: Schema.Types.Mixed, default: { mode: 'local-only', allowedHosts: [] } },
    cleanupPolicy: { type: Schema.Types.Mixed, default: { destroyOnSubmit: true, ttlMinutes: 120 } },
    version: { type: Number, default: 1 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

DoEnvTemplateSchema.index({ name: 1 }, { unique: true });

export const DevOpsEnvironmentTemplate = mongoose.model<DoEnvTemplateDoc>('DevOpsEnvironmentTemplate', DoEnvTemplateSchema);
export default DevOpsEnvironmentTemplate;
