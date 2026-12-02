import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  surveyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Survey' },
  type: {
    type: String,
    enum: ['response', 'published', 'closed', 'reopened', 'archived'],
    required: true
  },
  message: { type: String, required: true, trim: true, maxlength: 300 },
  readAt: { type: Date, default: null }
}, { timestamps: { createdAt: true, updatedAt: false } });

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export default mongoose.model('Notification', notificationSchema);
