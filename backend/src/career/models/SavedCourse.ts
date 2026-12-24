import mongoose, { Document, Schema, Model } from 'mongoose';

/** A catalogue course bookmarked by a student. One row per user+course. */
export interface ISavedCourse extends Document {
  userId: mongoose.Types.ObjectId;
  courseSlug: string;
  savedAt: Date;
}

const savedCourseSchema = new Schema<ISavedCourse>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    courseSlug: { type: String, required: true, lowercase: true, trim: true, index: true },
    savedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

savedCourseSchema.index({ userId: 1, courseSlug: 1 }, { unique: true });
savedCourseSchema.index({ userId: 1, savedAt: -1 });

export const SavedCourse = mongoose.model<ISavedCourse>('SavedCourse', savedCourseSchema);
