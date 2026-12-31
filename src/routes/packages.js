import { Router } from 'express';
import { db } from '../config/database.js';
import { userIdFilter } from '../utils/user-query.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { packageSchema, parseOrThrow } from '../utils/validation.js';
import { newId, cleanDoc } from '../utils/ids.js';

const router = Router();
const packages = () => db.collection('packages');

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit, 10) || 9));
    const query = { status: 'published' };
    const search = String(req.query.search || '').trim().slice(0, 90);
    if (search) query.$or = [
      { name: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { description: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ];
    if (req.query.category) query.categoryId = String(req.query.category);
    if (req.query.minPrice !== undefined && req.query.minPrice !== '') query.pricePerPerson = { ...(query.pricePerPerson || {}), $gte: Math.max(0, Number(req.query.minPrice) || 0) };
    if (req.query.maxPrice !== undefined && req.query.maxPrice !== '') query.pricePerPerson = { ...(query.pricePerPerson || {}), $lte: Math.max(0, Number(req.query.maxPrice) || 0) };
    const sort = req.query.sort === 'price-asc' ? { pricePerPerson: 1 }
      : req.query.sort === 'price-desc' ? { pricePerPerson: -1 } : { featured: -1, createdAt: -1 };
    const [items, total] = await Promise.all([
      packages().find(query).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
      packages().countDocuments(query),
    ]);
    res.json({ items: items.map(cleanDoc), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});

router.get('/featured', async (req, res, next) => {
  try {
    const items = await packages().find({ status: 'published' }).sort({ featured: -1, createdAt: -1 }).limit(3).toArray();
    res.json({ items: items.map(cleanDoc) });
  } catch (error) { next(error); }
});

router.get('/mine', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const query = { managerId: req.user.id };
    if (req.query.search) query.name = { $regex: String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const items = await packages().find(query).sort({ createdAt: -1 }).toArray();
    res.json({ items: items.map(cleanDoc) });
  } catch (error) { next(error); }
});

router.get('/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query = search ? { $or: [{ name: { $regex: safeSearch, $options: 'i' } }, { managerName: { $regex: safeSearch, $options: 'i' } }] } : {};
    const items = await packages().find(query).sort({ createdAt: -1 }).limit(400).toArray();
    res.json({ items: items.map(cleanDoc) });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const item = await packages().findOne({ _id: req.params.id });
    if (!item || item.status !== 'published') return res.status(404).json({ message: 'Package not found.' });
    const manager = await db.collection('user').findOne(userIdFilter(item.managerId), { projection: { name: 1, image: 1, businessName: 1, businessDescription: 1, phone: 1, address: 1, businessImage: 1 } });
    res.json({ item: cleanDoc(item), manager: manager ? {
      id: String(manager._id || manager.id), name: manager.name, image: manager.image,
      businessName: manager.businessName || 'Independent catering partner',
      businessDescription: manager.businessDescription || '', phone: manager.phone || '',
      address: manager.address || '', businessImage: manager.businessImage || '',
    } : null });
  } catch (error) { next(error); }
});

router.post('/', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const data = parseOrThrow(packageSchema, req.body);
    const category = await db.collection('categories').findOne({ _id: data.categoryId, active: true });
    if (!category) return res.status(400).json({ message: 'Choose an active catering category.' });
    const doc = {
      _id: newId(), ...data, categoryName: category.name,
      managerId: req.user.id, managerName: req.user.businessName || req.user.name,
      createdAt: new Date(), updatedAt: new Date(), featured: false,
      bookingsCount: 0,
    };
    await packages().insertOne(doc);
    res.status(201).json({ item: cleanDoc(doc), message: 'Your catering package is live.' });
  } catch (error) { next(error); }
});

router.patch('/:id', authenticate, allowRoles('manager', 'admin'), async (req, res, next) => {
  try {
    const current = await packages().findOne({ _id: req.params.id });
    if (!current) return res.status(404).json({ message: 'Package not found.' });
    if (req.user.role !== 'admin' && current.managerId !== req.user.id) return res.status(403).json({ message: 'You can only edit your own packages.' });
    const data = parseOrThrow(packageSchema.partial(), req.body);
    let categoryName = current.categoryName;
    if (data.categoryId) {
      const category = await db.collection('categories').findOne({ _id: data.categoryId, active: true });
      if (!category) return res.status(400).json({ message: 'Choose an active catering category.' });
      categoryName = category.name;
    }
    await packages().updateOne({ _id: req.params.id }, { $set: { ...data, categoryName, updatedAt: new Date() } });
    res.json({ item: cleanDoc(await packages().findOne({ _id: req.params.id })), message: 'Package updated successfully.' });
  } catch (error) { next(error); }
});

router.delete('/:id', authenticate, allowRoles('manager', 'admin'), async (req, res, next) => {
  try {
    const item = await packages().findOne({ _id: req.params.id });
    if (!item) return res.status(404).json({ message: 'Package not found.' });
    if (req.user.role !== 'admin' && item.managerId !== req.user.id) return res.status(403).json({ message: 'You can only remove your own packages.' });
    const hasBookings = await db.collection('bookings').countDocuments({ packageId: req.params.id });
    if (hasBookings > 0) {
      await packages().updateOne({ _id: req.params.id }, { $set: { status: 'archived', updatedAt: new Date() } });
      return res.json({ message: 'Package archived because it has booking history.' });
    }
    await packages().deleteOne({ _id: req.params.id });
    res.json({ message: 'Package removed.' });
  } catch (error) { next(error); }
});

router.patch('/:id/visibility', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const status = req.body.status === 'published' ? 'published' : 'draft';
    const result = await packages().updateOne({ _id: req.params.id }, { $set: { status, updatedAt: new Date() } });
    if (!result.matchedCount) return res.status(404).json({ message: 'Package not found.' });
    res.json({ message: `Package ${status === 'published' ? 'published' : 'hidden'}.` });
  } catch (error) { next(error); }
});

export default router;
