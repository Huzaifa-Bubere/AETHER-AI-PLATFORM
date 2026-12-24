import mongoose, { Schema, Document } from 'mongoose';

export interface DoTaskDoc extends Document {
  assessmentId: string;
  order: number;
  title: string;
  description: string;
  taskType: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  scenario: string;
  instructions: string;
  objectives: string[];
  requiredTools: string[];
  expectedFinalState: string;
  hints: string[];
  marks: number;
  durationMinutes: number;
  dependencies: string[];
  initialStateConfiguration: any;
  expectedStateConfiguration: any;
  evaluationConfiguration: any;
  initialFiles: Array<{ path: string; content: string }>;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema({ path: { type: String, required: true }, content: { type: String, default: '' } }, { _id: false });

const DoTaskSchema = new Schema<DoTaskDoc>(
  {
    assessmentId: { type: String, required: true, index: true },
    order: { type: Number, default: 1 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    taskType: { type: String, enum: ['command', 'configuration', 'troubleshooting', 'automation', 'deployment'], default: 'command' },
    category: { type: String, default: 'linux' },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    scenario: { type: String, default: '', maxlength: 10000 },
    instructions: { type: String, default: '', maxlength: 10000 },
    objectives: { type: [String], default: [] },
    requiredTools: { type: [String], default: [] },
    expectedFinalState: { type: String, default: '', maxlength: 4000 },
    hints: { type: [String], default: [] },
    marks: { type: Number, default: 100 },
    durationMinutes: { type: Number, default: 45 },
    dependencies: { type: [String], default: [] },
    initialStateConfiguration: { type: Schema.Types.Mixed, default: {} },
    expectedStateConfiguration: { type: Schema.Types.Mixed, default: {} },
    evaluationConfiguration: { type: Schema.Types.Mixed, default: {} },
    initialFiles: { type: [FileSchema], default: [] },
    version: { type: Number, default: 1 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

DoTaskSchema.index({ assessmentId: 1, order: 1 });

export const DevOpsTask = mongoose.model<DoTaskDoc>('DevOpsTask', DoTaskSchema);
export default DevOpsTask;
