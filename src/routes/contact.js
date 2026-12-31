import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from '../config/database.js';
import { newId } from '../utils/ids.js';
import { z } from 'zod';

const router = Router();
const contactLimiter = rateLimit({
  windowMs: 60_000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many messages submitted. Please wait a minute and try again.' },
});

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(150),
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(2000),
});

router.post('/', contactLimiter, async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Please check the contact form.' });
    await db.collection('contactMessages').insertOne({ _id: newId(), ...parsed.data, status: 'new', createdAt: new Date() });
    res.status(201).json({ message: 'Thanks for reaching out. The CaterPro team has received your message.' });
  } catch (error) { next(error); }
});

export default router;
