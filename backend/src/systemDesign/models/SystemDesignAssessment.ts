import mongoose, { Schema } from 'mongoose';
import {
  SD_CATEGORIES,
  SD_DIFFICULTIES,
  SD_STARTER_MODES,
  SD_STATUSES,
} from '../constants';

const handleRef = new Schema(
  {
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    type: { type: String, default: '' },
  },
  { _id: false },
);

const requiredProperty = new Schema(
  {
    componentKey: { type: String, required: true, trim: true },
    property: { type: String, required: true, trim: true },
    operator: { type: String, enum: ['equals', 'notEquals', 'truthy', 'falsy', 'gte', 'lte', 'includes'], default: 'truthy' },
    value: Schema.Types.Mixed,
  },
  { _id: false },
);

const hintSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    availableAfterMinutes: { type: Number, default: 0, min: 0, max: 600 },
    penaltyMarks: { type: Number, default: 0, min: 0, max: 100 },
  },
  { _id: false },
);

const criteriaSchema = new Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    maxMarks: { type: Number, required: true, min: 0, max: 1000 },
    checks: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false },
);

const evaluationConfigSchema = new Schema(
  {
    criteria: { type: [criteriaSchema], default: [] },
    requiredComponents: { type: [String], default: [] },
    optionalComponents: { type: [String], default: [] },
    forbiddenComponents: { type: [String], default: [] },
    requiredConnections: { type: [handleRef], default: [] },
    forbiddenConnections: { type: [handleRef], default: [] },
    requiredProperties: { type: [requiredProperty], default: [] },
    minComponents: { type: Number, default: 0, min: 0, max: 200 },
    maxComponents: { type: Number, default: 0, min: 0, max: 200 },
  },
  { _id: false },
);

const starterSchema = new Schema(
  {
    mode: { type: String, enum: SD_STARTER_MODES, default: 'BLANK' },
    label: { type: String, default: '', trim: true, maxlength: 200 },
    diagram: { type: Schema.Types.Mixed, default: { nodes: [], edges: [] } },
    lockedNodeIds: { type: [String], default: [] },
    lockedEdgeIds: { type: [String], default: [] },
  },
  { _id: false },
);

/**
 * SystemDesignAssessment — admin-authored system design problem.
 *
 * `starter.diagram` is structured node/edge data (never a static image). The
 * evaluation configuration lives here and is NEVER returned to normal users.
 */
const schema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    problemStatement: { type: String, default: '', trim: true, maxlength: 8000 },
    functionalRequirements: { type: [String], default: [] },
    nonFunctionalRequirements: { type: [String], default: [] },
    constraints: { type: [String], default: [] },
    instructions: { type: [String], default: [] },
    expectedTraffic: { type: String, default: '', trim: true, maxlength: 500 },
    expectedUsers: { type: String, default: '', trim: true, maxlength: 500 },
    dataStorageRequirements: { type: String, default: '', trim: true, maxlength: 500 },
    performanceConstraints: { type: String, default: '', trim: true, maxlength: 500 },
    availabilityRequirements: { type: String, default: '', trim: true, maxlength: 500 },
    designConstraints: { type: String, default: '', trim: true, maxlength: 500 },

    category: { type: String, required: true, enum: SD_CATEGORIES, index: true },
    difficulty: { type: String, required: true, enum: SD_DIFFICULTIES, index: true },
    tags: { type: [String], default: [] },

    durationMinutes: { type: Number, required: true, min: 5, max: 480 },
    maxMarks: { type: Number, required: true, min: 1, max: 1000 },

    starter: { type: starterSchema, default: () => ({}) },
    allowedComponentKeys: { type: [String], default: [] },
    evaluationConfig: { type: evaluationConfigSchema, default: () => ({}) },
    hints: { type: [hintSchema], default: [] },

    status: { type: String, enum: SD_STATUSES, default: 'DRAFT', index: true },
    visibility: { type: String, enum: ['PUBLIC', 'HIDDEN'], default: 'PUBLIC' },
    availableFrom: { type: Date, default: null },
    availableUntil: { type: Date, default: null },
    allowResubmission: { type: Boolean, default: false },
    reviewPreviousAttempts: { type: Boolean, default: true },
    hintsEnabled: { type: Boolean, default: true },
    aiFeedbackEnabled: { type: Boolean, default: true },

    version: { type: Number, default: 1, min: 1 },
    publishedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

schema.index({ status: 1, visibility: 1, difficulty: 1, category: 1 });
schema.index({ status: 1, createdAt: -1 });

export const SystemDesignAssessment = mongoose.model('SystemDesignAssessment', schema);
