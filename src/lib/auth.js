import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { jwt } from 'better-auth/plugins';
import { db } from '../config/database.js';

const clientUrl = (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '');
const authBaseUrl = (process.env.BETTER_AUTH_URL || 'http://localhost:5000').replace(/\/$/, '');
const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();

const trustedOrigins = [...new Set([
  clientUrl,
  'http://localhost:3000',
].filter(Boolean))];

export const auth = betterAuth({
  appName: 'CaterPro',
  baseURL: authBaseUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins,
  database: mongodbAdapter(db),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  socialProviders: googleClientId && googleClientSecret ? {
    google: {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
    },
  } : {},
  user: {
    additionalFields: {
      role: { type: 'string', required: false, defaultValue: 'customer', input: false },
      isActive: { type: 'boolean', required: false, defaultValue: true, input: false },
      phone: { type: 'string', required: false, input: false },
      address: { type: 'string', required: false, input: false },
      businessName: { type: 'string', required: false, input: false },
      businessDescription: { type: 'string', required: false, input: false },
      businessImage: { type: 'string', required: false, input: false },
    },
  },
  plugins: [jwt()],
  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
});
