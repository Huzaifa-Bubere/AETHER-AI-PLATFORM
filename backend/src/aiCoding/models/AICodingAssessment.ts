import mongoose, { Schema, Document } from 'mongoose';

export interface AcAiPolicy {
  mode: 'none' | 'concepts' | 'error_explanation' | 'code_review' | 'full';
  maxRequests: number;
  recordUsage: boolean;
}

export interface AcCriterion {
  key: string;
  label: string;
  maxMarks: number;
  weight?: number;
}

export interface AcAssessmentDoc extends Document {
  title: string;
  description: string;
  problemDescription: string;
  existingFunctionality: string[];
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  technologyStack: string[];
  projectTemplateId: string;
  templateVersion: number;
  projectTemplateName: string;
  totalDuration: number;
  totalMarks: number;
  stage1Enabled: boolean;
  stage2Enabled: boolean;
  stage1Marks: number;
  stage2Marks: number;
  aiAssistancePolicy: AcAiPolicy;
  availability: {
    availableFrom: Date | null;
    availableUntil: Date | null;
  };
  attemptLimit: number;
  allowReset: boolean;
  evaluationConfiguration: {
    criteria: AcCriterion[];
    weights: Record<string, number>;
    maxMarks: number;
    passingPercentage: number;
    aiFeedbackEnabled: boolean;
  };
  testConfiguration: any;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const CriterionSchema = new Schema<AcCriterion>(
  {
    key: { type: String, required: true },
    label: { type: String, default: '' },
    maxMarks: { type: Number, default: 0 },
    weight: { type: Number, default: 0 },
  },
  { _id: false },
);

const AcAssessmentSchema = new Schema<AcAssessmentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    problemDescription: { type: String, default: '' },
    existingFunctionality: { type: [String], default: [] },
    category: { type: String, default: 'Web Development' },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    technologyStack: { type: [String], default: [] },
    projectTemplateId: { type: String, required: true },
    templateVersion: { type: Number, default: 1 },
    projectTemplateName: { type: String, default: '' },
    totalDuration: { type: Number, default: 120 },
    totalMarks: { type: Number, default: 100 },
    stage1Enabled: { type: Boolean, default: true },
    stage2Enabled: { type: Boolean, default: true },
    stage1Marks: { type: Number, default: 50 },
    stage2Marks: { type: Number, default: 50 },
    aiAssistancePolicy: {
      mode: { type: String, enum: ['none', 'concepts', 'error_explanation', 'code_review', 'full'], default: 'concepts' },
      maxRequests: { type: Number, default: 20 },
      recordUsage: { type: Boolean, default: true },
    },
    availability: {
      availableFrom: { type: Date, default: null },
      availableUntil: { type: Date, default: null },
    },
    attemptLimit: { type: Number, default: 5 },
    allowReset: { type: Boolean, default: false },
    evaluationConfiguration: {
      criteria: { type: [CriterionSchema], default: [] },
      weights: { type: Schema.Types.Mixed, default: {} },
      maxMarks: { type: Number, default: 100 },
      passingPercentage: { type: Number, default: 40 },
      aiFeedbackEnabled: { type: Boolean, default: true },
    },
    testConfiguration: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    version: { type: Number, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const AICodingAssessment = mongoose.model<AcAssessmentDoc>('AICodingAssessment', AcAssessmentSchema);
export default AICodingAssessment;
