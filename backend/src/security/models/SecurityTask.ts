import mongoose, { Schema, Document } from 'mongoose';

export interface SecTaskDoc extends Document {
  assessmentId: string;
  order: number;
  title: string;
  description: string;
  vulnerabilityCategory: string;
  vulnerabilityType: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  programmingLanguage: string;
  instructions: string;
  expectedBehavior: string;
  hints: string[];
  marks: number;
  timeAllocationMinutes: number;
  findingsRequired: boolean;
  projectTemplateReference: string;
  initialFiles: Array<{ path: string; content: string }>;
  testConfiguration: any;
  vulnerability: {
    type: string;
    rootCause: string;
    affectedFiles: string[];
    expectedRemediation: string;
    riskLevel: string;
    educationalExplanation: string;
    keywords: { rootCause: string[]; impact: string[]; remediation: string[] };
  };
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema({ path: { type: String, required: true }, content: { type: String, default: '' } }, { _id: false });

const SecTaskSchema = new Schema<SecTaskDoc>(
  {
    assessmentId: { type: String, required: true, index: true },
    order: { type: Number, default: 1 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    vulnerabilityCategory: { type: String, default: 'sql-injection' },
    vulnerabilityType: { type: String, default: '' },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    programmingLanguage: { type: String, default: 'JavaScript' },
    instructions: { type: String, default: '', maxlength: 10000 },
    expectedBehavior: { type: String, default: '', maxlength: 4000 },
    hints: { type: [String], default: [] },
    marks: { type: Number, default: 100 },
    timeAllocationMinutes: { type: Number, default: 45 },
    findingsRequired: { type: Boolean, default: false },
    projectTemplateReference: { type: String, default: '' },
    initialFiles: { type: [FileSchema], default: [] },
    testConfiguration: { type: Schema.Types.Mixed, default: {} },
    vulnerability: {
      type: { type: String, default: '' },
      rootCause: { type: String, default: '' },
      affectedFiles: { type: [String], default: [] },
      expectedRemediation: { type: String, default: '' },
      riskLevel: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'High' },
      educationalExplanation: { type: String, default: '' },
      keywords: {
        rootCause: { type: [String], default: [] },
        impact: { type: [String], default: [] },
        remediation: { type: [String], default: [] },
      },
    },
    version: { type: Number, default: 1 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

SecTaskSchema.index({ assessmentId: 1, order: 1 });

export const SecurityTask = mongoose.model<SecTaskDoc>('SecurityTask', SecTaskSchema);
export default SecurityTask;
