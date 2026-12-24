import mongoose, { Document, Schema, Model } from 'mongoose';

/**
 * Per-user YouTube learning activity.
 *
 * Completion is recorded ONLY by an explicit student action (the "Mark as
 * completed" button). Opening the watch page records lastWatchedAt but never
 * marks the video complete.
 */

export interface IVideoProgress extends Document {
  userId: mongoose.Types.ObjectId;
  topicSlug: string;
  youtubeVideoId: string;
  /** Snapshot metadata so the saved list renders even if the video later leaves the active set. */
  title: string;
  channelTitle: string;
  thumbnail: string;
  duration: string;
  saved: boolean;
  completed: boolean;
  lastWatchedAt?: Date | null;
  completedAt?: Date | null;
  savedAt?: Date | null;
  updatedAt: Date;
}

interface IVideoProgressModel extends Model<IVideoProgress> {
  findForUser(userId: string, youtubeVideoId: string): Promise<IVideoProgress | null>;
}

const videoProgressSchema = new Schema<IVideoProgress, IVideoProgressModel>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    topicSlug: { type: String, required: true, lowercase: true, trim: true, index: true },
    youtubeVideoId: { type: String, required: true, trim: true },
    title: { type: String, default: '', trim: true },
    channelTitle: { type: String, default: '', trim: true },
    thumbnail: { type: String, default: '', trim: true },
    duration: { type: String, default: '', trim: true },
    saved: { type: Boolean, default: false, index: true },
    completed: { type: Boolean, default: false, index: true },
    lastWatchedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    savedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

videoProgressSchema.index({ userId: 1, youtubeVideoId: 1 }, { unique: true });
videoProgressSchema.index({ userId: 1, saved: 1, updatedAt: -1 });
videoProgressSchema.index({ userId: 1, completed: 1, updatedAt: -1 });

videoProgressSchema.statics.findForUser = function (userId: string, youtubeVideoId: string) {
  return this.findOne({
    userId: new mongoose.Types.ObjectId(userId),
    youtubeVideoId,
  });
};

export const VideoProgress = mongoose.model<IVideoProgress, IVideoProgressModel>('VideoProgress', videoProgressSchema);
