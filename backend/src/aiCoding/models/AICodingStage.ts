import mongoose, { Schema, Document } from 'mongoose';

export interface AcTestFile {
  path: string;
  content: string;
}

export interface AcDefect {
  defectId: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  affectedFiles: string[];
  expectedBehavior: string;
  hiddenTests: AcTestFile[];
  hiddenTestIds: string[];
  marks: number;
  hints: string[];
  timeAllocationMinutes: number;
  requiredRegressionChecks: string[];
}

export interface AcStageRequirement {
  requirementId: string;
  title: string;
  description: string;
  category: string;
  mandatory: boolean;
  weight: number;
  validationCriteria: string;
  testIds: string[];
}

export interface AcStageDoc extends Document {
  assessmentId: string;
  stageType: 'repair' | 'feature';
  order: number;
  enabled: boolean;
  title: string;
  instructions: string;
  durationMinutes: number;
  marks: number;
  objectives: string[];
  visibleClues: string[];
  requirements: AcStageRequirement[];
  acceptanceCriteria: string[];
  defects: AcDefect[];
  visibleTests: AcTestFile[];
  hiddenTests: AcTestFile[];
  regressionTests: AcTestFile[];
  evaluationConfiguration: any;
  transitionConfiguration: {
    mode: 'auto_after_submit' | 'after_evaluation' | 'manual_approval';
    manualApprovedBy?: string;
    manualApprovedAt?: Date | null;
  };
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<AcTestFile>(
  { path: { type: String, required: true }, content: { type: String, default: '' } },
  { _id: false },
);

const DefectSchema = new Schema<AcDefect>(
  {
    defectId: { type: String, required: true },
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    category: { type: String, default: 'logic' },
    difficulty: { type: String, default: 'Medium' },
    affectedFiles: { type: [String], default: [] },
    expectedBehavior: { type: String, default: '' },
    hiddenTests: { type: [FileSchema], default: [] },
    hiddenTestIds: { type: [String], default: [] },
    marks: { type: Number, default: 5 },
    hints: { type: [String], default: [] },
    timeAllocationMinutes: { type: Number, default: 10 },
    requiredRegressionChecks: { type: [String], default: [] },
  },
  { _id: false },
);

const RequirementSchema = new Schema<AcStageRequirement>(
  {
    requirementId: { type: String, required: true },
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    category: { type: String, default: 'functional' },
    mandatory: { type: Boolean, default: true },
    weight: { type: Number, default: 1 },
    validationCriteria: { type: String, default: '' },
    testIds: { type: [String], default: [] },
  },
  { _id: false },
);

const AcStageSchema = new Schema<AcStageDoc>(
  {
    assessmentId: { type: String, required: true, index: true },
    stageType: { type: String, enum: ['repair', 'feature'], required: true },
    order: { type: Number, default: 1 },
    enabled: { type: Boolean, default: true },
    title: { type: String, default: '' },
    instructions: { type: String, default: '' },
    durationMinutes: { type: Number, default: 90 },
    marks: { type: Number, default: 50 },
    objectives: { type: [String], default: [] },
    visibleClues: { type: [String], default: [] },
    requirements: { type: [RequirementSchema], default: [] },
    acceptanceCriteria: { type: [String], default: [] },
    defects: { type: [DefectSchema], default: [] },
    visibleTests: { type: [FileSchema], default: [] },
    hiddenTests: { type: [FileSchema], default: [] },
    regressionTests: { type: [FileSchema], default: [] },
    evaluationConfiguration: { type: Schema.Types.Mixed, default: {} },
    transitionConfiguration: {
      mode: { type: String, enum: ['auto_after_submit', 'after_evaluation', 'manual_approval'], default: 'after_evaluation' },
      manualApprovedBy: { type: String, default: '' },
      manualApprovedAt: { type: Date, default: null },
    },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true },
);

AcStageSchema.index({ assessmentId: 1, stageType: 1 }, { unique: true });

export const AICodingStage = mongoose.model<AcStageDoc>('AICodingStage', AcStageSchema);
export default AICodingStage;
