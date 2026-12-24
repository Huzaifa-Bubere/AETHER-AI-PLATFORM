import mongoose, { Schema, Document } from 'mongoose';

export interface DoTestCaseDoc extends Document {
  assessmentId: string;
  taskId: string;
  testName: string;
  testCategory: 'functional' | 'state' | 'regression' | 'security';
  visibility: 'visible' | 'hidden';
  evaluatorConfiguration: any;
  expectedResult: string;
  marks: number;
  version: number;
  order: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const DoTestCaseSchema = new Schema<DoTestCaseDoc>(
  {
    assessmentId: { type: String, required: true, index: true },
    taskId: { type: String, required: true, index: true },
    testName: { type: String, required: true, trim: true, maxlength: 120 },
    testCategory: { type: String, enum: ['functional', 'state', 'regression', 'security'], default: 'state' },
    visibility: { type: String, enum: ['visible', 'hidden'], default: 'hidden' },
    evaluatorConfiguration: { type: Schema.Types.Mixed, default: {} },
    expectedResult: { type: String, default: '' },
    marks: { type: Number, default: 0 },
    version: { type: Number, default: 1 },
    order: { type: Number, default: 0 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

DoTestCaseSchema.index({ taskId: 1, visibility: 1 });

export const DevOpsTestCase = mongoose.model<DoTestCaseDoc>('DevOpsTestCase', DoTestCaseSchema);
export default DevOpsTestCase;
