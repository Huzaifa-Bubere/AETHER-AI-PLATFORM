import mongoose, { Schema, Document } from 'mongoose';

export interface FdRequirement {
  requirementId: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  mandatory: boolean;
  weight: number;
  associatedTests: string[];
  validationCriteria: string;
}

export interface FdAssessmentDoc extends Document {
  title: string;
  description: string;
  problemStatement: string;
  existingFunctionality: string[];
  requiredFeature: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  acceptanceCriteria: string[];
  restrictions: string[];
  technologyStack: string[];
  difficulty: string;
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  templateId: string;
  templateVersion: number;
  requirements: FdRequirement[];
  evaluationConfig: any;
  testConfig: any;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  version: number;
  availableFrom: Date | null;
  availableUntil: Date | null;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const RequirementSchema = new Schema<FdRequirement>(
  {
    requirementId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    category: { type: String, default: 'functional' },
    priority: { type: String, default: 'medium' },
    mandatory: { type: Boolean, default: true },
    weight: { type: Number, default: 1 },
    associatedTests: { type: [String], default: [] },
    validationCriteria: { type: String, default: '' },
  },
  { _id: false },
);

const FdAssessmentSchema = new Schema<FdAssessmentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    problemStatement: { type: String, default: '' },
    existingFunctionality: { type: [String], default: [] },
    requiredFeature: { type: String, default: '' },
    functionalRequirements: { type: [String], default: [] },
    nonFunctionalRequirements: { type: [String], default: [] },
    acceptanceCriteria: { type: [String], default: [] },
    restrictions: { type: [String], default: [] },
    technologyStack: { type: [String], default: [] },
    difficulty: { type: String, default: 'Intermediate' },
    estimatedMinutes: { type: Number, default: 120 },
    durationMinutes: { type: Number, default: 180 },
    maxMarks: { type: Number, default: 100 },
    maxAttempts: { type: Number, default: 5 },
    templateId: { type: String, required: true },
    templateVersion: { type: Number, default: 1 },
    requirements: { type: [RequirementSchema], default: [] },
    evaluationConfig: { type: Schema.Types.Mixed, default: {} },
    testConfig: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    version: { type: Number, default: 1 },
    availableFrom: { type: Date, default: null },
    availableUntil: { type: Date, default: null },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const FeatureDeploymentAssessment = mongoose.model<FdAssessmentDoc>(
  'FeatureDeploymentAssessment',
  FdAssessmentSchema,
);
export default FeatureDeploymentAssessment;
