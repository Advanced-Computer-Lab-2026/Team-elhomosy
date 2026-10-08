import mongoose from 'mongoose';

const { Schema } = mongoose;

/** Module 2 (req 5): in-app notifications. Create them through utils/notify.js. */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true }, // one-line summary shown in the list
    details: { type: String, trim: true }, // optional longer text shown when the notification is opened (pop-up)
    sender: { type: String, trim: true }, // optional "from" label, e.g. 'Dr. Salma Farouk (Coordinator)'; empty = the system
    type: { type: String, default: 'general' }, // e.g. 'advisor_assigned', 'swap_completed'
    link: { type: String }, // frontend route to open, e.g. '/advising-students/64-12345'
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
