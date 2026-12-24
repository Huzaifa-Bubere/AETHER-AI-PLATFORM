import mongoose, { Schema, Document } from 'mongoose';

export interface SecCriterion {
  key: string;
  label: string;
  weight: number;
  maxMarks: number;
}

export interface SecAiPolicy {
  mode: 'none' | 'concepts' | 'vulnerability_explanation' | 'code_review' | 'full';
  maxRequests: number;
  recordUsage: boolean;
}

export interface SecAssessmentDoc extends Document {
  title: string;
  description: string;
  scenario: string;
  securityObjective: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  assessmentType: string;
  supportedLanguages: string[];
  durationMinutes: number;
  totalMarks: number;
  aiAssistancePolicy: SecAiPolicy;
  availability: { availableFrom: Date | null; availableUntil: Date | null };
  attemptLimit: number;
  findingsRequired: boolean;
  evaluationConfiguration: {
    criteria: SecCriterion[];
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

const CriterionSchema = new Schema<SecCriterion>(
  {
    key: { type: String, required: true },
    label: { type: String, default: '' },
    weight: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 0 },
  },
  { _id: false },
);

const SecAssessmentSchema = new Schema<SecAssessmentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    scenario: { type: String, default: '', maxlength: 10000 },
    securityObjective: { type: String, default: '', maxlength: 4000 },
    category: { type: String, required: true, index: true },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    assessmentType: { type: String, default: 'vulnerable_code_repair' },
    supportedLanguages: { type: [String], default: ['JavaScript'] },
    durationMinutes: { type: Number, default: 45 },
    totalMarks: { type: Number, default: 100 },
    aiAssistancePolicy: {
      mode: { type: String, enum: ['none', 'concepts', 'vulnerability_explanation', 'code_review', 'full'], default: 'concepts' },
      maxRequests: { type: Number, default: 20 },
      recordUsage: { type: Boolean, default: true },
    },
    availability: {
      availableFrom: { type: Date, default: null },
      availableUntil: { type: Date, default: null },
    },
    attemptLimit: { type: Number, default: 5 },
    findingsRequired: { type: Boolean, default: false },
    evaluationConfiguration: {
      criteria: { type: [CriterionSchema], default: [] },
      passingPercentage: { type: Number, default: 40 },
      aiFeedbackEnabled: { type: Boolean, default: true },
    },
    testConfiguration: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT', index: true },
    version: { type: Number, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const SecurityAssessment = mongoose.model<SecAssessmentDoc>('SecurityAssessment', SecAssessmentSchema);
export default SecurityAssessment;
