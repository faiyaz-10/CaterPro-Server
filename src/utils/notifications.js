import { db } from '../config/database.js';
import { newId } from './ids.js';

export async function addNotification(userId, { title, message, type = 'info', bookingId = null }) {
  if (!userId) return;
  try {
    await db.collection('notifications').insertOne({
      _id: newId(), userId: String(userId), title: String(title).slice(0, 100),
      message: String(message).slice(0, 500), type: String(type).slice(0, 40),
      bookingId: bookingId ? String(bookingId) : null, readAt: null, createdAt: new Date(),
    });
  } catch (error) {
    // Notification delivery must never roll back a booking or verified payment.
    console.error('Could not create in-app notification:', error?.message || error);
  }
}
