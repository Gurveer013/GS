import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  generateSystemLoginIdentifier,
  generateTemporaryPassword,
  hashPassword,
  requireAuth,
  requireRole,
  resolveAuthSession,
  sanitizeUser,
  setSessionCookie,
  signSessionToken,
  timingSafeHexMatch,
  validateEmailFormat,
  validatePasswordStrength,
  verifyPassword,
} from './server/auth.ts';
import {
  addAuditRecord,
  addMarketingCampaign,
  createBusinessWithSampleOrEmpty,
  ensureDemoBusiness,
  flushDbSync,
  generateId,
  getAudits,
  getBusinessDataset,
  getBusinessVersion,
  getDbState,
  saveDb,
  type StoredUser,
  updateGstConfig,
  upsertActionItem,
  upsertProductSync,
} from './server/store.ts';
import { askBusinessAssistant } from './server/ai.ts';
import { buildAnalyticsSnapshot } from './src/shared/analyticsEngine.ts';
import {
  type ColumnMapping,
  detectColumnMappings,
  parseCsvText,
} from './src/shared/dataProcessor.ts';
import { createEmptyDataset, createSampleDataset } from './src/shared/sampleDataset.ts';
import type { AnalyticsSnapshot, BusinessDataset, CurrencyCode, Role } from './src/shared/types.ts';
import {
  applyQuickLedgerToDataset,
  commitUploadBatchToDataset,
  MAX_UPLOAD_ROWS,
  redactDatasetForRole,
  validateCampaignPayload,
  validateGstConfigPatch,
} from './src/shared/workspaceService.ts';

export const app = express();
const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Security headers (iFrame-compatible: no X-Frame-Options)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Origin / CORS allowlist & noindex hygiene for /api endpoints
function parseAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const candidates = [process.env.APP_URL || '', ...(process.env.ALLOWED_ORIGINS || '').split(',')];
  for (const raw of candidates) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      allowed.add(new URL(trimmed).origin);
    } catch {
      // ignore malformed origin entry
    }
  }
  return allowed;
}

app.use('/api', (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin) {
    const host = typeof req.headers.host === 'string' ? req.headers.host : '';
    let sameHost = false;
    try {
      sameHost = host !== '' && new URL(origin).host === host;
    } catch {
      sameHost = false;
    }
    const allowedOrigins = parseAllowedOrigins();
    const isAllowed = sameHost || allowedOrigins.has(origin);

    if (!isAllowed) {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        return res.status(403).json({ error: 'Cross-origin request denied.' });
      }
      if (req.method === 'OPTIONS') {
        return res.status(403).end();
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
  }
  return next();
});

// Sliding-window rate limiters for auth, upload, and AI routes
const authAttempts = new Map<string, number[]>();
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 25;

const apiAttempts = new Map<string, number[]>();
const API_WINDOW_MS = 5 * 60 * 1000;
const API_MAX_ATTEMPTS = 80;

export function resetAuthRateLimitForTests() {
  authAttempts.clear();
  apiAttempts.clear();
}

function createRateLimiter(bucket: Map<string, number[]>, windowMs: number, maxAttempts: number, message: string) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const recent = (bucket.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxAttempts) {
      return res.status(429).json({ error: message });
    }
    recent.push(now);
    bucket.set(key, recent);
    if (bucket.size > 5000) {
      bucket.clear();
    }
    return next();
  };
}

const authRateLimiter = createRateLimiter(
  authAttempts,
  AUTH_WINDOW_MS,
  AUTH_MAX_ATTEMPTS,
  'Too many authentication attempts. Please wait a few minutes and try again.'
);

const apiRateLimiter = createRateLimiter(
  apiAttempts,
  API_WINDOW_MS,
  API_MAX_ATTEMPTS,
  'Too many requests. Please slow down and try again shortly.'
);

// Per-(businessId, role, version) snapshot cache to avoid recomputing analytics on read routes
const snapshotCache = new Map<string, { version: number; scoped: BusinessDataset; snapshot: AnalyticsSnapshot }>();

function getScopedAnalytics(
  rawDs: BusinessDataset,
  role: Role
): { scoped: BusinessDataset; snapshot: AnalyticsSnapshot } {
  const version = getBusinessVersion(rawDs.business.id);
  const cacheKey = `${rawDs.business.id}:${role}`;
  const cached = snapshotCache.get(cacheKey);
  if (cached && cached.version === version) {
    return { scoped: cached.scoped, snapshot: cached.snapshot };
  }
  const scoped = redactDatasetForRole(rawDs, role);
  const snapshot = buildAnalyticsSnapshot(scoped);
  if (snapshotCache.size > 200) {
    snapshotCache.clear();
  }
  snapshotCache.set(cacheKey, { version, scoped, snapshot });
  return { scoped, snapshot };
}

// Compress API JSON responses > 1 KB to cut payload transfer time by ~8-10x
app.use('/api', (req, res, next) => {
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEnc)) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      const raw = JSON.stringify(body);
      if (!raw || raw.length < 1024 || res.headersSent) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(raw, 'utf8'));
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(compressed);
    } catch {
      if (!res.headersSent) {
        return origJson(body);
      }
      return res;
    }
  }) as typeof res.json;
  next();
});

// ---------------- AUTHENTICATION & PASSWORD ROUTES ----------------

app.post('/api/auth/signup', authRateLimiter, async (req, res) => {
  const { fullName, businessName, email, password, confirmPassword, category, loadSample } = req.body || {};

  if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (!businessName || typeof businessName !== 'string' || businessName.trim().length < 2) {
    return res.status(400).json({ error: 'Business name must be at least 2 characters.' });
  }
  if (!email || typeof email !== 'string' || !validateEmailFormat(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) {
    return res.status(400).json({ error: pwErr });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const db = getDbState();
  if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email address already exists.' });
  }

  const businessId = generateId('biz');
  const userId = generateId('usr');
  const now = new Date().toISOString();

  createBusinessWithSampleOrEmpty(
    businessId,
    businessName.trim(),
    typeof category === 'string' && category.trim() ? category.trim() : 'Retail',
    Boolean(loadSample)
  );

  const newUser: StoredUser = {
    id: userId,
    businessId,
    fullName: fullName.trim(),
    email: normalizedEmail,
    role: 'owner',
    passwordHash: hashPassword(password),
    active: true,
    mustChangePassword: false,
    createdAt: now,
    lastLoginAt: now,
  };
  db.users.push(newUser);
  addAuditRecord(businessId, { id: userId, fullName: newUser.fullName, role: 'owner' }, 'OWNER_SIGNUP', businessName.trim(), 'Registered business workspace.');
  await saveDb(businessId);

  const token = signSessionToken({ userId, businessId, role: 'owner' });
  setSessionCookie(req, res, token, true);
  return res.status(201).json({
    token,
    user: sanitizeUser(newUser),
    business: getBusinessDataset(businessId)?.business,
  });
});

app.post('/api/auth/login', authRateLimiter, async (req, res) => {
  const { email, password, remember } = req.body || {};
  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email/login ID and password are required.' });
  }

  const normalized = email.trim().toLowerCase();
  const db = getDbState();
  const user = db.users.find((u) => u.email.toLowerCase() === normalized);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid login credentials.' });
  }
  if (!user.active) {
    return res.status(403).json({ error: 'This account has been deactivated by the business Owner.' });
  }

  user.lastLoginAt = new Date().toISOString();
  await saveDb();

  const token = signSessionToken({ userId: user.id, businessId: user.businessId, role: user.role });
  if (remember) {
    setSessionCookie(req, res, token, true);
  }

  return res.json({
    token,
    user: sanitizeUser(user),
    business: getBusinessDataset(user.businessId)?.business,
  });
});

app.post('/api/auth/demo-session', apiRateLimiter, async (req, res) => {
  const requestedRole: Role =
    req.body?.role === 'manager' || req.body?.role === 'employee' ? req.body.role : 'owner';
  const demoBusinessId = 'demo-urbancart-retail';
  const ds = ensureDemoBusiness(demoBusinessId);
  await saveDb();

  const roleLabels: Record<Role, string> = {
    owner: 'Business Owner (UrbanCart)',
    manager: 'Store Manager',
    employee: 'Inventory Associate',
  };

  const token = signSessionToken({
    userId: `demo-${requestedRole}`,
    businessId: demoBusinessId,
    role: requestedRole,
    isDemoSession: true,
    demoFullName: roleLabels[requestedRole],
  });
  setSessionCookie(req, res, token, true);

  const { scoped: scopedDataset, snapshot } = getScopedAnalytics(ds, requestedRole);

  return res.json({
    token,
    user: {
      id: `demo-${requestedRole}`,
      businessId: demoBusinessId,
      fullName: roleLabels[requestedRole],
      email: `${requestedRole}@urbancart.pizpredict.local`,
      role: requestedRole,
      active: true,
      mustChangePassword: false,
      createdAt: ds.business.createdAt,
    },
    business: ds.business,
    dataset: scopedDataset,
    snapshot,
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

app.get('/api/auth/session', (req, res) => {
  const resolved = resolveAuthSession(req);
  if (!resolved.currentUser) {
    return res.json({ authenticated: false, user: null, business: null });
  }
  const ds = getBusinessDataset(resolved.currentUser.businessId);
  const includeWorkspace = req.query.includeWorkspace === '1' && ds && !resolved.currentUser.mustChangePassword;
  const cached = includeWorkspace && ds ? getScopedAnalytics(ds, resolved.currentUser.role) : undefined;
  return res.json({
    authenticated: true,
    user: resolved.currentUser,
    business: ds?.business || null,
    ...(cached ? { dataset: cached.scoped, snapshot: cached.snapshot } : {}),
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const ds = getBusinessDataset(req.currentUser!.businessId);
  return res.json({
    user: req.currentUser,
    business: ds?.business || null,
  });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (req.auth?.isDemoSession) {
    return res.status(400).json({ error: 'Demo workspace accounts do not use persistent passwords.' });
  }
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (!newPassword || newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New passwords do not match.' });
  }
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const user = getDbState().users.find((u) => u.id === req.currentUser!.id);
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  if (!user.mustChangePassword) {
    if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
  }

  user.passwordHash = hashPassword(newPassword);
  user.mustChangePassword = false;
  addAuditRecord(user.businessId, { id: user.id, fullName: user.fullName, role: user.role }, 'PASSWORD_CHANGED', user.email, 'Updated account password.');
  await saveDb();

  return res.json({ ok: true, user: sanitizeUser(user) });
});

app.post('/api/auth/forgot-password', authRateLimiter, async (req, res) => {
  const { email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Please enter your account email or login ID.' });
  }
  const normalized = email.trim().toLowerCase();
  const user = getDbState().users.find((u) => u.email.toLowerCase() === normalized);
  const genericResponse = {
    ok: true,
    deliveryMode: 'application-credential-notice',
    message:
      'If a matching registered account exists, a 15-minute recovery request has been logged. Contact your business owner or configure external mail delivery to issue recovery codes.',
  };
  if (!user) {
    return res.json(genericResponse);
  }

  const resetCode = crypto.randomBytes(6).toString('hex').toUpperCase();
  user.resetTokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
  user.resetTokenExpiresAt = Date.now() + 15 * 60 * 1000;
  user.resetAttempts = 0;
  await saveDb();

  return res.json(genericResponse);
});

app.post('/api/auth/reset-password', authRateLimiter, async (req, res) => {
  const { email, recoveryCode, newPassword, confirmPassword } = req.body || {};
  if (!email || !recoveryCode || !newPassword) {
    return res.status(400).json({ error: 'Email, recovery code, and new password are required.' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const normalized = String(email).trim().toLowerCase();
  const user = getDbState().users.find((u) => u.email.toLowerCase() === normalized);
  if (!user || !user.resetTokenHash || !user.resetTokenExpiresAt) {
    return res.status(400).json({ error: 'Invalid or expired recovery code.' });
  }
  if ((user.resetAttempts || 0) >= 5) {
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    user.resetAttempts = undefined;
    await saveDb();
    return res.status(429).json({ error: 'Too many invalid recovery attempts. Request a new recovery code.' });
  }
  if (Date.now() > user.resetTokenExpiresAt) {
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    user.resetAttempts = undefined;
    await saveDb();
    return res.status(400).json({ error: 'Recovery code has expired. Request a new code.' });
  }
  const candidateHash = crypto.createHash('sha256').update(String(recoveryCode).trim().toUpperCase()).digest('hex');
  if (!timingSafeHexMatch(candidateHash, user.resetTokenHash)) {
    user.resetAttempts = (user.resetAttempts || 0) + 1;
    await saveDb();
    return res.status(400).json({ error: 'Invalid recovery code.' });
  }

  user.passwordHash = hashPassword(newPassword);
  user.mustChangePassword = false;
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  user.resetAttempts = undefined;
  await saveDb();

  return res.json({ ok: true, message: 'Password reset successfully. You can now log in.' });
});

// ---------------- USER MANAGEMENT & RBAC (OWNER ONLY) ----------------

app.get('/api/users', requireAuth, requireRole(['owner']), (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const users = getDbState()
    .users.filter((u) => u.businessId === bizId)
    .map(sanitizeUser);
  return res.json({ users });
});

app.post('/api/users', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business workspace not found.' });

  const { fullName, email, role } = req.body || {};
  if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
  }
  if (role !== 'manager' && role !== 'employee') {
    return res.status(400).json({ error: 'Role must be either manager or employee.' });
  }

  let loginIdentifier = '';
  let autoGeneratedLogin = false;
  if (email && typeof email === 'string' && email.trim().length > 0) {
    if (!validateEmailFormat(email)) {
      return res.status(400).json({ error: 'Provided email address format is invalid.' });
    }
    loginIdentifier = email.trim().toLowerCase();
  } else {
    loginIdentifier = generateSystemLoginIdentifier(fullName.trim(), role, ds.business.name);
    autoGeneratedLogin = true;
  }

  const db = getDbState();
  if (db.users.some((u) => u.email.toLowerCase() === loginIdentifier)) {
    return res.status(409).json({ error: 'An account with this login identifier already exists.' });
  }

  const temporaryPassword = generateTemporaryPassword();
  const userId = generateId('usr');
  const now = new Date().toISOString();

  const newUser: StoredUser = {
    id: userId,
    businessId: bizId,
    fullName: fullName.trim(),
    email: loginIdentifier,
    role,
    passwordHash: hashPassword(temporaryPassword),
    active: true,
    mustChangePassword: true,
    createdAt: now,
  };
  db.users.push(newUser);
  addAuditRecord(
    bizId,
    req.currentUser!,
    'USER_CREATED',
    loginIdentifier,
    `Created ${role} account for ${fullName.trim()} (temporary password issued).`
  );
  await saveDb();

  return res.status(201).json({
    user: sanitizeUser(newUser),
    issuedCredentials: {
      loginIdentifier,
      temporaryPassword,
      autoGeneratedLogin,
      mustChangePassword: true,
      notice:
        'Application login credentials generated securely. Copy and share these once — the password is not stored in plain text and cannot be viewed again.',
    },
  });
});

app.patch('/api/users/:id', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const user = getDbState().users.find((u) => u.id === req.params.id && u.businessId === bizId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (user.role === 'owner' && req.body?.active === false) {
    return res.status(400).json({ error: 'Cannot deactivate the primary Owner account.' });
  }

  const { role, active, resetTemporaryPassword } = req.body || {};
  if (role && (role === 'manager' || role === 'employee') && user.role !== 'owner') {
    user.role = role;
  }
  if (typeof active === 'boolean' && user.role !== 'owner') {
    user.active = active;
  }

  let issuedCredentials: { loginIdentifier: string; temporaryPassword: string } | undefined;
  if (resetTemporaryPassword) {
    const tempPw = generateTemporaryPassword();
    user.passwordHash = hashPassword(tempPw);
    user.mustChangePassword = true;
    issuedCredentials = { loginIdentifier: user.email, temporaryPassword: tempPw };
  }

  addAuditRecord(
    bizId,
    req.currentUser!,
    'USER_UPDATED',
    user.email,
    `Updated user settings (role=${user.role}, active=${user.active}${resetTemporaryPassword ? ', reset temp password' : ''}).`
  );
  await saveDb();

  return res.json({ user: sanitizeUser(user), issuedCredentials });
});

// ---------------- WORKSPACE BOOTSTRAP & SETTINGS ----------------

app.get('/api/workspace/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
  const role = req.currentUser!.role;
  const bizId = req.currentUser!.businessId;
  const rawDs = getBusinessDataset(bizId);
  if (!rawDs) return res.status(404).json({ error: 'Business workspace not found.' });

  const { scoped: scopedDataset, snapshot } = getScopedAnalytics(rawDs, role);

  return res.json({
    user: req.currentUser,
    dataset: scopedDataset,
    snapshot,
  });
});

app.post('/api/workspace/load-sample', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const current = getBusinessDataset(bizId);
  const sample = createSampleDataset(bizId, current?.business.name || 'UrbanCart Retail Mart');
  if (current) {
    sample.business.id = current.business.id;
    sample.business.name = current.business.name;
    sample.business.currency = current.business.currency;
  }
  getDbState().businesses[bizId] = sample;
  addAuditRecord(bizId, req.currentUser!, 'SAMPLE_DATA_LOADED', sample.business.name, 'Loaded 14-month sample retail dataset.');
  await saveDb(bizId);

  return res.json({
    dataset: sample,
    snapshot: getScopedAnalytics(sample, 'owner').snapshot,
  });
});

app.post('/api/workspace/clear', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const current = getBusinessDataset(bizId);
  const empty = createEmptyDataset(
    bizId,
    current?.business.name.replace(/\s*\(Sample\)$/i, '') || 'My Retail Business',
    current?.business.category || 'Retail'
  );
  if (current) {
    empty.business.id = current.business.id;
    empty.business.currency = current.business.currency;
    empty.gstConfig = current.gstConfig;
  }
  getDbState().businesses[bizId] = empty;
  addAuditRecord(bizId, req.currentUser!, 'WORKSPACE_CLEARED', empty.business.name, 'Cleared existing data to start with custom entries.');
  await saveDb(bizId);

  return res.json({
    dataset: empty,
    snapshot: getScopedAnalytics(empty, 'owner').snapshot,
  });
});

app.patch('/api/workspace/settings', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const { businessName, category, currency } = req.body || {};
  if (typeof businessName === 'string' && businessName.trim().length >= 2) {
    ds.business.name = businessName.trim().slice(0, 100);
  }
  if (typeof category === 'string' && category.trim().length >= 2) {
    ds.business.category = category.trim().slice(0, 60);
  }
  if (currency && ['INR', 'USD', 'EUR', 'GBP'].includes(currency)) {
    ds.business.currency = currency as CurrencyCode;
  }

  addAuditRecord(bizId, req.currentUser!, 'BUSINESS_SETTINGS_UPDATED', ds.business.name, `Currency=${ds.business.currency}, Category=${ds.business.category}`);
  await saveDb(bizId);

  return res.json({ business: ds.business, snapshot: getScopedAnalytics(ds, 'owner').snapshot });
});

app.get('/api/audit', requireAuth, requireRole(['owner']), (req: AuthenticatedRequest, res) => {
  return res.json({ audits: getAudits(req.currentUser!.businessId) });
});

// ---------------- UPLOAD DATA & QUICK BUSINESS LEDGER ----------------

app.post('/api/upload/parse', apiRateLimiter, requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const { filename, fileType, contentBase64, textContent } = req.body || {};
  if (!filename || typeof filename !== 'string') {
    return res.status(400).json({ error: 'Filename is required.' });
  }

  const lowerName = path.basename(filename).toLowerCase();
  const decodedBytes =
    typeof textContent === 'string'
      ? Buffer.byteLength(textContent, 'utf8')
      : Buffer.from(String(contentBase64 || ''), 'base64').byteLength;

  if (decodedBytes > MAX_UPLOAD_BYTES) {
    return res.status(400).json({ error: 'Uploaded file exceeds the 8 MB safety limit.' });
  }

  try {
    let headers: string[] = [];
    let rawRows: Record<string, string>[] = [];

    if (lowerName.endsWith('.csv') || (!lowerName.includes('.') && fileType === 'text/csv')) {
      const buf =
        typeof textContent === 'string'
          ? Buffer.from(textContent, 'utf8')
          : Buffer.from(String(contentBase64 || ''), 'base64');
      if (buf.includes(0)) {
        return res.status(400).json({ error: 'CSV file appears to contain invalid binary bytes.' });
      }
      const parsed = parseCsvText(buf.toString('utf8'));
      headers = parsed.headers;
      rawRows = parsed.rows;
    } else if (lowerName.endsWith('.xls')) {
      return res.status(400).json({
        error: 'Legacy binary .xls files are not supported. Please save your workbook as .xlsx or .csv and upload again.',
      });
    } else if (lowerName.endsWith('.xlsx')) {
      if (!contentBase64) return res.status(400).json({ error: 'Missing Excel file payload.' });
      const buf = Buffer.from(String(contentBase64), 'base64');
      // .xlsx files are OOXML zip archives starting with PK\x03\x04
      if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
        return res.status(400).json({ error: 'Invalid Excel (.xlsx) file signature.' });
      }
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buf as unknown as ArrayBuffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) return res.status(400).json({ error: 'Excel workbook has no worksheets.' });

      const headerRow = sheet.getRow(1);
      const colKeys: string[] = [];
      headerRow.eachCell((cell, colNumber) => {
        colKeys[colNumber] = String(cell.value ?? `Column_${colNumber}`).trim();
      });
      headers = colKeys.filter(Boolean);

      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1 || rawRows.length >= MAX_UPLOAD_ROWS) return;
        const obj: Record<string, string> = {};
        let nonEmpty = false;
        headers.forEach((h, idx) => {
          const cellVal = row.getCell(idx + 1).value;
          let str = '';
          if (cellVal instanceof Date) str = cellVal.toISOString().slice(0, 10);
          else if (cellVal && typeof cellVal === 'object' && 'result' in cellVal) str = String((cellVal as { result: unknown }).result ?? '');
          else if (cellVal !== null && cellVal !== undefined) str = String(cellVal).trim();
          if (str !== '') nonEmpty = true;
          obj[h] = str;
        });
        if (nonEmpty) rawRows.push(obj);
      });
    } else if (lowerName.endsWith('.pdf') || fileType === 'application/pdf') {
      if (!contentBase64) return res.status(400).json({ error: 'Missing PDF file payload.' });
      const buf = Buffer.from(String(contentBase64), 'base64');
      if (buf.length < 5 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return res.status(400).json({ error: 'Invalid PDF file signature.' });
      }
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjsLib.getDocument({
        data: new Uint8Array(buf),
        useWorkerFetch: false,
        disableFontFace: true,
      }).promise;

      const lines: string[] = [];
      for (let p = 1; p <= Math.min(doc.numPages, 25); p++) {
        const page = await doc.getPage(p);
        const textContentObj = await page.getTextContent();
        let currentY: number | null = null;
        let lineTokens: string[] = [];
        for (const item of textContentObj.items as Array<{ str?: string; transform?: number[] }>) {
          if (!item.str) continue;
          const y = item.transform ? Math.round(item.transform[5]) : 0;
          if (currentY !== null && Math.abs(y - currentY) > 4) {
            if (lineTokens.length > 0) lines.push(lineTokens.join(' | '));
            lineTokens = [];
          }
          currentY = y;
          if (item.str.trim()) lineTokens.push(item.str.trim());
        }
        if (lineTokens.length > 0) lines.push(lineTokens.join(' | '));
      }

      const tabularLines = lines.filter((l) => l.includes('|') || l.includes(','));
      if (tabularLines.length >= 2) {
        const delim = tabularLines[0].includes('|') ? '|' : ',';
        headers = tabularLines[0].split(delim).map((s) => s.trim()).filter(Boolean);
        for (let i = 1; i < tabularLines.length && rawRows.length < MAX_UPLOAD_ROWS; i++) {
          const vals = tabularLines[i].split(delim).map((s) => s.trim());
          if (vals.length >= 2) {
            const rowObj: Record<string, string> = {};
            headers.forEach((h, idx) => {
              rowObj[h] = vals[idx] ?? '';
            });
            rawRows.push(rowObj);
          }
        }
      } else {
        headers = ['Date', 'Description', 'Amount'];
        for (const line of lines) {
          if (rawRows.length >= MAX_UPLOAD_ROWS) break;
          const m = line.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\s+(.+?)\s+([0-9,]+\.?\d*)$/);
          if (m) {
            rawRows.push({ Date: m[1], Description: m[2], Amount: m[3] });
          }
        }
      }
    } else {
      return res.status(400).json({ error: 'Unsupported file format. Upload .csv, .xlsx, or .pdf.' });
    }

    if (headers.length === 0 || rawRows.length === 0) {
      return res.status(400).json({
        error:
          'No structured rows could be extracted from this file. Check that the first row contains column headers and at least one data row exists.',
      });
    }

    if (rawRows.length > MAX_UPLOAD_ROWS) {
      return res.status(400).json({
        error: `Upload contains more than ${MAX_UPLOAD_ROWS} rows. Split the file into smaller batches.`,
      });
    }

    const preview = detectColumnMappings(headers, rawRows);
    return res.json({ preview });
  } catch (err) {
    return res.status(400).json({
      error: `Failed to parse "${path.basename(filename)}": ${err instanceof Error ? err.message : 'Invalid file structure'}.`,
    });
  }
});

app.post('/api/upload/commit', apiRateLimiter, requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business workspace not found.' });

  const { filename, fileType, rawRows, mappings, replaceExisting, deduplicate } = req.body || {};
  if (!Array.isArray(rawRows) || !mappings || typeof mappings !== 'object') {
    return res.status(400).json({ error: 'Uploaded rows and column mappings are required.' });
  }

  const safeFilename = path.basename(String(filename || 'uploaded_data.csv')).slice(0, 120);
  const result = commitUploadBatchToDataset(
    ds,
    {
      filename: safeFilename,
      fileType: String(fileType || 'CSV/Excel').slice(0, 60),
      rawRows: rawRows as Record<string, string>[],
      mappings: mappings as ColumnMapping,
      replaceExisting: Boolean(replaceExisting),
      deduplicate: deduplicate !== false,
    },
    generateId
  );

  if (result.error || !result.importSummary) {
    return res.status(400).json({ error: result.error || 'Failed to commit uploaded dataset.' });
  }

  addAuditRecord(
    bizId,
    req.currentUser!,
    'DATA_UPLOADED',
    safeFilename,
    `Imported ${result.importSummary.importedCount} records (Quality Score ${result.importSummary.dataQualityScore}/100, skipped ${result.importSummary.skippedRows}).`
  );
  await saveDb(bizId);

  return res.json({
    dataset: ds,
    snapshot: getScopedAnalytics(ds, 'owner').snapshot,
    importSummary: result.importSummary,
  });
});

app.post('/api/ledger/quick', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const applied = applyQuickLedgerToDataset(ds, req.body || {}, generateId);
  if (applied.error) {
    return res.status(400).json({ error: applied.error });
  }

  addAuditRecord(
    bizId,
    req.currentUser!,
    'QUICK_LEDGER_ADDED',
    applied.cleanDate,
    `Recorded ${applied.addedCount} monthly entry transaction(s) for ${applied.cleanMonth || applied.cleanDate} and synced ${applied.syncedLines} product line(s).`
  );
  await saveDb(bizId);

  return res.json({
    dataset: ds,
    snapshot: getScopedAnalytics(ds, 'owner').snapshot,
    addedCount: applied.addedCount,
  });
});

app.delete('/api/transactions/:id', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const idx = ds.transactions.findIndex((t) => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Transaction not found.' });

  const [removed] = ds.transactions.splice(idx, 1);
  addAuditRecord(
    bizId,
    req.currentUser!,
    'LEDGER_ENTRY_DELETED',
    removed.date,
    `Deleted ${removed.type} entry "${removed.productName || removed.description}" (${removed.amount}).`
  );
  await saveDb(bizId);

  return res.json({
    dataset: ds,
    snapshot: getScopedAnalytics(ds, 'owner').snapshot,
  });
});

// ---------------- INVENTORY MANAGEMENT (OWNER FULL, MANAGER ADD/EDIT, EMPLOYEE READ-ONLY) ----------------

app.get('/api/inventory', requireAuth, requireRole(['owner', 'manager', 'employee']), (req: AuthenticatedRequest, res) => {
  const role = req.currentUser!.role;
  const ds = getBusinessDataset(req.currentUser!.businessId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });
  const { scoped, snapshot } = getScopedAnalytics(ds, role);
  return res.json({
    products: snapshot.products,
    rawProducts: scoped.products,
  });
});

app.post('/api/inventory', requireAuth, requireRole(['owner', 'manager']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const { productId, name, sku, category, sellingPrice, purchaseCost, stockQty, reorderLevel } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Product name is required.' });
  }

  const parsedPrice = sellingPrice !== '' && sellingPrice !== null && sellingPrice !== undefined ? Number(sellingPrice) : null;
  const parsedCost = purchaseCost !== '' && purchaseCost !== null && purchaseCost !== undefined ? Number(purchaseCost) : null;
  const parsedStock = stockQty !== '' && stockQty !== null && stockQty !== undefined ? Number(stockQty) : null;
  const parsedReorder = reorderLevel !== '' && reorderLevel !== null && reorderLevel !== undefined ? Number(reorderLevel) : null;

  if (
    (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) ||
    (parsedCost !== null && (!Number.isFinite(parsedCost) || parsedCost < 0)) ||
    (parsedStock !== null && (!Number.isFinite(parsedStock) || parsedStock < 0)) ||
    (parsedReorder !== null && (!Number.isFinite(parsedReorder) || parsedReorder < 0))
  ) {
    return res.status(400).json({ error: 'Numeric inventory values must be non-negative.' });
  }

  const savedProd = upsertProductSync(bizId, {
    productId,
    name: name.trim(),
    sku,
    category,
    sellingPrice: parsedPrice,
    purchaseCost: parsedCost,
    stockQty: parsedStock,
    reorderLevel: parsedReorder,
  });

  if (!savedProd) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(
    bizId,
    req.currentUser!,
    productId ? 'INVENTORY_UPDATED' : 'INVENTORY_ADDED',
    savedProd.name,
    `Stock=${savedProd.stockQty ?? 'N/A'}, Price=${savedProd.sellingPrice ?? 'N/A'}, Reorder=${savedProd.reorderLevel ?? 'N/A'}`
  );
  await saveDb(bizId);

  const { scoped, snapshot } = getScopedAnalytics(getBusinessDataset(bizId)!, req.currentUser!.role);
  return res.json({
    product: savedProd,
    dataset: scoped,
    snapshot,
  });
});

app.delete('/api/inventory/:id', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const idx = ds.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Product not found.' });

  const [removed] = ds.products.splice(idx, 1);
  addAuditRecord(bizId, req.currentUser!, 'INVENTORY_DELETED', removed.name, `Removed product ${removed.id} from inventory.`);
  await saveDb(bizId);

  return res.json({
    dataset: ds,
    snapshot: getScopedAnalytics(ds, 'owner').snapshot,
  });
});

// ---------------- MARKETING INTELLIGENCE ----------------

app.post('/api/marketing/campaigns', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const validated = validateCampaignPayload((req.body || {}) as Record<string, unknown>);
  if (validated.error || !validated.campaign) {
    return res.status(400).json({ error: validated.error || 'Invalid campaign payload.' });
  }

  const created = addMarketingCampaign(bizId, validated.campaign);
  if (!created) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'CAMPAIGN_ADDED', created.name, `Channel=${created.channel}, Spend=${created.expenditure}`);
  await saveDb(bizId);

  const ds = getBusinessDataset(bizId)!;
  return res.status(201).json({
    campaign: created,
    dataset: ds,
    snapshot: getScopedAnalytics(ds, 'owner').snapshot,
  });
});

// ---------------- GST & TAXATION ----------------

app.put('/api/gst/config', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const validated = validateGstConfigPatch((req.body || {}) as Record<string, unknown>, bizId);
  if (validated.error || !validated.config) {
    return res.status(400).json({ error: validated.error || 'Invalid GST configuration.' });
  }

  const updated = updateGstConfig(bizId, validated.config);
  if (!updated) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'GST_CONFIG_UPDATED', updated.registrationStatus, `Rate=${updated.defaultRate}%, Supply=${updated.supplyType}`);
  await saveDb(bizId);

  const ds = getBusinessDataset(bizId)!;
  return res.json({ dataset: ds, snapshot: getScopedAnalytics(ds, 'owner').snapshot });
});

// ---------------- ACTION TRACKER ----------------

app.post('/api/actions', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const body = (req.body || {}) as Record<string, unknown>;
  const result = upsertActionItem(bizId, body);
  if (result.error) {
    const status = result.error === 'Business not found.' ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  if (!result.action) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'ACTION_UPDATED', result.action.title, `Status=${result.action.status}`);
  await saveDb(bizId);

  const ds = getBusinessDataset(bizId)!;
  return res.json({ action: result.action, dataset: ds });
});

// ---------------- AI BUSINESS ASSISTANT ----------------

app.post('/api/assistant/ask', apiRateLimiter, requireAuth, requireRole(['owner', 'manager', 'employee']), async (req: AuthenticatedRequest, res) => {
  const { question } = req.body || {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({ error: 'Please enter a business question.' });
  }

  const role = req.currentUser!.role;
  const ds = getBusinessDataset(req.currentUser!.businessId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const { scoped, snapshot } = getScopedAnalytics(ds, role);
  const reply = await askBusinessAssistant(question.trim().slice(0, 1000), role, scoped, snapshot);

  return res.json(reply);
});

// Explicit JSON 404 for unknown /api routes so errors stay structured
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ---------------- VITE DEV MIDDLEWARE / PRODUCTION STATIC ----------------

export async function startServer(port = PORT) {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const serveStaticDist = () => {
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }));
    }
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  };

  const isDevMode =
    process.env.NODE_ENV !== 'production' &&
    (process.env.npm_lifecycle_event === 'dev' ||
      process.env.NODE_ENV === 'development' ||
      !fs.existsSync(indexHtml));

  if (isDevMode) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch {
      serveStaticDist();
    }
  } else {
    serveStaticDist();
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`PIZPREDICT AI server running on http://0.0.0.0:${port}`);
  });

  const handleShutdown = () => {
    flushDbSync();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
  return server;
}

const isEntryPoint =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntryPoint) {
  startServer();
}
