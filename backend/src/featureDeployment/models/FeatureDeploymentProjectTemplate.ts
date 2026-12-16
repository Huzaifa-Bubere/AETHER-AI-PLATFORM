import mongoose, { Schema, Document } from 'mongoose';

export interface FdTemplateFile {
  path: string;
  content: string;
  isEntry?: boolean;
}

export interface FdProjectTemplateDoc extends Document {
  name: string;
  description: string;
  technologyStack: string[];
  files: FdTemplateFile[];
  runtime: string;
  buildCommand: string;
  testCommand: string;
  previewCommand: string;
  startCommand: string;
  allowedCommands: string[];
  dependencyConfig: any;
  baselineTestResults: any;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<FdTemplateFile>(
  {
    path: { type: String, required: true, trim: true },
    content: { type: String, default: '' },
    isEntry: { type: Boolean, default: false },
  },
  { _id: false },
);

const FdProjectTemplateSchema = new Schema<FdProjectTemplateDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    technologyStack: { type: [String], default: [] },
    files: { type: [FileSchema], default: [] },
    runtime: { type: String, default: 'node' },
    buildCommand: { type: String, default: 'npm run build' },
    testCommand: { type: String, default: 'npm test' },
    previewCommand: { type: String, default: 'npm run dev' },
    startCommand: { type: String, default: 'npm run dev' },
    allowedCommands: { type: [String], default: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'] },
    dependencyConfig: { type: Schema.Types.Mixed, default: {} },
    baselineTestResults: { type: Schema.Types.Mixed, default: null },
    version: { type: Number, default: 1 },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    createdBy: { type: String, required: true },
  },
  { timestamps: true },
);

export const FeatureDeploymentProjectTemplate = mongoose.model<FdProjectTemplateDoc>(
  'FeatureDeploymentProjectTemplate',
  FdProjectTemplateSchema,
);
export default FeatureDeploymentProjectTemplate;
