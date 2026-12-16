import mongoose, { Schema, Document } from 'mongoose';

export interface IDebuggingFile {
  name: string;
  content: string;
  isEntry: boolean;
}

export interface IDebuggingLanguageTemplate {
  language: string;
  runtimeVersion: string;
  entryPoint: string;
  starterCodeVersion: number;
  files: IDebuggingFile[];
  /** Hidden reference solution used only by admins and post-submission disclosure. */
  referenceSolution: string;
}

export interface IDebuggingTestCase {
  _id?: any;
  label: string;
  group: 'normal' | 'edge' | 'boundary' | 'performance' | 'custom';
  visibility: 'public' | 'hidden';
  input: string;
  expectedOutput: string;
  validationMode: 'exact' | 'json' | 'custom';
  customValidator: string;
  weight: number;
  timeoutMs: number;
}

export interface IDebuggingBug {
  bugId: string;
  category: string;
  severity: string;
  description: string;
  internalExplanation: string;
  file: string;
  lineStart: number;
  lineEnd: number;
  expectedCorrection: string;
  marks: number;
}

export interface IDebuggingHint {
  hintId: string;
  order: number;
  text: string;
  availableAfterMinutes: number;
  penaltyMarks: number;
  isActive: boolean;
}

export interface IDebuggingProblem extends Document {
  title: string;
  slug: string;
  shortDescription: string;
  problemStatement: string;
  expectedBehavior: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string[];
  instructions: string[];
  examples: Array<{ input: string; output: string; explanation?: string }>;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert';
  category: string;
  tags: string[];
  problemType: string;
  supportedLanguages: string[];
  languageTemplates: IDebuggingLanguageTemplate[];
  testCases: IDebuggingTestCase[];
  bugConfig: {
    showCount: boolean;
    bugs: IDebuggingBug[];
  };
  evaluationConfig: {
    criteria: Array<{ key: string; label: string; maxMarks: number }>;
    maxMarks: number;
    hintsEnabled: boolean;
    hintPenaltyMarks: number;
    hintsVisibleAfterSubmission: boolean;
    showBugCount: boolean;
    showBugCategories: boolean;
    showBuggyCodeAfterSubmit: boolean;
    showUserCodeAfterSubmit: boolean;
    showBugDescriptionsAfterSubmit: boolean;
    showReferenceSolutionAfterSubmit: boolean;
    aiFeedbackEnabled: boolean;
    runLimit: number;
    timeoutMs: number;
    maxSourceBytes: number;
    passingPercentage: number;
    responseTimeoutMs: number;
  };
  hints: IDebuggingHint[];
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  isPublished: boolean;
  archived: boolean;
  visibility: 'PUBLIC' | 'HIDDEN';
  availableFrom: Date | null;
  availableUntil: Date | null;
  version: number;
  createdBy: mongoose.Types.ObjectId | null;
  updatedBy: mongoose.Types.ObjectId | null;
}

const fileSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    content: { type: String, default: '' },
    isEntry: { type: Boolean, default: false },
  },
  { _id: false },
);

const languageTemplateSchema = new Schema(
  {
    language: { type: String, required: true, trim: true },
    runtimeVersion: { type: String, default: '' },
    entryPoint: { type: String, default: '' },
    starterCodeVersion: { type: Number, default: 1 },
    files: { type: [fileSchema], default: [] },
    referenceSolution: { type: String, default: '' },
  },
  { _id: false },
);

const testCaseSchema = new Schema(
  {
    label: { type: String, default: '' },
    group: { type: String, enum: ['normal', 'edge', 'boundary', 'performance', 'custom'], default: 'normal' },
    visibility: { type: String, enum: ['public', 'hidden'], default: 'public' },
    input: { type: String, default: '' },
    expectedOutput: { type: String, default: '' },
    validationMode: { type: String, enum: ['exact', 'json', 'custom'], default: 'exact' },
    customValidator: { type: String, default: '' },
    weight: { type: Number, default: 1 },
    timeoutMs: { type: Number, default: 0 },
  },
  { _id: true },
);

const bugSchema = new Schema(
  {
    bugId: { type: String, required: true },
    category: { type: String, default: 'logic' },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    description: { type: String, default: '' },
    internalExplanation: { type: String, default: '' },
    file: { type: String, default: '' },
    lineStart: { type: Number, default: 0 },
    lineEnd: { type: Number, default: 0 },
    expectedCorrection: { type: String, default: '' },
    marks: { type: Number, default: 0 },
  },
  { _id: false },
);

const hintSchema = new Schema(
  {
    hintId: { type: String, required: true },
    order: { type: Number, default: 0 },
    text: { type: String, required: true },
    availableAfterMinutes: { type: Number, default: 0 },
    penaltyMarks: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

const problemSchema = new Schema<IDebuggingProblem>(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    shortDescription: { type: String, default: '' },
    problemStatement: { type: String, default: '' },
    expectedBehavior: { type: String, default: '' },
    inputFormat: { type: String, default: '' },
    outputFormat: { type: String, default: '' },
    constraints: { type: [String], default: [] },
    instructions: { type: [String], default: [] },
    examples: {
      type: [
        {
          input: { type: String, default: '' },
          output: { type: String, default: '' },
          explanation: { type: String, default: '' },
        },
      ],
      default: [],
    },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard', 'Expert'], required: true, index: true },
    category: { type: String, required: true, trim: true, index: true },
    tags: { type: [String], default: [] },
    problemType: { type: String, default: 'logical', index: true },
    supportedLanguages: { type: [String], default: [] },
    languageTemplates: { type: [languageTemplateSchema], default: [] },
    testCases: { type: [testCaseSchema], default: [] },
    bugConfig: {
      showCount: { type: Boolean, default: false },
      bugs: { type: [bugSchema], default: [] },
    },
    evaluationConfig: { type: Schema.Types.Mixed, default: {} },
    hints: { type: [hintSchema], default: [] },
    estimatedMinutes: { type: Number, default: 20 },
    durationMinutes: { type: Number, default: 30 },
    maxMarks: { type: Number, default: 100 },
    maxAttempts: { type: Number, default: 5 },
    isPublished: { type: Boolean, default: false, index: true },
    archived: { type: Boolean, default: false, index: true },
    visibility: { type: String, enum: ['PUBLIC', 'HIDDEN'], default: 'PUBLIC' },
    availableFrom: { type: Date, default: null },
    availableUntil: { type: Date, default: null },
    version: { type: Number, default: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

problemSchema.index({ isPublished: 1, archived: 1, difficulty: 1, category: 1 });
problemSchema.index({ title: 'text', shortDescription: 'text', tags: 'text' });
problemSchema.index({ 'languageTemplates.language': 1 });

/** Exports */
export { problemSchema as debuggingProblemSchema };
export const DebuggingProblem = mongoose.model<IDebuggingProblem>('DebuggingProblem', problemSchema);
export default DebuggingProblem;
