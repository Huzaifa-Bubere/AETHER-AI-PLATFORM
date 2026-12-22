import mongoose, { Schema, Document } from 'mongoose';

export interface AcTemplateFile {
  path: string;
  content: string;
  isEntry?: boolean;
}

export interface AcProjectTemplateDoc extends Document {
  name: string;
  description: string;
  technologyStack: string[];
  files: AcTemplateFile[];
  archiveRef: string;
  runtime: string;
  buildCommand: string;
  testCommand: string;
  previewCommand: string;
  startCommand: string;
  startupCommands: string[];
  buildCommands: string[];
  testCommands: string[];
  allowedCommands: string[];
  dependencyConfiguration: any;
  environmentConfiguration: any;
  databaseRequirements: any;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  baselineTestResults: any;
  sourceOrigin: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<AcTemplateFile>(
  {
    path: { type: String, required: true, trim: true },
    content: { type: String, default: '' },
    isEntry: { type: Boolean, default: false },
  },
  { _id: false },
);

const AcProjectTemplateSchema = new Schema<AcProjectTemplateDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    technologyStack: { type: [String], default: [] },
    files: { type: [FileSchema], default: [] },
    // Reference only. Project files are stored in the bounded text collection above;
    // large binary archives are never embedded in MongoDB.
    archiveRef: { type: String, default: '' },
    runtime: { type: String, default: 'node' },
    buildCommand: { type: String, default: 'npm run build' },
    testCommand: { type: String, default: 'npm test' },
    previewCommand: { type: String, default: 'npm run dev' },
    startCommand: { type: String, default: 'npm run dev' },
    startupCommands: { type: [String], default: [] },
    buildCommands: { type: [String], default: [] },
    testCommands: { type: [String], default: [] },
    allowedCommands: { type: [String], default: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'] },
    dependencyConfiguration: { type: Schema.Types.Mixed, default: {} },
    environmentConfiguration: { type: Schema.Types.Mixed, default: {} },
    databaseRequirements: { type: Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 1 },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    baselineTestResults: { type: Schema.Types.Mixed, default: null },
    sourceOrigin: { type: String, default: 'manual' },
    createdBy: { type: String, required: true },
  },
  { timestamps: true },
);

export const AICodingProjectTemplate = mongoose.model<AcProjectTemplateDoc>(
  'AICodingProjectTemplate',
  AcProjectTemplateSchema,
);
export default AICodingProjectTemplate;
