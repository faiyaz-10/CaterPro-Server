import { Router } from 'express';
import { db } from '../config/database.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.get('/mine', authenticate, async (req, res, next) => {
  try {
    const [rows, unreadCount] = await Promise.all([
      db.collection('notifications').find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(30).toArray(),
      db.collection('notifications').countDocuments({ userId: req.user.id, readAt: null }),
    ]);
    res.json({
      items: rows.map(({ _id, ...item }) => ({ id: String(_id), ...item })),
      unreadCount,
    });
  } catch (error) { next(error); }
});

router.patch('/read-all', authenticate, async (req, res, next) => {
  try {
    await db.collection('notifications').updateMany(
      { userId: req.user.id, readAt: null },
      { $set: { readAt: new Date() } },
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (error) { next(error); }
});

router.patch('/:id/read', authenticate, async (req, res, next) => {
  try {
    const result = await db.collection('notifications').updateOne(
      { _id: req.params.id, userId: req.user.id, readAt: null },
      { $set: { readAt: new Date() } },
    );
    if (!result.matchedCount) return res.status(404).json({ message: 'Notification not found.' });
    res.json({ message: 'Notification marked as read.' });
  } catch (error) { next(error); }
});

export default router;
