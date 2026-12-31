import { createRemoteJWKSet, jwtVerify } from 'jose';
import { db } from '../config/database.js';
import { userIdFilter } from '../utils/user-query.js';

let cachedJwksUrl = '';
let cachedJwks = null;

function getJwks() {
  const authBase = (process.env.BETTER_AUTH_URL || 'http://localhost:5000').trim().replace(/\/$/, '');
  const jwksUrl = `${authBase}/api/auth/jwks`;
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

function asId(value) {
  if (!value) return '';
  return typeof value === 'string' ? value : String(value);
}

export async function authenticate(req, res, next) {
  try {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Please sign in to continue.' });

    const { payload } = await jwtVerify(token, getJwks(), { algorithms: ['EdDSA', 'ES256', 'RS256'] });
    const userId = asId(payload.sub || payload.id);
    if (!userId) return res.status(401).json({ message: 'Your session token is invalid.' });

    // Re-read role/active state so role changes and deactivation take effect immediately.
    const user = await db.collection('user').findOne(userIdFilter(userId));
    if (!user || user.isActive === false) return res.status(401).json({ message: 'This account is unavailable. Please contact support.' });

    req.user = {
      id: asId(user._id || user.id || userId),
      name: user.name || payload.name || 'CaterPro member',
      email: user.email || payload.email || '',
      image: user.image || null,
      role: user.role || 'customer',
      phone: user.phone || '',
      address: user.address || '',
      businessName: user.businessName || '',
      businessDescription: user.businessDescription || '',
      businessImage: user.businessImage || '',
    };
    next();
  } catch (error) {
    if (error?.code === 'ERR_JWT_EXPIRED') return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
    return res.status(401).json({ message: 'Authentication failed. Please sign in again.' });
  }
}

export function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    next();
  };
}
