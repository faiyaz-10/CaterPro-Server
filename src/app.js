import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './lib/auth.js';
import { ensureIndexes } from './config/database.js';
import { notFound, errorHandler } from './middleware/errors.js';
import packageRoutes from './routes/packages.js';
import bookingRoutes from './routes/bookings.js';
import paymentRoutes from './routes/payments.js';
import categoryRoutes from './routes/categories.js';
import dashboardRoutes from './routes/dashboard.js';
import userRoutes from './routes/users.js';
import assistantRoutes from './routes/assistant.js';
import contactRoutes from './routes/contact.js';
import reviewRoutes from './routes/reviews.js';
import notificationRoutes from './routes/notifications.js';

if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
  throw new Error('BETTER_AUTH_SECRET must be configured with at least 32 characters.');
}

function getAllowedOrigins() {
  const configured = String(process.env.CLIENT_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://localhost:3000');
  }
  return [...new Set(configured)];
}

const gatewayCallbackPaths = new Set([
  '/api/payments/success',
  '/api/payments/fail',
  '/api/payments/cancel',
  '/api/payments/ipn',
]);

const corsMiddleware = cors({
  origin: (origin, callback) => {
    const allowedOrigins = getAllowedOrigins();
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS.');
    error.statusCode = 403;
    return callback(error);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

const authNodeHandler = toNodeHandler(auth);

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// SSLCommerz redirects browsers via cross-site POST forms from sandbox/securepay.sslcommerz.com.
// Skip credentialed CORS origin enforcement solely on those server-verified callback paths.
// Keep CORS before DB initialization so OPTIONS preflights answer immediately and DB errors retain CORS headers.
app.use((req, res, next) => {
  if (req.method === 'POST' && gatewayCallbackPaths.has(req.path)) return next();
  return corsMiddleware(req, res, next);
});

// Ensure MongoDB connection and indexes exist on serverless cold starts (cached per warm instance).
app.use(async (req, res, next) => {
  if (req.path === '/api/health' || req.method === 'OPTIONS') return next();
  try {
    await ensureIndexes();
    next();
  } catch (error) {
    next(error);
  }
});

// Better Auth must own the request stream before Express body parsing.
app.all('/api/auth/*', authNodeHandler);
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));

app.get('/api/health', async (req, res, next) => {
  try {
    await ensureIndexes();
    res.json({
      status: 'ok',
      service: 'CaterPro API',
      env: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});
app.use('/api/packages', packageRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
