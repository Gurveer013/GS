import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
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
  validateEmailFormat,
  validatePasswordStrength,
  verifyPassword,
} from './server/auth.ts';
import {
  addAuditRecord,
  addMarketingCampaign,
  createBusinessWithSampleOrEmpty,
  ensureDemoBusiness,
  generateId,
  getAudits,
  getBusinessDataset,
  getDbState,
  saveDb,
  type StoredUser,
  updateGstConfig,
  upsertActionItem,
  upsertProductSync,
} from './server/store.ts';
import { askBusinessAssistant } from './server/ai.ts';
import { buildAnalyticsSnapshot, computeQuantityFromRevenue } from './src/shared/analyticsEngine.ts';
import {
  applyColumnMappings,
  type ColumnMapping,
  detectColumnMappings,
  parseCsvText,
} from './src/shared/dataProcessor.ts';
import { createEmptyDataset, createSampleDataset } from './src/shared/sampleDataset.ts';
import type { BusinessDataset, CurrencyCode, LedgerTransaction, Role } from './src/shared/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Compress API JSON responses > 1 KB to cut payload transfer time by ~8-10x
app.use('/api', (req, res, next) => {
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEnc)) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const raw = JSON.stringify(body);
    if (raw.length < 1024) {
      return origJson(body);
    }
    zlib.gzip(Buffer.from(raw, 'utf8'), (err, compressed) => {
      if (err || res.headersSent) {
        if (!res.headersSent) origJson(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
    });
    return res;
  }) as typeof res.json;
  next();
});

function redactDatasetForRole(ds: BusinessDataset, role: Role): BusinessDataset {
  if (role === 'owner') return ds;

  if (role === 'employee') {
    // Employee: Inventory Intelligence ONLY (no purchaseCost, no transactions, no campaigns, no tax)
    return {
      business: ds.business,
      products: ds.products.map((p) => ({
        ...p,
        purchaseCost: null,
      })),
      transactions: [],
      campaigns: [],
      actions: [],
      gstConfig: {
        businessId: ds.business.id,
        registrationStatus: 'unregistered',
        defaultRate: 0,
        supplyType: 'intra_state',
      },
      uploadBatches: [],
    };
  }

  // Manager: Sales, Inventory, Customer, Marketing (no expense records, no GST, no upload batches)
  return {
    business: ds.business,
    products: ds.products,
    transactions: ds.transactions.filter((t) => t.type === 'sale'),
    campaigns: ds.campaigns,
    actions: [],
    gstConfig: {
      businessId: ds.business.id,
      registrationStatus: 'unregistered',
      defaultRate: 0,
      supplyType: 'intra_state',
    },
    uploadBatches: [],
  };
}

// ---------------- AUTHENTICATION & PASSWORD ROUTES ----------------

app.post('/api/auth/signup', async (req, res) => {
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
  await saveDb();

  const token = signSessionToken({ userId, businessId, role: 'owner' });
  setSessionCookie(req, res, token, true);
  return res.status(201).json({
    token,
    user: sanitizeUser(newUser),
    business: getBusinessDataset(businessId)?.business,
  });
});

app.post('/api/auth/login', async (req, res) => {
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

app.post('/api/auth/demo-session', async (req, res) => {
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

  const scopedDataset = redactDatasetForRole(ds, requestedRole);
  const snapshot = buildAnalyticsSnapshot(scopedDataset);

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
  const scopedDataset = includeWorkspace ? redactDatasetForRole(ds, resolved.currentUser.role) : undefined;
  const snapshot = scopedDataset ? buildAnalyticsSnapshot(scopedDataset) : undefined;
  return res.json({
    authenticated: true,
    user: resolved.currentUser,
    business: ds?.business || null,
    ...(scopedDataset ? { dataset: scopedDataset, snapshot } : {}),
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

app.post('/api/auth/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Please enter your account email or login ID.' });
  }
  const normalized = email.trim().toLowerCase();
  const user = getDbState().users.find((u) => u.email.toLowerCase() === normalized);
  if (!user) {
    return res.json({
      ok: true,
      message: 'If a matching registered account exists, a reset code is issued.',
      deliveryMode: 'application-credential-notice',
    });
  }

  const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  user.resetTokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
  user.resetTokenExpiresAt = Date.now() + 15 * 60 * 1000;
  await saveDb();

  return res.json({
    ok: true,
    deliveryMode: 'application-credential-notice',
    message:
      'No external email server is configured in this deployment. Use the one-time application recovery code below within 15 minutes to reset your password.',
    recoveryCode: resetCode,
  });
});

app.post('/api/auth/reset-password', async (req, res) => {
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
  if (Date.now() > user.resetTokenExpiresAt) {
    return res.status(400).json({ error: 'Recovery code has expired. Request a new code.' });
  }
  const candidateHash = crypto.createHash('sha256').update(String(recoveryCode).trim().toUpperCase()).digest('hex');
  if (candidateHash !== user.resetTokenHash) {
    return res.status(400).json({ error: 'Invalid recovery code.' });
  }

  user.passwordHash = hashPassword(newPassword);
  user.mustChangePassword = false;
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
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

  const scopedDataset = redactDatasetForRole(rawDs, role);
  const snapshot = buildAnalyticsSnapshot(scopedDataset);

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
  await saveDb();

  return res.json({
    dataset: sample,
    snapshot: buildAnalyticsSnapshot(sample),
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
  await saveDb();

  return res.json({
    dataset: empty,
    snapshot: buildAnalyticsSnapshot(empty),
  });
});

app.patch('/api/workspace/settings', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const { businessName, category, currency } = req.body || {};
  if (typeof businessName === 'string' && businessName.trim().length >= 2) {
    ds.business.name = businessName.trim();
  }
  if (typeof category === 'string' && category.trim().length >= 2) {
    ds.business.category = category.trim();
  }
  if (currency && ['INR', 'USD', 'EUR', 'GBP'].includes(currency)) {
    ds.business.currency = currency as CurrencyCode;
  }

  addAuditRecord(bizId, req.currentUser!, 'BUSINESS_SETTINGS_UPDATED', ds.business.name, `Currency=${ds.business.currency}, Category=${ds.business.category}`);
  await saveDb();

  return res.json({ business: ds.business, snapshot: buildAnalyticsSnapshot(ds) });
});

app.get('/api/audit', requireAuth, requireRole(['owner']), (req: AuthenticatedRequest, res) => {
  return res.json({ audits: getAudits(req.currentUser!.businessId) });
});

// ---------------- UPLOAD DATA & QUICK BUSINESS LEDGER ----------------

app.post('/api/upload/parse', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const { filename, fileType, contentBase64, textContent } = req.body || {};
  if (!filename || typeof filename !== 'string') {
    return res.status(400).json({ error: 'Filename is required.' });
  }

  try {
    let headers: string[] = [];
    let rawRows: Record<string, string>[] = [];
    const lowerName = filename.toLowerCase();

    if (lowerName.endsWith('.csv') || fileType === 'text/csv') {
      const csvStr =
        typeof textContent === 'string'
          ? textContent
          : Buffer.from(String(contentBase64 || ''), 'base64').toString('utf8');
      const parsed = parseCsvText(csvStr);
      headers = parsed.headers;
      rawRows = parsed.rows;
    } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      if (!contentBase64) return res.status(400).json({ error: 'Missing Excel file payload.' });
      const buf = Buffer.from(String(contentBase64), 'base64');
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
        if (rowNumber === 1) return;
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

      // Extract structured lines (comma, tab, or pipe separated)
      const tabularLines = lines.filter((l) => l.includes('|') || l.includes(','));
      if (tabularLines.length >= 2) {
        const delim = tabularLines[0].includes('|') ? '|' : ',';
        headers = tabularLines[0].split(delim).map((s) => s.trim()).filter(Boolean);
        for (let i = 1; i < tabularLines.length; i++) {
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
        // Fallback line-by-line regex extraction for date + text + number
        headers = ['Date', 'Description', 'Amount'];
        for (const line of lines) {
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

    const preview = detectColumnMappings(headers, rawRows);
    return res.json({ preview });
  } catch (err) {
    return res.status(400).json({
      error: `Failed to parse "${filename}": ${err instanceof Error ? err.message : 'Invalid file structure'}.`,
    });
  }
});

app.post('/api/upload/commit', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business workspace not found.' });

  const { filename, fileType, rawRows, mappings, replaceExisting, deduplicate } = req.body || {};
  if (!Array.isArray(rawRows) || !mappings) {
    return res.status(400).json({ error: 'Uploaded rows and column mappings are required.' });
  }

  const colMap = mappings as ColumnMapping;
  const preview = detectColumnMappings(Object.keys(rawRows[0] || {}), rawRows);
  const normalized = applyColumnMappings(rawRows, colMap, deduplicate !== false);

  if (normalized.transactions.length === 0) {
    return res.status(400).json({
      error: 'Zero valid financial rows remained after applying mappings. Please check your Revenue/Expense/Amount column selection.',
    });
  }

  if (replaceExisting) {
    ds.transactions = [];
    ds.products = [];
    ds.uploadBatches = [];
  }

  const batchId = generateId('batch');
  for (const item of normalized.transactions) {
    let productId: string | undefined;
    if (item.productName) {
      const prod = upsertProductSync(bizId, {
        name: item.productName,
        category: item.category,
        sellingPrice: item.unitPrice ?? null,
        purchaseCost: item.unitCost ?? null,
        stockQty: item.stockQty ?? null,
      });
      productId = prod?.id;
    }

    const tx: LedgerTransaction = {
      id: generateId('tx'),
      businessId: bizId,
      date: item.date,
      type: item.type,
      category: item.category,
      description: item.description,
      productId,
      productName: item.productName,
      quantity: item.quantity ?? null,
      unitPrice: item.unitPrice ?? null,
      unitCost: item.unitCost ?? null,
      amount: item.amount,
      gstRate: item.gstRate ?? null,
      isTaxable: item.gstRate !== 0,
      customerName: item.customerName,
      customerId: item.customerName ? `cust-${item.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined,
      source: 'upload',
      batchId,
    };
    ds.transactions.push(tx);
  }

  ds.uploadBatches.push({
    id: batchId,
    businessId: bizId,
    filename: String(filename || 'uploaded_data.csv'),
    fileType: String(fileType || 'CSV/Excel'),
    uploadedAt: new Date().toISOString(),
    rawRowCount: rawRows.length,
    cleanRowCount: normalized.transactions.length,
    duplicateCount: preview.duplicateCount,
    missingValueCount: preview.missingValueCount,
    unusualValueCount: preview.unusualValueCount,
    dataQualityScore: preview.dataQualityScore,
    columnMappings: colMap as Record<string, string>,
    warnings: [...preview.warnings, ...normalized.warnings, ...normalized.autoCorrections],
    rawPreview: rawRows.slice(0, 6),
  });

  ds.business.isDemo = false;
  addAuditRecord(
    bizId,
    req.currentUser!,
    'DATA_UPLOADED',
    String(filename || 'upload'),
    `Imported ${normalized.transactions.length} records (Quality Score ${preview.dataQualityScore}/100, skipped ${normalized.skippedRows}).`
  );
  await saveDb();

  return res.json({
    dataset: ds,
    snapshot: buildAnalyticsSnapshot(ds),
    importSummary: {
      importedCount: normalized.transactions.length,
      skippedRows: normalized.skippedRows,
      dataQualityScore: preview.dataQualityScore,
    },
  });
});

app.post('/api/ledger/quick', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const ds = getBusinessDataset(bizId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const {
    month,
    year,
    date,
    totalMonthlyRevenue,
    replaceExisting,
    customerName,
    items,
    expenseAmount,
    expenseCategory,
    expenseDescription,
    gstRate,
  } = req.body || {};

  let cleanMonth: string | null = null;
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month.trim())) {
    cleanMonth = month.trim();
  } else if (
    year !== undefined &&
    month !== undefined &&
    /^\d{4}$/.test(String(year).trim()) &&
    /^\d{1,2}$/.test(String(month).trim())
  ) {
    const mNum = Number(month);
    if (mNum >= 1 && mNum <= 12) {
      cleanMonth = `${String(year).trim()}-${String(mNum).padStart(2, '0')}`;
    }
  }

  const cleanDate = cleanMonth
    ? `${cleanMonth}-01`
    : typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())
    ? date.trim()
    : `${new Date().toISOString().slice(0, 7)}-01`;

  const parseNum = (val: unknown): number | null => {
    if (val === '' || val === null || val === undefined) return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : NaN;
  };

  const monthlyRevTotal = parseNum(totalMonthlyRevenue);
  if (monthlyRevTotal !== null && (Number.isNaN(monthlyRevTotal) || monthlyRevTotal < 0)) {
    return res.status(400).json({ error: 'Total Revenue per Month must be a non-negative number.' });
  }

  const parsedExpense = parseNum(expenseAmount);
  if (parsedExpense !== null && (Number.isNaN(parsedExpense) || parsedExpense < 0)) {
    return res.status(400).json({ error: 'Expense amount must be a non-negative number.' });
  }

  const productLines = Array.isArray(items) ? items : [];
  const validatedLines: Array<{
    productName: string;
    revenuePerProduct: number | null;
    pricePerProduct: number | null;
    unitCost: number | null;
    quantity: number | null;
  }> = [];

  let productRevenueSum = 0;

  for (const line of productLines) {
    const productName = typeof line?.productName === 'string' ? line.productName.trim() : '';
    const revenuePerProduct = parseNum(line?.revenuePerProduct);
    const pricePerProduct = parseNum(line?.pricePerProduct);
    const unitCost = parseNum(line?.purchaseCost);
    const explicitQty = parseNum(line?.quantity);

    if (!productName && revenuePerProduct === null && pricePerProduct === null && explicitQty === null) {
      continue;
    }

    if (
      (revenuePerProduct !== null && (Number.isNaN(revenuePerProduct) || revenuePerProduct < 0)) ||
      (pricePerProduct !== null && (Number.isNaN(pricePerProduct) || pricePerProduct < 0)) ||
      (unitCost !== null && (Number.isNaN(unitCost) || unitCost < 0)) ||
      (explicitQty !== null && (Number.isNaN(explicitQty) || explicitQty < 0))
    ) {
      return res.status(400).json({ error: 'Revenue, Price per Product, and Cost must be non-negative numbers.' });
    }

    let lineRev: number | null = null;
    let computedQty: number | null = null;

    if (revenuePerProduct !== null) {
      if (revenuePerProduct > 0 && (pricePerProduct === null || pricePerProduct <= 0)) {
        return res.status(400).json({
          error: `Enter a Price per Product greater than 0 to auto-generate quantity${productName ? ` for "${productName}"` : ''}.`,
        });
      }
      lineRev = Math.round(revenuePerProduct * 100) / 100;
      computedQty = pricePerProduct !== null && pricePerProduct > 0
        ? computeQuantityFromRevenue(lineRev, pricePerProduct)
        : 0;
    } else if (explicitQty !== null && pricePerProduct !== null && explicitQty > 0) {
      computedQty = explicitQty;
      lineRev = Math.round(explicitQty * pricePerProduct * 100) / 100;
    }

    if (lineRev !== null && lineRev > 0) {
      productRevenueSum += lineRev;
    }

    validatedLines.push({
      productName,
      revenuePerProduct: lineRev,
      pricePerProduct,
      unitCost,
      quantity: computedQty,
    });
  }

  if (monthlyRevTotal !== null && productRevenueSum > monthlyRevTotal + 0.01) {
    return res.status(400).json({
      error: 'Product revenues exceed Total Revenue per Month. Increase Total Revenue per Month or lower product revenues.',
    });
  }

  const orderId = generateId('ORD');
  const addedTx: LedgerTransaction[] = [];
  const defaultGst = gstRate !== undefined && gstRate !== null && gstRate !== '' ? Number(gstRate) : ds.gstConfig.defaultRate;

  // Check there is at least one valid sale, total revenue, product, or expense before mutating
  const hasAnyContent =
    (monthlyRevTotal !== null && monthlyRevTotal > 0) ||
    (parsedExpense !== null && parsedExpense > 0) ||
    validatedLines.some((l) => Boolean(l.productName) || (l.revenuePerProduct !== null && l.revenuePerProduct > 0));

  if (!hasAnyContent) {
    return res.status(400).json({ error: 'Enter Total Revenue per Month, a product entry, or an expense amount.' });
  }

  if (replaceExisting === true) {
    ds.transactions = [];
    ds.products = [];
    ds.campaigns = [];
    ds.actions = [];
    ds.uploadBatches = [];
    ds.business.name = ds.business.name.replace(/\s*\(Sample\)$/i, '') || ds.business.name;
  }

  for (const line of validatedLines) {
    let syncedProd = null;
    if (line.productName) {
      syncedProd = upsertProductSync(bizId, {
        name: line.productName,
        sellingPrice: line.pricePerProduct,
        purchaseCost: line.unitCost,
      });
    }

    if (line.revenuePerProduct !== null && line.revenuePerProduct > 0 && line.quantity !== null && line.quantity > 0) {
      const tx: LedgerTransaction = {
        id: generateId('tx'),
        businessId: bizId,
        date: cleanDate,
        type: 'sale',
        category: syncedProd?.category || 'Retail Sale',
        description: `Monthly Entry: ${line.productName || 'Product Sale'}`,
        productId: syncedProd?.id,
        productName: syncedProd?.name || line.productName || undefined,
        quantity: line.quantity,
        unitPrice: line.pricePerProduct,
        unitCost: line.unitCost ?? syncedProd?.purchaseCost ?? null,
        amount: line.revenuePerProduct,
        gstRate: defaultGst,
        isTaxable: true,
        customerName: typeof customerName === 'string' && customerName.trim() ? customerName.trim() : undefined,
        customerId:
          typeof customerName === 'string' && customerName.trim()
            ? `cust-${customerName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
            : undefined,
        orderId,
        source: 'quick-ledger',
      };
      ds.transactions.push(tx);
      addedTx.push(tx);
    }
  }

  if (monthlyRevTotal !== null && monthlyRevTotal - productRevenueSum > 0.01) {
    const remainder = Math.round((monthlyRevTotal - productRevenueSum) * 100) / 100;
    const summaryTx: LedgerTransaction = {
      id: generateId('tx'),
      businessId: bizId,
      date: cleanDate,
      type: 'sale',
      category: 'Retail Sale',
      description: productRevenueSum > 0 ? 'Unallocated Monthly Revenue' : 'Monthly Total Revenue',
      amount: remainder,
      gstRate: defaultGst,
      isTaxable: true,
      customerName: typeof customerName === 'string' && customerName.trim() ? customerName.trim() : undefined,
      orderId,
      source: 'quick-ledger',
    };
    ds.transactions.push(summaryTx);
    addedTx.push(summaryTx);
  }

  if (parsedExpense !== null && parsedExpense > 0) {
    const expTx: LedgerTransaction = {
      id: generateId('tx'),
      businessId: bizId,
      date: cleanDate,
      type: 'expense',
      category: typeof expenseCategory === 'string' && expenseCategory.trim() ? expenseCategory.trim() : 'Operating Expense',
      description: typeof expenseDescription === 'string' && expenseDescription.trim() ? expenseDescription.trim() : 'Monthly Expense',
      amount: Math.round(parsedExpense * 100) / 100,
      gstRate: defaultGst,
      isTaxable: true,
      source: 'quick-ledger',
    };
    ds.transactions.push(expTx);
    addedTx.push(expTx);
  }

  if (addedTx.length === 0 && validatedLines.every((l) => !l.productName)) {
    return res.status(400).json({ error: 'Enter Total Revenue per Month, a product entry, or an expense amount.' });
  }

  ds.business.isDemo = false;
  addAuditRecord(
    bizId,
    req.currentUser!,
    'QUICK_LEDGER_ADDED',
    cleanDate,
    `Recorded ${addedTx.length} monthly entry transaction(s) for ${cleanMonth || cleanDate} and synced ${validatedLines.length} product line(s).`
  );
  await saveDb();

  return res.json({
    dataset: ds,
    snapshot: buildAnalyticsSnapshot(ds),
    addedCount: addedTx.length,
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
  await saveDb();

  return res.json({
    dataset: ds,
    snapshot: buildAnalyticsSnapshot(ds),
  });
});

// ---------------- INVENTORY MANAGEMENT (OWNER FULL, MANAGER ADD/EDIT, EMPLOYEE READ-ONLY) ----------------

app.get('/api/inventory', requireAuth, requireRole(['owner', 'manager', 'employee']), (req: AuthenticatedRequest, res) => {
  const role = req.currentUser!.role;
  const ds = getBusinessDataset(req.currentUser!.businessId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });
  const scoped = redactDatasetForRole(ds, role);
  const snapshot = buildAnalyticsSnapshot(scoped);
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
  await saveDb();

  const scoped = redactDatasetForRole(getBusinessDataset(bizId)!, req.currentUser!.role);
  return res.json({
    product: savedProd,
    dataset: scoped,
    snapshot: buildAnalyticsSnapshot(scoped),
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
  await saveDb();

  return res.json({
    dataset: ds,
    snapshot: buildAnalyticsSnapshot(ds),
  });
});

// ---------------- MARKETING INTELLIGENCE ----------------

app.post('/api/marketing/campaigns', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const {
    name,
    channel,
    startDate,
    endDate,
    budget,
    expenditure,
    leadsGenerated,
    newCustomers,
    ordersGenerated,
    attributedRevenue,
    notes,
  } = req.body || {};

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Campaign name is required.' });
  }
  if (!channel || typeof channel !== 'string' || !channel.trim()) {
    return res.status(400).json({ error: 'Marketing channel is required.' });
  }
  const numBudget = Number(budget ?? 0);
  const numExp = Number(expenditure ?? 0);
  if (!Number.isFinite(numBudget) || numBudget < 0 || !Number.isFinite(numExp) || numExp < 0) {
    return res.status(400).json({ error: 'Budget and expenditure must be valid non-negative numbers.' });
  }

  const toNullableNum = (v: unknown) =>
    v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null;

  const created = addMarketingCampaign(bizId, {
    name: name.trim(),
    channel: channel.trim(),
    startDate: typeof startDate === 'string' && startDate ? startDate : new Date().toISOString().slice(0, 10),
    endDate: typeof endDate === 'string' && endDate ? endDate : new Date().toISOString().slice(0, 10),
    budget: numBudget,
    expenditure: numExp,
    leadsGenerated: toNullableNum(leadsGenerated),
    newCustomers: toNullableNum(newCustomers),
    ordersGenerated: toNullableNum(ordersGenerated),
    attributedRevenue: toNullableNum(attributedRevenue),
    notes: typeof notes === 'string' ? notes.trim() : undefined,
  });

  if (!created) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'CAMPAIGN_ADDED', created.name, `Channel=${created.channel}, Spend=${created.expenditure}`);
  await saveDb();

  const ds = getBusinessDataset(bizId)!;
  return res.status(201).json({
    campaign: created,
    dataset: ds,
    snapshot: buildAnalyticsSnapshot(ds),
  });
});

// ---------------- GST & TAXATION ----------------

app.put('/api/gst/config', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const { registrationStatus, defaultRate, supplyType, gstinNote, taxablePurchaseOverride } = req.body || {};

  const updated = updateGstConfig(bizId, {
    registrationStatus:
      registrationStatus === 'composition' || registrationStatus === 'unregistered' ? registrationStatus : 'regular',
    defaultRate: Number.isFinite(Number(defaultRate)) ? Number(defaultRate) : 18,
    supplyType: supplyType === 'inter_state' ? 'inter_state' : 'intra_state',
    gstinNote: typeof gstinNote === 'string' ? gstinNote.trim() : undefined,
    taxablePurchaseOverride:
      taxablePurchaseOverride === '' || taxablePurchaseOverride === null || taxablePurchaseOverride === undefined
        ? null
        : Number(taxablePurchaseOverride),
  });

  if (!updated) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'GST_CONFIG_UPDATED', updated.registrationStatus, `Rate=${updated.defaultRate}%, Supply=${updated.supplyType}`);
  await saveDb();

  const ds = getBusinessDataset(bizId)!;
  return res.json({ dataset: ds, snapshot: buildAnalyticsSnapshot(ds) });
});

// ---------------- ACTION TRACKER ----------------

app.post('/api/actions', requireAuth, requireRole(['owner']), async (req: AuthenticatedRequest, res) => {
  const bizId = req.currentUser!.businessId;
  const body = req.body || {};
  if (!body.insightKey || !body.title) {
    return res.status(400).json({ error: 'insightKey and title are required.' });
  }

  const item = upsertActionItem(bizId, body);
  if (!item) return res.status(404).json({ error: 'Business not found.' });

  addAuditRecord(bizId, req.currentUser!, 'ACTION_UPDATED', item.title, `Status=${item.status}`);
  await saveDb();

  const ds = getBusinessDataset(bizId)!;
  return res.json({ action: item, dataset: ds });
});

// ---------------- AI BUSINESS ASSISTANT ----------------

app.post('/api/assistant/ask', requireAuth, requireRole(['owner', 'manager', 'employee']), async (req: AuthenticatedRequest, res) => {
  const { question } = req.body || {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({ error: 'Please enter a business question.' });
  }

  const role = req.currentUser!.role;
  const ds = getBusinessDataset(req.currentUser!.businessId);
  if (!ds) return res.status(404).json({ error: 'Business not found.' });

  const scoped = redactDatasetForRole(ds, role);
  const snapshot = buildAnalyticsSnapshot(scoped);
  const reply = await askBusinessAssistant(question.trim(), role, scoped, snapshot);

  return res.json(reply);
});

// ---------------- VITE DEV MIDDLEWARE / PRODUCTION STATIC ----------------

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const serveStaticDist = () => {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) res.sendFile(indexHtml);
      else res.status(404).send('Build output not found.');
    });
  };

  const isDevMode =
    process.env.NODE_ENV !== 'production' &&
    (process.env.DISABLE_HMR === 'true' ||
      process.env.npm_lifecycle_event === 'dev' ||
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PIZPREDICT AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
