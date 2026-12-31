import { Router } from 'express';
import { db } from '../config/database.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { newId, cleanDoc } from '../utils/ids.js';

const router = Router();
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const validImageUrl = (value) => {
  if (!value) return true;
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol); } catch { return false; }
};

router.get('/', async (req, res, next) => {
  try {
    const items = await db.collection('categories').find({ active: true }).sort({ name: 1 }).toArray();
    res.json({ items: items.map(cleanDoc) });
  } catch (error) { next(error); }
});
router.get('/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try { res.json({ items: (await db.collection('categories').find({}).sort({ name: 1 }).toArray()).map(cleanDoc) }); }
  catch (error) { next(error); }
});
router.post('/', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const image = String(req.body.image || '').trim();
    if (name.length < 3 || name.length > 80 || description.length < 8 || description.length > 300) return res.status(400).json({ message: 'Category name must be 3–80 characters and description 8–300 characters.' });
    if (!validImageUrl(image)) return res.status(400).json({ message: 'Category image must be a valid HTTP or HTTPS URL.' });
    const doc = { _id: newId(), name, slug: slugify(name), description, image, active: true, createdAt: new Date() };
    await db.collection('categories').insertOne(doc);
    res.status(201).json({ item: cleanDoc(doc), message: 'Category created.' });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: 'A category with this name already exists.' });
    next(error);
  }
});
router.patch('/:id', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const fields = {};
    if (req.body.name !== undefined) { fields.name = String(req.body.name).trim(); if (fields.name.length < 3 || fields.name.length > 80) return res.status(400).json({ message: 'Category name must be 3–80 characters.' }); fields.slug = slugify(fields.name); }
    if (req.body.description !== undefined) { fields.description = String(req.body.description).trim(); if (fields.description.length < 8 || fields.description.length > 300) return res.status(400).json({ message: 'Category description must be 8–300 characters.' }); }
    if (req.body.image !== undefined) { fields.image = String(req.body.image).trim(); if (!validImageUrl(fields.image)) return res.status(400).json({ message: 'Category image must be a valid HTTP or HTTPS URL.' }); }
    if (req.body.active !== undefined) { if (typeof req.body.active !== 'boolean') return res.status(400).json({ message: 'Category active status must be true or false.' }); fields.active = req.body.active; }
    if (!Object.keys(fields).length) return res.status(400).json({ message: 'No category changes were provided.' });
    fields.updatedAt = new Date();
    const result = await db.collection('categories').updateOne({ _id: req.params.id }, { $set: fields });
    if (!result.matchedCount) return res.status(404).json({ message: 'Category not found.' });
    res.json({ message: 'Category updated.' });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: 'A category with this name already exists.' });
    next(error);
  }
});
router.delete('/:id', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const linked = await db.collection('packages').countDocuments({ categoryId: req.params.id });
    if (linked) return res.status(409).json({ message: 'This category is used by packages. Deactivate it instead.' });
    const result = await db.collection('categories').deleteOne({ _id: req.params.id });
    if (!result.deletedCount) return res.status(404).json({ message: 'Category not found.' });
    res.json({ message: 'Category removed.' });
  } catch (error) { next(error); }
});
export default router;
