import { Router } from 'express';
import { db } from '../config/database.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { newId } from '../utils/ids.js';
import { z } from 'zod';

const router = Router();
const reviewSchema = z.object({ bookingId: z.string().min(12), rating: z.number().int().min(1).max(5), comment: z.string().trim().min(8).max(700) });

router.get('/featured', async (req, res, next) => {
  try {
    const items = await db.collection('reviews').find({ published: true }).sort({ createdAt: -1 }).limit(6).toArray();
    res.json({ items: items.map(({ _id, ...item }) => ({ id: String(_id), ...item })) });
  } catch (error) { next(error); }
});

router.get('/mine', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const items = await db.collection('reviews').find({ customerId: req.user.id }).sort({ createdAt: -1 }).toArray();
    res.json({ items: items.map(({ _id, ...item }) => ({ id: String(_id), ...item })) });
  } catch (error) { next(error); }
});

router.post('/', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Please check your review.' });
    const booking = await db.collection('bookings').findOne({ _id: parsed.data.bookingId, customerId: req.user.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status !== 'completed' || booking.paymentStatus !== 'paid') return res.status(409).json({ message: 'A review is available after the event is completed and payment is verified.' });
    const exists = await db.collection('reviews').findOne({ bookingId: booking._id });
    if (exists) return res.status(409).json({ message: 'You have already reviewed this booking.' });
    const doc = {
      _id: newId(), bookingId: booking._id, customerId: req.user.id,
      customerName: req.user.name, packageName: booking.packageSnapshot?.name || 'Catering service',
      managerId: booking.managerId, rating: parsed.data.rating,
      comment: parsed.data.comment, published: true, createdAt: new Date(),
    };
    await db.collection('reviews').insertOne(doc);
    res.status(201).json({ message: 'Thank you — your review has been shared.', item: { id: doc._id, ...doc } });
  } catch (error) { next(error); }
});

router.get('/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const items = await db.collection('reviews').find({}).sort({ createdAt: -1 }).limit(300).toArray();
    res.json({ items: items.map(({ _id, ...item }) => ({ id: String(_id), ...item })) });
  } catch (error) { next(error); }
});

export default router;
