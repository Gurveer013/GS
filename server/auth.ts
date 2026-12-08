import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Role, UserAccount } from '../src/shared/types.ts';
import { getDbState, type StoredUser } from './store.ts';

const envSecret = process.env.SESSION_SECRET?.trim() || '';
const SESSION_SECRET =
  envSecret.length >= 16
    ? envSecret
    : crypto.randomBytes(32).toString('hex');

if (process.env.NODE_ENV === 'production' && envSecret.length < 16) {
  console.warn(
    '[security] SESSION_SECRET environment variable is not set (>=16 chars). Using an ephemeral in-memory signing key; active sessions will reset across restarts.'
  );
}

export const SESSION_COOKIE_NAME = 'pizpredict_session';

export function timingSafeHexMatch(hexA: string, hexB: string): boolean {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: string;
  businessId: string;
  role: Role;
  isDemoSession?: boolean;
  demoFullName?: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
  currentUser?: UserAccount;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must contain at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must contain at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least one number.';
  }
  return null;
}

export function validateEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function generateTemporaryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const pick = (chars: string) => chars[crypto.randomInt(0, chars.length)];
  const raw = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
    ...Array.from({ length: 5 }, () => pick(upper + lower + digits)),
  ];
  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = raw.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [raw[i], raw[j]] = [raw[j], raw[i]];
  }
  return raw.join('');
}

export function generateSystemLoginIdentifier(fullName: string, role: Role, businessName: string): string {
  const slugName = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 18) || role;
  const slugBiz = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12) || 'workspace';
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${slugName}.${role}.${suffix}@${slugBiz}.pizpredict.local`;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !payload.exp ||
      payload.exp < Math.floor(Date.now() / 1000) ||
      typeof payload.userId !== 'string' ||
      !payload.userId ||
      typeof payload.businessId !== 'string' ||
      !payload.businessId ||
      (payload.role !== 'owner' && payload.role !== 'manager' && payload.role !== 'employee')
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    businessId: u.businessId,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    active: u.active,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, token: string, remember: boolean) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    remember ? `Max-Age=${60 * 60 * 24 * 7}` : '',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function resolveAuthSession(req: Request): {
  auth?: SessionPayload;
  currentUser?: UserAccount;
  viaCookie: boolean;
  error?: string;
} {
  let token: string | undefined;
  let viaCookie = false;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      viaCookie = true;
    }
  }

  if (!token) {
    return { viaCookie, error: 'Authentication required. Please log in.' };
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return { viaCookie, error: 'Session expired or invalid. Please log in again.' };
  }

  if (payload.isDemoSession) {
    return {
      viaCookie,
      auth: payload,
      currentUser: {
        id: payload.userId,
        businessId: payload.businessId,
        fullName: payload.demoFullName || payload.role.toUpperCase(),
        email: `${payload.role}@urbancart.pizpredict.local`,
        role: payload.role,
        active: true,
        mustChangePassword: false,
        createdAt: new Date().toISOString(),
      },
    };
  }

  const user = getDbState().users.find((u) => u.id === payload.userId && u.businessId === payload.businessId);
  if (!user || !user.active) {
    return { viaCookie, error: 'Account inactive or not found.' };
  }

  return {
    viaCookie,
    auth: payload,
    currentUser: sanitizeUser(user),
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const resolved = resolveAuthSession(req);
  if (!resolved.currentUser || !resolved.auth) {
    return res.status(401).json({ error: resolved.error || 'Authentication required. Please log in.' });
  }

  // CSRF Origin / custom-header check for cookie-authenticated mutations
  if (resolved.viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host) as string | undefined;
    const hasCustomHeader = req.headers['x-requested-with'] === 'PIZPREDICT';
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host && !hasCustomHeader) {
          return res.status(403).json({ error: 'Cross-origin request rejected.' });
        }
      } catch {
        if (!hasCustomHeader) return res.status(403).json({ error: 'Invalid origin.' });
      }
    } else if (!hasCustomHeader) {
      return res.status(403).json({ error: 'Missing request verification header.' });
    }
  }

  req.auth = resolved.auth;
  req.currentUser = resolved.currentUser;
  return next();
}

export function requireRole(allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.currentUser.role)) {
      return res.status(403).json({
        error: `Access denied. Your role (${req.currentUser.role}) does not have permission for this resource.`,
      });
    }
    if (req.currentUser.mustChangePassword && !req.path.includes('change-password') && !req.path.includes('logout')) {
      return res.status(403).json({
        error: 'Password update required before accessing business data.',
        code: 'MUST_CHANGE_PASSWORD',
      });
    }
    return next();
  };
}
