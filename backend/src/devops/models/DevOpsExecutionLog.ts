import mongoose, { Schema, Document } from 'mongoose';

export interface DoExecutionLogDoc extends Document {
  attemptId: string;
  userId: string;
  timestamp: Date;
  workingDirectory: string;
  commandMetadata: any;
  exitCode: number | null;
  executionDuration: number;
  outputReference: string;
  outputPreview: string;
}

const DoExecutionLogSchema = new Schema<DoExecutionLogDoc>(
  {
    attemptId: { type: String, required: true, index: true },
    userId: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
    workingDirectory: { type: String, default: '/' },
    commandMetadata: { type: Schema.Types.Mixed, default: {} },
    exitCode: { type: Number, default: null },
    executionDuration: { type: Number, default: 0 },
    outputReference: { type: String, default: '' },
    outputPreview: { type: String, default: '' },
  },
  { timestamps: true },
);

export const DevOpsExecutionLog = mongoose.model<DoExecutionLogDoc>('DevOpsExecutionLog', DoExecutionLogSchema);
export default DevOpsExecutionLog;
