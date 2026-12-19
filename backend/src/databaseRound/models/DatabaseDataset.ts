import mongoose, { Schema, Document } from 'mongoose';

export interface DatabaseDatasetDoc extends Document {
  name: string;
  description: string;
  schemaTemplateId: string | null;
  databaseEngine: string;
  tables: any;
  rowCount: number;
  visibility: 'public' | 'hidden';
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const DatabaseDatasetSchema = new Schema<DatabaseDatasetDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '' },
    schemaTemplateId: { type: String, default: null },
    databaseEngine: { type: String, default: 'sqlite' },
    tables: { type: Schema.Types.Mixed, default: {} },
    rowCount: { type: Number, default: 0 },
    visibility: { type: String, enum: ['public', 'hidden'], default: 'public' },
    version: { type: Number, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const DatabaseDataset = mongoose.model<DatabaseDatasetDoc>('DatabaseDataset', DatabaseDatasetSchema);
export default DatabaseDataset;
