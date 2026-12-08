import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import ExcelJS from 'exceljs';
import { app, resetAuthRateLimitForTests } from '../server.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth.ts';
import {
  flushDbSync,
  getDbState,
  saveDb,
} from './store.ts';
import crypto from 'crypto';

let server: Server;
let baseUrl = '';

async function apiJson(
  path: string,
  opts: RequestInit & { token?: string } = {}
): Promise<{ status: number; headers: Headers; body: any }> {
  const headers = new Headers(opts.headers || {});
  if (opts.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'PIZPREDICT');
  if (opts.token) {
    headers.set('Authorization', `Bearer ${opts.token}`);
  }
  const res = await fetch(`${baseUrl}${path}`, { ...opts, headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('Auth crypto helpers hash, verify, sign, and reject tampered or invalid tokens', () => {
  const pwHash = hashPassword('RetailPass99!');
  assert.equal(verifyPassword('RetailPass99!', pwHash), true);
  assert.equal(verifyPassword('WrongPass99!', pwHash), false);

  const validToken = signSessionToken({
    userId: 'u-1',
    businessId: 'biz-1',
    role: 'owner',
  });
  const verified = verifySessionToken(validToken);
  assert.ok(verified);
  assert.equal(verified!.role, 'owner');

  const tampered = `${validToken.slice(0, -2)}xx`;
  assert.equal(verifySessionToken(tampered), null);
  assert.equal(verifySessionToken('malformed-token'), null);
});

test('Security headers, unauthenticated 401 checks, and structured JSON 404 on unknown API routes', async () => {
  const unauthBootstrap = await apiJson('/api/workspace/bootstrap');
  assert.equal(unauthBootstrap.status, 401);
  assert.equal(unauthBootstrap.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(unauthBootstrap.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  const missingApi = await apiJson('/api/nonexistent-route');
  assert.equal(missingApi.status, 404);
  assert.equal(missingApi.body.error, 'API endpoint not found.');
});

test('Role-based workspace sessions enforce strict RBAC across Owner, Manager, and Employee', async () => {
  const empSession = await apiJson('/api/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'employee' }),
  });
  assert.equal(empSession.status, 200);
  assert.equal(empSession.body.user.role, 'employee');
  assert.equal(empSession.body.dataset.transactions.length, 0);
  assert.ok(empSession.body.dataset.products.length > 0);
  assert.equal(empSession.body.dataset.products[0].purchaseCost, null);

  // Employee cannot mutate inventory, ledger, GST, marketing, or actions
  const empInvPost = await apiJson('/api/inventory', {
    method: 'POST',
    token: empSession.body.token,
    body: JSON.stringify({ name: 'Test SKU', sellingPrice: 100 }),
  });
  assert.equal(empInvPost.status, 403);

  const empGst = await apiJson('/api/gst/config', {
    method: 'PUT',
    token: empSession.body.token,
    body: JSON.stringify({ defaultRate: 18 }),
  });
  assert.equal(empGst.status, 403);

  // Manager can view sales and update inventory, but cannot view expenses or modify GST/marketing
  const mgrSession = await apiJson('/api/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'manager' }),
  });
  assert.equal(mgrSession.status, 200);
  assert.equal(mgrSession.body.user.role, 'manager');
  assert.ok(
    mgrSession.body.dataset.transactions.every((t: any) => t.type === 'sale'),
    'Manager must never receive expense records'
  );

  const mgrGst = await apiJson('/api/gst/config', {
    method: 'PUT',
    token: mgrSession.body.token,
    body: JSON.stringify({ defaultRate: 12 }),
  });
  assert.equal(mgrGst.status, 403);

  const mgrMarketing = await apiJson('/api/marketing/campaigns', {
    method: 'POST',
    token: mgrSession.body.token,
    body: JSON.stringify({ name: 'Flyer', channel: 'Print', budget: 1000, expenditure: 500 }),
  });
  assert.equal(mgrMarketing.status, 403);
});

test('Owner quick-ledger persistence, validation bounds, GST, and Excel (.xlsx) upload round-trip', async () => {
  // Isolate a clean synthetic business workspace in store state so demo DB is undisturbed
  const ownerSignup = await apiJson('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Asha Patel',
      businessName: 'Patel Kirana Test',
      email: `asha.${Date.now()}@example.com`,
      password: 'StrongPassword9!',
      confirmPassword: 'StrongPassword9!',
      category: 'Grocery',
      loadSample: false,
    }),
  });
  assert.equal(ownerSignup.status, 201);
  const ownerToken = ownerSignup.body.token as string;
  const bizId = ownerSignup.body.business.id as string;

  try {
    // Negative revenue & invalid GST should return 400
    const badLedger = await apiJson('/api/ledger/quick', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({ month: '2026-11', totalMonthlyRevenue: -100 }),
    });
    assert.equal(badLedger.status, 400);

    const badGst = await apiJson('/api/gst/config', {
      method: 'PUT',
      token: ownerToken,
      body: JSON.stringify({ defaultRate: 150 }),
    });
    assert.equal(badGst.status, 400);

    // Valid quick ledger save for Nov 2026
    const goodLedger = await apiJson('/api/ledger/quick', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        month: '2026-11',
        year: '2026',
        totalMonthlyRevenue: 25000,
        replaceExisting: true,
        items: [
          { productName: 'Basmati Rice 5kg', revenuePerProduct: 15000, pricePerProduct: 500, purchaseCost: 350 },
        ],
        expenseAmount: 4000,
        expenseCategory: 'Store Rent',
      }),
    });
    assert.equal(goodLedger.status, 200);
    assert.equal(goodLedger.body.snapshot.kpis.totalRevenue, 25000);
    assert.equal(goodLedger.body.snapshot.kpis.totalExpenses, 4000);
    assert.equal(goodLedger.body.snapshot.kpis.netProfit, 21000);
    assert.equal(goodLedger.body.snapshot.products[0].quantitySold, 30);

    // Reject forged PDF & forged XLSX magic bytes
    const forgedPdf = await apiJson('/api/upload/parse', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        filename: 'fake.pdf',
        fileType: 'application/pdf',
        contentBase64: Buffer.from('NOT-A-PDF-HEADER', 'utf8').toString('base64'),
      }),
    });
    assert.equal(forgedPdf.status, 400);
    assert.match(forgedPdf.body.error, /Invalid PDF/i);

    const forgedXlsx = await apiJson('/api/upload/parse', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        filename: 'fake.xlsx',
        contentBase64: Buffer.from('NOT-A-ZIP', 'utf8').toString('base64'),
      }),
    });
    assert.equal(forgedXlsx.status, 400);
    assert.match(forgedXlsx.body.error, /Invalid Excel/i);

    // Build a genuine .xlsx workbook via ExcelJS and parse + commit through API
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sales');
    ws.addRow(['Date', 'Product', 'Quantity', 'Price per Product', 'Category']);
    ws.addRow(['2026-10-12', 'Masala Chai Pack', 10, 200, 'Beverages']);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const parsedXlsx = await apiJson('/api/upload/parse', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        filename: 'october_sales.xlsx',
        contentBase64: xlsxBuf.toString('base64'),
      }),
    });
    assert.equal(parsedXlsx.status, 200);
    assert.equal(parsedXlsx.body.preview.rawRows.length, 1);

    const committed = await apiJson('/api/upload/commit', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({
        filename: 'october_sales.xlsx',
        fileType: 'xlsx',
        rawRows: parsedXlsx.body.preview.rawRows,
        mappings: parsedXlsx.body.preview.suggestedMappings,
        replaceExisting: false,
      }),
    });
    assert.equal(committed.status, 200);
    assert.equal(committed.body.snapshot.kpis.totalRevenue, 27000);

    // Action validation rejects bad status & persists valid status
    const badAction = await apiJson('/api/actions', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({ insightKey: 'k1', title: 'Review Stock', status: 'hacked' }),
    });
    assert.equal(badAction.status, 400);

    const goodAction = await apiJson('/api/actions', {
      method: 'POST',
      token: ownerToken,
      body: JSON.stringify({ insightKey: 'k1', title: 'Review Stock', status: 'in_progress' }),
    });
    assert.equal(goodAction.status, 200);
    assert.equal(goodAction.body.action.status, 'in_progress');
  } finally {
    // Clean synthetic test business/users from in-memory & disk store so data file stays pristine
    const db = getDbState();
    delete db.businesses[bizId];
    delete db.audits[bizId];
    db.users = db.users.filter((u) => u.businessId !== bizId);
    flushDbSync();
    resetAuthRateLimitForTests();
  }
});

test('Hardened auth recovery, CORS origin guard, X-Robots-Tag, .xls rejection, invalid ledger date, and concurrent saveDb', async () => {
  const email = `sec.${Date.now()}@example.com`;
  const signup = await apiJson('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Rohan Mehta',
      businessName: 'Mehta Security Test',
      email,
      password: 'StrongPassword9!',
      confirmPassword: 'StrongPassword9!',
      loadSample: false,
    }),
  });
  assert.equal(signup.status, 201);
  const token = signup.body.token as string;
  const bizId = signup.body.business.id as string;

  try {
    // 1. /api sets X-Robots-Tag & COOP header
    const sessionCheck = await apiJson('/api/auth/session');
    assert.equal(sessionCheck.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(sessionCheck.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');

    // 2. Cross-origin state mutation from untrusted Origin is denied
    const badCors = await apiJson('/api/ledger/quick', {
      method: 'POST',
      token,
      headers: { Origin: 'https://untrusted-origin.example' },
      body: JSON.stringify({ month: '2026-11', totalMonthlyRevenue: 1000 }),
    });
    assert.equal(badCors.status, 403);

    // 3. Forgot-password never leaks recoveryCode and handles unknown vs known uniformly
    const fpKnown = await apiJson('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    const fpUnknown = await apiJson('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'nobody-here@example.com' }),
    });
    assert.equal(fpKnown.status, 200);
    assert.equal(fpUnknown.status, 200);
    assert.equal('recoveryCode' in fpKnown.body, false);
    assert.deepEqual(fpKnown.body, fpUnknown.body);

    // 4. Reset-password rejects 5 invalid attempts then locks/invalidates token (429)
    const user = getDbState().users.find((u) => u.email === email)!;
    assert.ok(user.resetTokenHash);
    for (let i = 0; i < 5; i++) {
      const badReset = await apiJson('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email,
          recoveryCode: `WRONG${i}`,
          newPassword: 'StrongPassword9!',
          confirmPassword: 'StrongPassword9!',
        }),
      });
      assert.equal(badReset.status, 400);
    }
    const lockedReset = await apiJson('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email,
        recoveryCode: 'WRONG5',
        newPassword: 'StrongPassword9!',
        confirmPassword: 'StrongPassword9!',
      }),
    });
    assert.equal(lockedReset.status, 429);

    // Re-set a valid token directly to confirm positive timingSafeHexMatch path
    user.resetTokenHash = crypto.createHash('sha256').update('VALID123').digest('hex');
    user.resetTokenExpiresAt = Date.now() + 60_000;
    user.resetAttempts = 0;
    const validReset = await apiJson('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email,
        recoveryCode: 'valid123',
        newPassword: 'NewStrongPassword8!',
        confirmPassword: 'NewStrongPassword8!',
      }),
    });
    assert.equal(validReset.status, 200);

    // 5. Reject impossible calendar dates in quick ledger
    const badDate = await apiJson('/api/ledger/quick', {
      method: 'POST',
      token,
      body: JSON.stringify({ date: '2026-02-31', totalMonthlyRevenue: 5000 }),
    });
    assert.equal(badDate.status, 400);
    assert.match(badDate.body.error, /entry date is invalid/i);

    // 6. Reject legacy binary .xls explicitly
    const legacyXls = await apiJson('/api/upload/parse', {
      method: 'POST',
      token,
      body: JSON.stringify({
        filename: 'legacy.xls',
        contentBase64: Buffer.from('D0CF11E0', 'hex').toString('base64'),
      }),
    });
    assert.equal(legacyXls.status, 400);
    assert.match(legacyXls.body.error, /Legacy binary \.xls/i);

    // 7. Concurrent saveDb calls coalesce without rejecting
    await Promise.all([saveDb(), saveDb(), saveDb(bizId)]);
  } finally {
    const db = getDbState();
    delete db.businesses[bizId];
    delete db.audits[bizId];
    db.users = db.users.filter((u) => u.businessId !== bizId);
    flushDbSync();
    resetAuthRateLimitForTests();
  }
});

