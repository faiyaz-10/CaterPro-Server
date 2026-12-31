import { Router } from 'express';
import { db } from '../config/database.js';
import { userIdFilter } from '../utils/user-query.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { bookingSchema, parseOrThrow } from '../utils/validation.js';
import { newId, cleanDoc } from '../utils/ids.js';
import { addNotification } from '../utils/notifications.js';

const router = Router();
const bookings = () => db.collection('bookings');

async function hydrateBookings(rows) {
  const ids = [...new Set(rows.map((row) => row.packageId))];
  const packageRows = await db.collection('packages').find({ _id: { $in: ids } }).toArray();
  const byId = new Map(packageRows.map((item) => [item._id, item]));
  return rows.map((row) => ({ ...cleanDoc(row), package: byId.has(row.packageId) ? {
    id: byId.get(row.packageId)._id, name: row.packageSnapshot?.name || byId.get(row.packageId).name,
    image: row.packageSnapshot?.image || byId.get(row.packageId).image,
    categoryName: row.packageSnapshot?.categoryName || byId.get(row.packageId).categoryName,
  } : { name: row.packageSnapshot?.name || 'Archived package', image: row.packageSnapshot?.image || '' } }));
}

router.post('/', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const data = parseOrThrow(bookingSchema, req.body);
    const pkg = await db.collection('packages').findOne({ _id: data.packageId, status: 'published' });
    if (!pkg) return res.status(404).json({ message: 'This catering package is no longer available.' });
    if (data.guestCount < pkg.minGuests) return res.status(400).json({ message: `This package requires at least ${pkg.minGuests} guests.` });
    const eventDate = new Date(data.eventDate);
    if (eventDate <= new Date()) return res.status(400).json({ message: 'Choose an event date in the future.' });
    const totalAmount = Math.round(pkg.pricePerPerson * data.guestCount * 100) / 100;
    const doc = {
      _id: newId(), customerId: req.user.id, customerName: req.user.name, customerEmail: req.user.email,
      managerId: pkg.managerId, managerName: pkg.managerName || 'Catering partner',
      packageId: pkg._id,
      packageSnapshot: { name: pkg.name, image: pkg.image, categoryName: pkg.categoryName, pricePerPerson: pkg.pricePerPerson, menuItems: pkg.menuItems || [] },
      eventType: data.eventType, eventDate, location: data.location, guestCount: data.guestCount,
      specialInstructions: data.specialInstructions || '', pricePerPerson: pkg.pricePerPerson,
      totalAmount, status: 'pending', paymentStatus: 'pending', paymentId: null,
      statusHistory: [{ status: 'pending', note: 'Booking request submitted.', at: new Date() }],
      createdAt: new Date(), updatedAt: new Date(),
    };
    await bookings().insertOne(doc);
    await db.collection('packages').updateOne({ _id: pkg._id }, { $inc: { bookingsCount: 1 } });
    await addNotification(pkg.managerId, { title: 'New event request', message: `${req.user.name} requested ${pkg.name} for ${data.guestCount} guests. Review the date and venue details.`, type: 'booking_created', bookingId: doc._id });
    res.status(201).json({ item: cleanDoc(doc), message: 'Your event request has been sent to the catering manager.' });
  } catch (error) { next(error); }
});

router.get('/mine', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const rows = await bookings().find({ customerId: req.user.id }).sort({ createdAt: -1 }).toArray();
    res.json({ items: await hydrateBookings(rows) });
  } catch (error) { next(error); }
});

router.get('/manager', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const rows = await bookings().find({ managerId: req.user.id }).sort({ eventDate: 1, createdAt: -1 }).toArray();
    res.json({ items: await hydrateBookings(rows) });
  } catch (error) { next(error); }
});

router.get('/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.paymentStatus) filter.paymentStatus = String(req.query.paymentStatus);
    if (req.query.search) {
      const q = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ customerName: { $regex: q, $options: 'i' } }, { managerName: { $regex: q, $options: 'i' } }];
    }
    if (req.query.manager) filter.managerName = { $regex: String(req.query.manager).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (req.query.eventDate) {
      const start = new Date(`${req.query.eventDate}T00:00:00.000Z`);
      const end = new Date(`${req.query.eventDate}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) filter.eventDate = { $gte: start, $lte: end };
    }
    const rows = await bookings().find(filter).sort({ createdAt: -1 }).limit(300).toArray();
    res.json({ items: await hydrateBookings(rows) });
  } catch (error) { next(error); }
});

router.post('/:id/report', authenticate, allowRoles('customer', 'manager'), async (req, res, next) => {
  try {
    const booking = await bookings().findOne({ _id: req.params.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    const ownsBooking = req.user.role === 'customer'
      ? booking.customerId === req.user.id
      : booking.managerId === req.user.id;
    if (!ownsBooking) return res.status(403).json({ message: 'You can only report an issue for a booking you are involved in.' });

    const category = String(req.body.category || 'other');
    const message = String(req.body.message || '').trim();
    if (!['service', 'payment', 'schedule', 'communication', 'other'].includes(category)) {
      return res.status(400).json({ message: 'Choose a valid issue category.' });
    }
    if (message.length < 10 || message.length > 1200) {
      return res.status(400).json({ message: 'Describe the issue in 10–1,200 characters.' });
    }

    const report = {
      _id: newId(), bookingId: booking._id, reporterId: req.user.id,
      reporterName: req.user.name, reporterEmail: req.user.email,
      reporterRole: req.user.role, category, message, status: 'open',
      resolutionNote: '', createdAt: new Date(), updatedAt: new Date(),
    };
    await db.collection('bookingReports').insertOne(report);
    const admins = await db.collection('user').find({ role: 'admin', isActive: { $ne: false } }, { projection: { _id: 1, id: 1 } }).toArray();
    await Promise.all(admins.map((admin) => addNotification(String(admin._id || admin.id), {
      title: 'New booking issue reported',
      message: `${req.user.name} reported a ${category} issue for ${booking.packageSnapshot?.name || 'a catering booking'}.`,
      type: 'booking_issue', bookingId: booking._id,
    })));
    res.status(201).json({ item: cleanDoc(report), message: 'Your report has been sent to the CaterPro admin team.' });
  } catch (error) { next(error); }
});

router.get('/reports/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const reports = await db.collection('bookingReports').find({}).sort({ createdAt: -1 }).limit(300).toArray();
    const bookingIds = [...new Set(reports.map((report) => report.bookingId))];
    const bookingRows = bookingIds.length ? await bookings().find({ _id: { $in: bookingIds } }).toArray() : [];
    const bookingMap = new Map(bookingRows.map((booking) => [booking._id, booking]));
    res.json({ items: reports.map((report) => {
      const booking = bookingMap.get(report.bookingId);
      return {
        ...cleanDoc(report),
        packageName: booking?.packageSnapshot?.name || 'Archived package',
        customerName: booking?.customerName || 'Customer',
        managerName: booking?.managerName || 'Catering partner',
        eventDate: booking?.eventDate || null,
      };
    }) });
  } catch (error) { next(error); }
});

router.patch('/reports/:reportId', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const status = String(req.body.status || '');
    if (!['in_review', 'resolved'].includes(status)) return res.status(400).json({ message: 'Choose In review or Resolved.' });
    const note = String(req.body.resolutionNote || '').trim().slice(0, 800);
    const result = await db.collection('bookingReports').updateOne(
      { _id: req.params.reportId, status: { $in: ['open', 'in_review'] } },
      { $set: { status, resolutionNote: note, reviewedBy: req.user.id, updatedAt: new Date() } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: 'This issue report is already resolved or no longer exists.' });
    const report = await db.collection('bookingReports').findOne({ _id: req.params.reportId });
    await addNotification(report?.reporterId, {
      title: status === 'resolved' ? 'Your reported issue was resolved' : 'Your reported issue is being reviewed',
      message: status === 'resolved' ? (note || 'The CaterPro admin team has marked your report as resolved.') : 'The CaterPro admin team is reviewing the issue you reported.',
      type: 'booking_issue_update', bookingId: report?.bookingId,
    });
    res.json({ message: status === 'resolved' ? 'Issue marked as resolved.' : 'Issue marked as in review.' });
  } catch (error) { next(error); }
});

router.get('/:id', authenticate, allowRoles('admin', 'manager', 'customer'), async (req, res, next) => {
  try {
    const item = await bookings().findOne({ _id: req.params.id });
    if (!item) return res.status(404).json({ message: 'Booking not found.' });
    if (req.user.role === 'customer' && item.customerId !== req.user.id) return res.status(403).json({ message: 'This booking belongs to another customer.' });
    if (req.user.role === 'manager' && item.managerId !== req.user.id) return res.status(403).json({ message: 'This booking belongs to another manager.' });
    const [manager, customer, tx] = await Promise.all([
      db.collection('user').findOne(userIdFilter(item.managerId), { projection: { name: 1, businessName: 1, phone: 1, address: 1 } }),
      req.user.role === 'admin' || req.user.role === 'manager' ? db.collection('user').findOne(userIdFilter(item.customerId), { projection: { name: 1, email: 1, phone: 1 } }) : null,
      db.collection('transactions').findOne({ bookingId: item._id }),
    ]);
    res.json({ item: { ...cleanDoc(item), manager: manager ? { name: manager.businessName || manager.name, phone: manager.phone || '', address: manager.address || '' } : null, customer: customer ? { name: customer.name, email: customer.email, phone: customer.phone || '' } : null, transaction: tx ? cleanDoc(tx) : null } });
  } catch (error) { next(error); }
});

router.patch('/:id/cancel', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const result = await bookings().updateOne(
      { _id: req.params.id, customerId: req.user.id, status: 'pending' },
      { $set: { status: 'cancelled', updatedAt: new Date() }, $push: { statusHistory: { status: 'cancelled', note: 'Cancelled by customer.', at: new Date() } } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: 'Only pending booking requests can be cancelled.' });
    const cancelled = await bookings().findOne({ _id: req.params.id, customerId: req.user.id });
    await addNotification(cancelled?.managerId, { title: 'Booking request cancelled', message: `${cancelled?.customerName || 'A customer'} cancelled a pending event request.`, type: 'booking_cancelled', bookingId: req.params.id });
    res.json({ message: 'Booking request cancelled.' });
  } catch (error) { next(error); }
});

router.patch('/:id/decision', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const decision = req.body.decision;
    if (!['confirmed', 'rejected'].includes(decision)) return res.status(400).json({ message: 'Decision must be confirmed or rejected.' });
    const note = String(req.body.note || (decision === 'confirmed' ? 'Booking confirmed by catering manager.' : 'Booking request declined.')).slice(0, 500);
    const result = await bookings().updateOne(
      { _id: req.params.id, managerId: req.user.id, status: 'pending' },
      { $set: { status: decision, updatedAt: new Date(), managerNote: note }, $push: { statusHistory: { status: decision, note, at: new Date() } } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: 'This request is no longer pending or does not belong to you.' });
    const updated = await bookings().findOne({ _id: req.params.id, managerId: req.user.id });
    await addNotification(updated?.customerId, { title: decision === 'confirmed' ? 'Your booking is confirmed' : 'Booking request update', message: decision === 'confirmed' ? `${updated?.managerName || 'Your catering partner'} accepted your event request. No payment is due until the service is completed.` : `${updated?.managerName || 'Your catering partner'} could not accept this event request.`, type: `booking_${decision}`, bookingId: req.params.id });
    res.json({ message: decision === 'confirmed' ? 'Booking confirmed. No payment is due yet.' : 'Booking request rejected.' });
  } catch (error) { next(error); }
});

router.patch('/:id/progress', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const allowed = { confirmed: 'preparation', preparation: 'in_progress', in_progress: 'completed' };
    const current = await bookings().findOne({ _id: req.params.id, managerId: req.user.id });
    if (!current) return res.status(404).json({ message: 'Booking not found.' });
    const nextStatus = allowed[current.status];
    if (!nextStatus || req.body.status !== nextStatus) return res.status(409).json({ message: 'Event progress must follow Confirmed → Preparation → In Progress → Completed.' });
    const note = String(req.body.note || `Event moved to ${nextStatus.replace('_', ' ')}.`).slice(0, 500);
    await bookings().updateOne({ _id: current._id }, { $set: { status: nextStatus, updatedAt: new Date(), ...(nextStatus === 'completed' ? { completedAt: new Date() } : {}) }, $push: { statusHistory: { status: nextStatus, note, at: new Date() } } });
    await addNotification(current.customerId, { title: nextStatus === 'completed' ? 'Your event is complete' : 'Event progress updated', message: nextStatus === 'completed' ? 'Your catering service is complete. The full payment option is now available in your booking details.' : `Your event has moved to ${nextStatus.replace('_', ' ')}.`, type: 'event_progress', bookingId: req.params.id });
    res.json({ message: nextStatus === 'completed' ? 'Event marked completed. Customer can now pay the full amount.' : `Event moved to ${nextStatus.replace('_', ' ')}.` });
  } catch (error) { next(error); }
});

export default router;
