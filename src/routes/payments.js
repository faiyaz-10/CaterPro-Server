import { Router } from 'express';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { db } from '../config/database.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { userIdFilter } from '../utils/user-query.js';
import { addNotification } from '../utils/notifications.js';

const router = Router();
const getGatewayRoot = () => (process.env.SSLCOMMERZ_SANDBOX === 'false'
  ? 'https://securepay.sslcommerz.com'
  : 'https://sandbox.sslcommerz.com');
const getApiRoot = () => `${(process.env.BETTER_AUTH_URL || 'http://localhost:5000').replace(/\/$/, '')}/api/payments`;
const getClientRoot = () => String(process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .find(Boolean) || 'http://localhost:3000';
const configured = () => Boolean(process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWORD?.trim());
const amountMatches = (expected, received) => Number.isFinite(Number(received)) && Math.abs(Number(expected) - Number(received)) < 0.01;

async function gatewayRequest(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(25_000) });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) throw new Error(`SSLCommerz request failed (${response.status}).`);
  return payload;
}

async function validateAtGateway(valId) {
  const url = new URL(`${getGatewayRoot()}/validator/api/validationserverAPI.php`);
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', process.env.SSLCOMMERZ_STORE_ID.trim());
  url.searchParams.set('store_passwd', process.env.SSLCOMMERZ_STORE_PASSWORD.trim());
  url.searchParams.set('format', 'json');
  url.searchParams.set('v', '1');
  return gatewayRequest(url);
}

async function updateFailedPayment(transactionId, gatewayStatus) {
  if (!transactionId) return;
  const tx = await db.collection('transactions').findOne({ transactionId });
  if (!tx || tx.status === 'paid' || tx.reviewRequired === true) return;
  await db.collection('transactions').updateOne(
    { _id: tx._id, status: { $in: ['pending', 'initiating'] }, reviewRequired: { $ne: true } },
    { $set: { status: 'failed', gatewayStatus: String(gatewayStatus || 'FAILED').slice(0, 30), updatedAt: new Date() } },
  );
  const bookingUpdate = await db.collection('bookings').updateOne(
    { _id: tx.bookingId, paymentStatus: { $ne: 'paid' } },
    { $set: { paymentStatus: 'failed', updatedAt: new Date() } },
  );
  if (bookingUpdate.modifiedCount) await addNotification(tx.customerId, { title: 'Payment was not completed', message: 'Your payment attempt did not complete. You can return to the completed booking and try again.', type: 'payment_failed', bookingId: tx.bookingId });
}

async function validateAndRecordPayment(notification) {
  const transactionId = String(notification?.tran_id || '').trim();
  const valId = String(notification?.val_id || '').trim();
  if (!transactionId || !valId) return { ok: false, reason: 'Missing transaction or validation ID.' };

  const tx = await db.collection('transactions').findOne({ transactionId });
  if (!tx) return { ok: false, reason: 'Unknown transaction.' };
  if (tx.status === 'paid') {
    await db.collection('bookings').updateOne(
      { _id: tx.bookingId, status: 'completed', paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'paid', paidAt: tx.paidAt || new Date(), paymentId: tx.transactionId, updatedAt: new Date() } },
    );
    return { ok: true, duplicate: true, bookingId: tx.bookingId };
  }
  if (!['pending', 'initiating'].includes(tx.status)) return { ok: false, reason: 'This transaction is no longer payable.' };

  // Prevent reusing an already-recorded SSLCommerz val_id on a different transaction.
  const valIdUsed = await db.collection('transactions').findOne({ valId, _id: { $ne: tx._id } });
  if (valIdUsed) return { ok: false, reason: 'This payment validation ID has already been used.' };

  // The gateway callback is not trusted. Validate the transaction server-to-server.
  const validation = await validateAtGateway(valId);
  if (!['VALID', 'VALIDATED'].includes(validation?.status)) {
    return { ok: false, reason: 'The payment gateway did not validate this transaction.' };
  }
  if (validation.store_id && String(validation.store_id).trim() !== process.env.SSLCOMMERZ_STORE_ID.trim()) {
    return { ok: false, reason: 'Gateway store ID does not match.' };
  }
  if (validation.tran_id !== tx.transactionId) return { ok: false, reason: 'Gateway transaction ID does not match.' };
  if (!amountMatches(tx.amount, validation.amount)) return { ok: false, reason: 'Gateway amount does not match the booking total.' };
  if (String(validation.currency_type || validation.currency || '').toUpperCase() !== 'BDT') return { ok: false, reason: 'Gateway currency does not match BDT.' };
  if (String(validation.risk_level) === '1') {
    await db.collection('transactions').updateOne({ _id: tx._id, status: { $in: ['pending', 'initiating'] } }, { $set: { reviewRequired: true, gatewayRiskLevel: 1, gatewayRiskTitle: validation.risk_title || 'High risk', updatedAt: new Date() } });
    return { ok: false, riskHold: true, bookingId: tx.bookingId, reason: 'The gateway marked this transaction as high risk. It has been held for manual review.' };
  }

  const booking = await db.collection('bookings').findOne({ _id: tx.bookingId, customerId: tx.customerId });
  if (!booking || booking.status !== 'completed' || !amountMatches(booking.totalAmount, tx.amount) || !amountMatches(booking.totalAmount, validation.amount)) {
    return { ok: false, reason: 'The booking is not eligible for this payment.' };
  }

  // Compare-and-set makes repeat IPN/callback delivery idempotent.
  let paid;
  try {
    paid = await db.collection('transactions').updateOne(
      { _id: tx._id, status: { $in: ['pending', 'initiating'] }, reviewRequired: { $ne: true } },
      { $set: {
        status: 'paid', paidAt: new Date(), updatedAt: new Date(), valId,
        bankTransactionId: validation.bank_tran_id || '', gatewayCardType: validation.card_type || '',
        gatewayStatus: validation.status,
      } },
    );
  } catch (error) {
    if (error?.code === 11000) return { ok: false, reason: 'This validation reference has already been recorded.' };
    throw error;
  }
  if (paid.modifiedCount) {
    const bookingUpdate = await db.collection('bookings').updateOne(
      { _id: tx.bookingId, status: 'completed', paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'paid', paidAt: new Date(), paymentId: tx.transactionId, updatedAt: new Date() } },
    );
    if (bookingUpdate.modifiedCount) {
      await addNotification(tx.customerId, { title: 'Payment received', message: `Your payment of ৳${Number(tx.amount).toLocaleString('en-BD')} has been verified. Thank you for choosing CaterPro.`, type: 'payment_success', bookingId: tx.bookingId });
      await addNotification(tx.managerId, { title: 'Customer payment received', message: `A customer payment of ৳${Number(tx.amount).toLocaleString('en-BD')} has been verified for a completed event.`, type: 'payment_success', bookingId: tx.bookingId });
    }
  }
  return { ok: Boolean(paid.modifiedCount), duplicate: !paid.modifiedCount, bookingId: tx.bookingId };
}

router.post('/checkout/:bookingId', authenticate, allowRoles('customer'), async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ message: 'SSLCommerz is not configured. Add your merchant store ID and password to server/.env.' });
    const booking = await db.collection('bookings').findOne({ _id: req.params.bookingId, customerId: req.user.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status !== 'completed') return res.status(409).json({ message: 'Payment is available only after the catering manager marks the event Completed.' });
    const customerPhone = String(req.user.phone || '').replace(/[\s().-]/g, '');
    if (!/^(?:\+?8801[3-9]\d{8}|01[3-9]\d{8})$/.test(customerPhone)) return res.status(400).json({ message: 'Add a valid Bangladesh mobile number in your profile before starting payment.' });
    if (['paid', 'refunded'].includes(booking.paymentStatus)) return res.status(409).json({ message: 'This booking already has a completed payment record.' });
    if (!Number.isFinite(Number(booking.totalAmount)) || Number(booking.totalAmount) < 10 || Number(booking.totalAmount) > 500_000) {
      return res.status(400).json({ message: 'SSLCommerz supports booking payments from ৳10 to ৳500,000 per transaction. Please contact the platform team for this booking amount.' });
    }

    const transactions = db.collection('transactions');
    let tx = await transactions.findOne({ bookingId: booking._id });
    if (tx?.status === 'paid' || tx?.status === 'refunded') return res.status(409).json({ message: 'This booking already has a completed payment record.' });
    if (tx?.reviewRequired === true) return res.status(409).json({ message: 'This payment is held for manual review. Please contact CaterPro support before retrying.' });
    if (tx?.status === 'pending' && tx.gatewayPageUrl) return res.json({ url: tx.gatewayPageUrl, transactionId: tx.transactionId });
    if (tx?.status === 'initiating') return res.status(409).json({ message: 'Your payment session is being prepared. Please try again in a moment.' });

    const transactionId = `CP${Date.now()}${randomBytes(3).toString('hex').toUpperCase()}`;
    if (tx) {
      const reserved = await transactions.updateOne(
        { _id: tx._id, status: 'failed', reviewRequired: { $ne: true } },
        { $set: {
          transactionId, amount: booking.totalAmount, currency: 'BDT', method: 'SSLCommerz', status: 'initiating',
          customerId: req.user.id, managerId: booking.managerId, updatedAt: new Date(), gatewayPageUrl: null,
        } },
      );
      if (!reserved.modifiedCount) return res.status(409).json({ message: 'A payment attempt is already active. Refresh the page and try again.' });
      tx = await transactions.findOne({ _id: tx._id });
    } else {
      tx = {
        _id: `${booking._id}-payment`, bookingId: booking._id, transactionId,
        customerId: req.user.id, managerId: booking.managerId, amount: booking.totalAmount,
        currency: 'BDT', method: 'SSLCommerz', status: 'initiating', createdAt: new Date(), updatedAt: new Date(),
      };
      try { await transactions.insertOne(tx); }
      catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'A payment attempt is already being prepared. Please try again shortly.' });
        throw error;
      }
    }

    const apiRoot = getApiRoot();
    const form = new URLSearchParams({
      store_id: process.env.SSLCOMMERZ_STORE_ID.trim(),
      store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD.trim(),
      total_amount: Number(booking.totalAmount).toFixed(2),
      currency: 'BDT',
      tran_id: transactionId,
      success_url: `${apiRoot}/success`,
      fail_url: `${apiRoot}/fail`,
      cancel_url: `${apiRoot}/cancel`,
      ipn_url: `${apiRoot}/ipn`,
      cus_name: String(req.user.name || 'CaterPro customer').slice(0, 50),
      cus_email: String(req.user.email || 'customer@example.com').slice(0, 50),
      cus_add1: String(req.user.address || booking.location || 'Bangladesh').slice(0, 50),
      cus_city: 'Chattogram',
      cus_postcode: '4000',
      cus_country: 'Bangladesh',
      cus_phone: customerPhone,
      product_name: String(booking.packageSnapshot?.name || 'Catering service').slice(0, 100),
      product_category: 'Catering service',
      product_profile: 'general',
      shipping_method: 'NO',
      num_of_item: '1',
      value_a: booking._id,
      value_b: req.user.id,
      value_c: booking.managerId,
    });

    let response;
    try {
      response = await gatewayRequest(`${getGatewayRoot()}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
      });
    } catch (gatewayError) {
      await transactions.updateOne({ _id: tx._id, status: 'initiating' }, { $set: { status: 'failed', gatewayStatus: 'SESSION_REQUEST_FAILED', updatedAt: new Date() } });
      await db.collection('bookings').updateOne({ _id: booking._id, paymentStatus: { $ne: 'paid' } }, { $set: { paymentStatus: 'failed', updatedAt: new Date() } });
      throw gatewayError;
    }
    const gatewayUrl = response?.GatewayPageURL;
    let parsedGateway;
    try { parsedGateway = new URL(gatewayUrl); } catch { parsedGateway = null; }
    if (response?.status !== 'SUCCESS' || !parsedGateway || !['sandbox.sslcommerz.com', 'securepay.sslcommerz.com'].includes(parsedGateway.hostname) || parsedGateway.protocol !== 'https:') {
      await transactions.updateOne({ _id: tx._id, status: 'initiating' }, { $set: { status: 'failed', gatewayStatus: String(response?.failedreason || response?.status || 'SESSION_FAILED').slice(0, 100), updatedAt: new Date() } });
      await db.collection('bookings').updateOne({ _id: booking._id, paymentStatus: { $ne: 'paid' } }, { $set: { paymentStatus: 'failed', updatedAt: new Date() } });
      return res.status(502).json({ message: response?.failedreason || 'SSLCommerz could not create a payment session. Please try again.' });
    }

    await transactions.updateOne({ _id: tx._id, status: 'initiating' }, { $set: {
      status: 'pending', gatewayPageUrl: gatewayUrl, gatewaySessionKey: response.sessionkey || '',
      gatewayStatus: 'SESSION_CREATED', updatedAt: new Date(),
    } });
    await db.collection('bookings').updateOne({ _id: booking._id, paymentStatus: { $ne: 'paid' } }, { $set: { paymentStatus: 'pending', updatedAt: new Date() } });
    res.json({ url: gatewayUrl, transactionId });
  } catch (error) {
    next(error);
  }
});

async function summarizeTransactions(query) {
  const [summary] = await db.collection('transactions').aggregate([
    { $match: query },
    { $group: { _id: null,
      totalReceived: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } },
      successfulTransactions: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
      pendingAmount: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } },
      pendingTransactions: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
      failedTransactions: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
      refundedAmount: { $sum: { $cond: [{ $eq: ['$status', 'refunded'] }, '$amount', 0] } },
    } },
  ]).toArray();
  if (!summary) return { totalReceived: 0, successfulTransactions: 0, pendingAmount: 0, pendingTransactions: 0, failedTransactions: 0, refundedAmount: 0 };
  const { _id, ...totals } = summary;
  return totals;
}

router.get('/mine', authenticate, async (req, res, next) => {
  try {
    const query = req.user.role === 'admin' ? {} : req.user.role === 'manager' ? { managerId: req.user.id } : { customerId: req.user.id };
    const [items, summary] = await Promise.all([
      db.collection('transactions').find(query).sort({ createdAt: -1 }).limit(200).toArray(),
      summarizeTransactions(query),
    ]);
    res.json({ items: items.map(({ _id, ...item }) => ({ id: String(_id), ...item })), summary });
  } catch (error) { next(error); }
});

router.get('/all', authenticate, allowRoles('admin'), async (req, res, next) => {
  try {
    const query = {};
    const [items, summary, awaitingBookings] = await Promise.all([
      db.collection('transactions').find(query).sort({ createdAt: -1 }).limit(500).toArray(),
      summarizeTransactions(query),
      db.collection('bookings').find({ status: 'completed', paymentStatus: { $ne: 'paid' } }).sort({ completedAt: -1 }).limit(20).toArray(),
    ]);
    const userIds = [...new Set(items.flatMap((item) => [item.customerId, item.managerId]).filter(Boolean))];
    const users = await Promise.all(userIds.map((id) => db.collection('user').findOne(userIdFilter(id), { projection: { name: 1, email: 1, businessName: 1 } })));
    const userMap = new Map(userIds.map((id, index) => [String(id), users[index]]));
    res.json({ items: items.map(({ _id, ...item }) => ({
      id: String(_id), ...item,
      customerName: userMap.get(String(item.customerId))?.name || 'Customer',
      customerEmail: userMap.get(String(item.customerId))?.email || '',
      managerName: userMap.get(String(item.managerId))?.businessName || userMap.get(String(item.managerId))?.name || 'Catering partner',
    })), summary, awaitingBookings: awaitingBookings.map(({ _id, ...row }) => ({ id: String(_id), ...row })) });
  } catch (error) { next(error); }
});

async function gatewayCallback(req, res, kind) {
  const clientRoot = getClientRoot();
  const transactionId = String(req.body?.tran_id || '').trim();
  if (kind === 'ipn') {
    const ipnStatus = String(req.body?.status || '').toUpperCase();
    try {
      if (['FAILED', 'CANCELLED', 'EXPIRED', 'UNATTEMPTED'].includes(ipnStatus)) {
        await updateFailedPayment(transactionId, ipnStatus);
        return res.status(200).send('Notification received.');
      }
      if (!['VALID', 'VALIDATED'].includes(ipnStatus)) return res.status(200).send('Notification received.');
      const result = await validateAndRecordPayment(req.body);
      if (!result.ok && !result.riskHold) return res.status(200).send(result.reason || 'Payment not verified.');
      return res.status(200).send(result.ok ? 'Payment verified.' : result.reason);
    } catch (error) {
      console.error('SSLCommerz IPN processing failed:', error);
      return res.status(502).send('Temporary validation failure.');
    }
  }

  let tx = null;
  try {
    tx = transactionId ? await db.collection('transactions').findOne({ transactionId }) : null;
    if (kind === 'success') {
      const result = await validateAndRecordPayment(req.body);
      const target = result.bookingId || tx?.bookingId;
      if (result.ok && target) return res.redirect(303, `${clientRoot}/dashboard/customer/bookings/${target}?payment=success`);
      if (result.riskHold && target) return res.redirect(303, `${clientRoot}/dashboard/customer/bookings/${target}?payment=review`);
      if (target) return res.redirect(303, `${clientRoot}/dashboard/customer/bookings/${target}?payment=failed`);
    } else if (tx) {
      await updateFailedPayment(transactionId, kind === 'cancel' ? 'CANCELLED' : 'FAILED');
    }
  } catch (error) {
    console.error(`SSLCommerz ${kind} callback processing failed:`, error);
  }

  const target = tx?.bookingId;
  if (target) return res.redirect(303, `${clientRoot}/dashboard/customer/bookings/${target}?payment=${kind === 'cancel' ? 'cancelled' : 'failed'}`);
  return res.redirect(303, `${clientRoot}/dashboard/customer/payments?payment=${kind === 'cancel' ? 'cancelled' : 'failed'}`);
}

const parseGatewayForm = express.urlencoded({ extended: false, limit: '32kb' });
router.post('/ipn', parseGatewayForm, (req, res) => gatewayCallback(req, res, 'ipn'));
router.post('/success', parseGatewayForm, (req, res) => gatewayCallback(req, res, 'success'));
router.post('/fail', parseGatewayForm, (req, res) => gatewayCallback(req, res, 'fail'));
router.post('/cancel', parseGatewayForm, (req, res) => gatewayCallback(req, res, 'cancel'));

export default router;
