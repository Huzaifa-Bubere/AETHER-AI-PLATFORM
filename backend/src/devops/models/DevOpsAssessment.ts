import mongoose, { Schema, Document } from 'mongoose';

export interface DoAssessmentDoc extends Document {
  title: string;
  description: string;
  scenario: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  technologies: string[];
  requiredSkills: string[];
  durationMinutes: number;
  totalMarks: number;
  environmentTemplateId: string;
  taskConfiguration: any;
  aiAssistancePolicy: { mode: string; maxRequests: number; recordUsage: boolean };
  availability: { availableFrom: Date | null; availableUntil: Date | null };
  attemptLimit: number;
  allowReset: boolean;
  evaluationConfiguration: { criteria: any[]; passingPercentage: number; aiFeedbackEnabled: boolean };
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const CriterionSchema = new Schema(
  { key: { type: String, required: true }, label: { type: String, default: '' }, weight: { type: Number, default: 0 }, maxMarks: { type: Number, default: 0 } },
  { _id: false },
);

const DoAssessmentSchema = new Schema<DoAssessmentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    scenario: { type: String, default: '', maxlength: 10000 },
    category: { type: String, required: true, index: true },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    technologies: { type: [String], default: [] },
    requiredSkills: { type: [String], default: [] },
    durationMinutes: { type: Number, default: 45 },
    totalMarks: { type: Number, default: 100 },
    environmentTemplateId: { type: String, default: '' },
    taskConfiguration: { type: Schema.Types.Mixed, default: {} },
    aiAssistancePolicy: {
      mode: { type: String, enum: ['none', 'concepts', 'error_explanation', 'troubleshooting_guidance', 'full'], default: 'concepts' },
      maxRequests: { type: Number, default: 20 },
      recordUsage: { type: Boolean, default: true },
    },
    availability: {
      availableFrom: { type: Date, default: null },
      availableUntil: { type: Date, default: null },
    },
    attemptLimit: { type: Number, default: 5 },
    allowReset: { type: Boolean, default: true },
    evaluationConfiguration: {
      criteria: { type: [CriterionSchema], default: [] },
      passingPercentage: { type: Number, default: 40 },
      aiFeedbackEnabled: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT', index: true },
    version: { type: Number, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const DevOpsAssessment = mongoose.model<DoAssessmentDoc>('DevOpsAssessment', DoAssessmentSchema);
export default DevOpsAssessment;
