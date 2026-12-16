import mongoose, { Schema } from 'mongoose';

const propertySchema = new Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: { type: String, enum: ['string', 'number', 'boolean', 'select', 'multiselect', 'textarea'], default: 'string' },
    options: { type: [String], default: [] },
    default: Schema.Types.Mixed,
    required: { type: Boolean, default: false },
    min: Number,
    max: Number,
    help: { type: String, default: '' },
  },
  { _id: false },
);

const handleSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    label: { type: String, default: '' },
  },
  { _id: false },
);

/**
 * SystemDesignComponent — a reusable architecture building block.
 *
 * Component definitions are data, not code: admins create and edit them from
 * the admin panel and the editor renders them with a single dynamic node
 * renderer. `key` is the stable identifier used by diagrams and rules.
 */
const schema = new Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9][a-z0-9-]{1,63}$/, 'Component key must be lowercase letters, digits and hyphens'],
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    category: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
    categoryLabel: { type: String, default: '', trim: true, maxlength: 80 },
    icon: { type: String, default: 'Box', trim: true, maxlength: 40 },
    defaultConfig: { type: Schema.Types.Mixed, default: {} },
    propertySchema: { type: [propertySchema], default: [] },
    inputHandles: { type: [handleSchema], default: [{ id: 'in', label: 'Input' }] },
    outputHandles: { type: [handleSchema], default: [{ id: 'out', label: 'Output' }] },
    supportedConnections: { type: [String], default: [] },
    validationRules: { type: Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 1, min: 1 },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

schema.index({ category: 1, isActive: 1 });
schema.index({ name: 1 });

export const SystemDesignComponent = mongoose.model('SystemDesignComponent', schema);
export type SystemDesignComponentDoc = mongoose.InferSchemaType<typeof schema>;
