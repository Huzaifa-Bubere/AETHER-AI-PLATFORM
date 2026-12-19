import mongoose, { Schema, Document } from 'mongoose';

export interface DatabaseSchemaTemplateDoc extends Document {
  name: string;
  description: string;
  databaseEngine: string;
  sqlDialect: string;
  schema: any;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const DatabaseSchemaTemplateSchema = new Schema<DatabaseSchemaTemplateDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '' },
    databaseEngine: { type: String, default: 'sqlite' },
    sqlDialect: { type: String, default: 'sqlite' },
    schema: { type: Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 1 },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export const DatabaseSchemaTemplate = mongoose.model<DatabaseSchemaTemplateDoc>('DatabaseSchemaTemplate', DatabaseSchemaTemplateSchema);
export default DatabaseSchemaTemplate;
