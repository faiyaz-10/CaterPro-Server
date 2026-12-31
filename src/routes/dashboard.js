import { Router } from 'express';
import { db } from '../config/database.js';
import { authenticate, allowRoles } from '../middleware/auth.js';

const router = Router();

router.get('/customer', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    const [statusCounts, paid, recent] = await Promise.all([
      db.collection('bookings').aggregate([
        { $match: { customerId: req.user.id } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).toArray(),
      db.collection('transactions').aggregate([
        { $match: { customerId: req.user.id, status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]).toArray(),
      db.collection('bookings').find({ customerId: req.user.id }).sort({ createdAt: -1 }).limit(5).toArray(),
    ]);
    const counts = Object.fromEntries(statusCounts.map((x) => [x._id, x.count]));
    res.json({ stats: {
      totalBookings: Object.values(counts).reduce((a, b) => a + b, 0),
      pendingRequests: counts.pending || 0, confirmedBookings: counts.confirmed || 0,
      completedEvents: counts.completed || 0, totalPaid: paid[0]?.total || 0,
    }, recent: recent.map(({ _id, ...row }) => ({ id: String(_id), ...row })) });
  } catch (error) { next(error); }
});

router.get('/manager', authenticate, allowRoles('manager'), async (req, res, next) => {
  try {
    const match = { managerId: req.user.id };
    const [bookingStats, revenue, grossRevenue, monthly, popular, awaiting, awaitingCount] = await Promise.all([
      db.collection('bookings').aggregate([
        { $match: match },
        { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$totalAmount' } } },
      ]).toArray(),
      db.collection('transactions').aggregate([
        { $match: { managerId: req.user.id, status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amount' }, transactions: { $sum: 1 } } },
      ]).toArray(),
      db.collection('bookings').aggregate([
        { $match: { managerId: req.user.id, status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]).toArray(),
      db.collection('transactions').aggregate([
        { $match: { managerId: req.user.id, status: 'paid', paidAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } }, revenue: { $sum: '$amount' } } },
        { $sort: { _id: 1 } },
      ]).toArray(),
      db.collection('bookings').aggregate([
        { $match: match }, { $group: { _id: '$packageId', name: { $first: '$packageSnapshot.name' }, count: { $sum: 1 } } },
        { $sort: { count: -1 } }, { $limit: 5 },
      ]).toArray(),
      db.collection('bookings').find({ ...match, status: 'completed', paymentStatus: { $ne: 'paid' } }).sort({ completedAt: -1 }).limit(10).toArray(),
      db.collection('bookings').countDocuments({ ...match, status: 'completed', paymentStatus: { $ne: 'paid' } }),
    ]);
    const counts = Object.fromEntries(bookingStats.map((x) => [x._id, x.count]));
    const totalPackages = await db.collection('packages').countDocuments({ managerId: req.user.id });
    res.json({ stats: {
      totalPackages, totalRequests: Object.values(counts).reduce((a, b) => a + b, 0),
      confirmedBookings: counts.confirmed || 0, completedEvents: counts.completed || 0,
      totalRevenue: grossRevenue[0]?.total || 0, totalRevenueReceived: revenue[0]?.total || 0,
      successfulTransactions: revenue[0]?.transactions || 0,
      completedAwaitingPayment: awaitingCount,
    }, monthlyRevenue: monthly.map((x) => ({ month: x._id, revenue: x.revenue })), popularPackages: popular, awaitingPayment: awaiting.map(({ _id, ...x }) => ({ id: String(_id), ...x })) });
  } catch (error) { next(error); }
});

router.get('/admin', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const [roles, packageCount, bookingCount, completedCount, revenue, monthlyRevenue, popularPackages, statusDistribution, awaitingPayment, awaitingPaymentCount] = await Promise.all([
      db.collection('user').aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]).toArray(),
      db.collection('packages').countDocuments({}),
      db.collection('bookings').countDocuments({}),
      db.collection('bookings').countDocuments({ status: 'completed' }),
      db.collection('transactions').aggregate([{ $match: { status: 'paid' } }, { $group: { _id: null, total: { $sum: '$amount' }, transactions: { $sum: 1 } } }]).toArray(),
      db.collection('transactions').aggregate([
        { $match: { status: 'paid', paidAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } }, revenue: { $sum: '$amount' } } }, { $sort: { _id: 1 } },
      ]).toArray(),
      db.collection('bookings').aggregate([
        { $group: { _id: '$packageId', name: { $first: '$packageSnapshot.name' }, bookings: { $sum: 1 } } },
        { $sort: { bookings: -1 } }, { $limit: 5 },
      ]).toArray(),
      db.collection('bookings').aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { count: -1 } }]).toArray(),
      db.collection('bookings').find({ status: 'completed', paymentStatus: { $ne: 'paid' } }).sort({ completedAt: -1 }).limit(10).toArray(),
      db.collection('bookings').countDocuments({ status: 'completed', paymentStatus: { $ne: 'paid' } }),
    ]);
    const roleCounts = Object.fromEntries(roles.map((x) => [x._id, x.count]));
    res.json({ stats: {
      totalCustomers: roleCounts.customer || 0, totalManagers: roleCounts.manager || 0,
      totalPackages: packageCount, totalBookings: bookingCount,
      completedEvents: completedCount, totalRevenueReceived: revenue[0]?.total || 0,
      completedAwaitingPayment: awaitingPaymentCount,
    }, monthlyRevenue: monthlyRevenue.map((x) => ({ month: x._id, revenue: x.revenue })), popularPackages, statusDistribution, awaitingPayment: awaitingPayment.map(({ _id, ...row }) => ({ id: String(_id), ...row })) });
  } catch (error) { next(error); }
});

export default router;
