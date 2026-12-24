import mongoose, { Schema, Document } from 'mongoose';

export interface SecTestCaseDoc extends Document {
  assessmentId: string;
  taskId: string;
  testName: string;
  testCategory: 'functional' | 'security' | 'regression';
  visibility: 'visible' | 'hidden';
  testConfiguration: { path: string; content: string };
  expectedResult: string;
  marks: number;
  version: number;
  order: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const SecTestCaseSchema = new Schema<SecTestCaseDoc>(
  {
    assessmentId: { type: String, required: true, index: true },
    taskId: { type: String, required: true, index: true },
    testName: { type: String, required: true, trim: true, maxlength: 120 },
    testCategory: { type: String, enum: ['functional', 'security', 'regression'], default: 'security' },
    visibility: { type: String, enum: ['visible', 'hidden'], default: 'hidden' },
    testConfiguration: {
      path: { type: String, default: '' },
      content: { type: String, default: '' },
    },
    expectedResult: { type: String, default: '' },
    marks: { type: Number, default: 0 },
    version: { type: Number, default: 1 },
    order: { type: Number, default: 0 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

SecTestCaseSchema.index({ taskId: 1, visibility: 1 });

export const SecurityTestCase = mongoose.model<SecTestCaseDoc>('SecurityTestCase', SecTestCaseSchema);
export default SecurityTestCase;
