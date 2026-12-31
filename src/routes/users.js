import { Router } from 'express';
import { db } from '../config/database.js';
import { userIdFilter } from '../utils/user-query.js';
import { authenticate, allowRoles } from '../middleware/auth.js';

const router = Router();

router.get('/me', authenticate, async (req, res) => res.json({ user: req.user }));
router.patch('/me', authenticate, async (req, res, next) => {
  try {
    const allowed = ['name', 'phone', 'address', 'image'];
    if (req.user.role === 'manager') allowed.push('businessName', 'businessDescription', 'businessImage');
    const update = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) update[key] = String(req.body[key]).trim().slice(0, key.includes('Description') ? 1200 : 300);
    }
    if (update.name !== undefined && update.name.length < 2) return res.status(400).json({ message: 'Name must contain at least two characters.' });
    await db.collection('user').updateOne(userIdFilter(req.user.id), { $set: { ...update, updatedAt: new Date() } });
    const refreshed = await db.collection('user').findOne(userIdFilter(req.user.id));
    res.json({ user: { ...req.user, ...update, ...(refreshed?.image ? { image: refreshed.image } : {}) }, message: 'Profile updated.' });
  } catch (error) { next(error); }
});

router.get('/admin', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.role) filter.role = String(req.query.role);
    if (req.query.search) {
      const search = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }
    const users = await db.collection('user').find(filter, { projection: { name: 1, email: 1, image: 1, role: 1, isActive: 1, phone: 1, businessName: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(300).toArray();
    res.json({ items: users.map((user) => ({ id: String(user._id || user.id), name: user.name, email: user.email, image: user.image, role: user.role || 'customer', isActive: user.isActive !== false, phone: user.phone || '', businessName: user.businessName || '', createdAt: user.createdAt })) });
  } catch (error) { next(error); }
});

router.patch('/admin/:id/role', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const role = req.body.role;
    if (!['customer', 'manager', 'admin'].includes(role)) return res.status(400).json({ message: 'Choose a valid platform role.' });
    if (req.params.id === req.user.id && role !== 'admin') return res.status(400).json({ message: 'You cannot remove your own admin role.' });
    const result = await db.collection('user').updateOne(userIdFilter(req.params.id), { $set: { role, updatedAt: new Date() } });
    if (!result.matchedCount) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: `User role changed to ${role}.` });
  } catch (error) { next(error); }
});

router.patch('/admin/:id/active', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    if (typeof req.body.active !== 'boolean') return res.status(400).json({ message: 'Account active status must be true or false.' });
    const active = req.body.active;
    if (req.params.id === req.user.id && !active) return res.status(400).json({ message: 'You cannot deactivate your own account.' });
    const result = await db.collection('user').updateOne(userIdFilter(req.params.id), { $set: { isActive: active, updatedAt: new Date() } });
    if (!result.matchedCount) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: active ? 'Account activated.' : 'Account deactivated.' });
  } catch (error) { next(error); }
});

export default router;
