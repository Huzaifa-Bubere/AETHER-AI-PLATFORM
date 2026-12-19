import mongoose, { Schema, Document } from 'mongoose';

export interface DatabaseAssessmentDoc extends Document {
  title: string;
  description: string;
  category: string;
  assessmentType: 'QUERY' | 'OPTIMIZATION' | 'DESIGN' | 'NORMALIZATION';
  difficulty: string;
  databaseEngine: string;
  sqlDialect: string;
  problemStatement: string;
  businessScenario: string;
  instructions: string[];
  inputRequirements: string[];
  expectedOutputColumns: any[];
  constraints: string[];
  exampleQueries: any[];
  hints: any[];
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  version: number;
  availableFrom: Date | null;
  availableUntil: Date | null;
  starterQuery: string;
  readOnly: boolean;
  allowedOperations: string[];
  databaseSchema: any;
  initialDataset: any;
  testConfig: any;
  optimizationConfig: any;
  designConfig: any;
  normalizationConfig: any;
  evaluationConfig: any;
  schemaTemplateId: string | null;
  datasetId: string | null;
  createdBy: string;
  updatedBy: string;
  publishHistory: any[];
  createdAt: Date;
  updatedAt: Date;
}

const DatabaseAssessmentSchema = new Schema<DatabaseAssessmentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    category: { type: String, default: 'SQL Query Writing' },
    assessmentType: { type: String, enum: ['QUERY', 'OPTIMIZATION', 'DESIGN', 'NORMALIZATION'], default: 'QUERY' },
    difficulty: { type: String, default: 'Beginner' },
    databaseEngine: { type: String, default: 'sqlite' },
    sqlDialect: { type: String, default: 'sqlite' },
    problemStatement: { type: String, default: '' },
    businessScenario: { type: String, default: '' },
    instructions: { type: [String], default: [] },
    inputRequirements: { type: [String], default: [] },
    expectedOutputColumns: { type: Schema.Types.Mixed, default: [] },
    constraints: { type: [String], default: [] },
    exampleQueries: { type: Schema.Types.Mixed, default: [] },
    hints: { type: Schema.Types.Mixed, default: [] },
    durationMinutes: { type: Number, default: 60 },
    maxMarks: { type: Number, default: 100 },
    maxAttempts: { type: Number, default: 5 },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    version: { type: Number, default: 1 },
    availableFrom: { type: Date, default: null },
    availableUntil: { type: Date, default: null },
    starterQuery: { type: String, default: '' },
    readOnly: { type: Boolean, default: true },
    allowedOperations: { type: [String], default: ['SELECT'] },
    databaseSchema: { type: Schema.Types.Mixed, default: {} },
    initialDataset: { type: Schema.Types.Mixed, default: {} },
    testConfig: { type: Schema.Types.Mixed, default: {} },
    optimizationConfig: { type: Schema.Types.Mixed, default: {} },
    designConfig: { type: Schema.Types.Mixed, default: {} },
    normalizationConfig: { type: Schema.Types.Mixed, default: {} },
    evaluationConfig: { type: Schema.Types.Mixed, default: {} },
    schemaTemplateId: { type: String, default: null },
    datasetId: { type: String, default: null },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
    publishHistory: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true },
);

DatabaseAssessmentSchema.index({ status: 1, category: 1, difficulty: 1 });

export const DatabaseAssessment = mongoose.model<DatabaseAssessmentDoc>('DatabaseAssessment', DatabaseAssessmentSchema);
export default DatabaseAssessment;
