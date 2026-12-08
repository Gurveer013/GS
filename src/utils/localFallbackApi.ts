import { buildAnalyticsSnapshot } from '../shared/analyticsEngine';
import { type ColumnMapping, detectColumnMappings, parseCsvText } from '../shared/dataProcessor';
import { createEmptyDataset, createSampleDataset } from '../shared/sampleDataset';
import type { BusinessDataset, CurrencyCode, Role, UserAccount } from '../shared/types';
import {
  applyQuickLedgerToDataset,
  buildLocalAssistantReply,
  buildScopedActionItem,
  commitUploadBatchToDataset,
  MAX_UPLOAD_ROWS,
  redactDatasetForRole,
  upsertProductInDataset,
  validateCampaignPayload,
  validateGstConfigPatch,
} from '../shared/workspaceService';

const DATASET_STORAGE_KEY = 'pizpredict_local_dataset_v1';
const ROLE_STORAGE_KEY = 'pizpredict_local_role_v1';
const LOCAL_BIZ_ID = 'demo-urbancart-retail';

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function getStoredDataset(): BusinessDataset {
  try {
    const raw = window.localStorage.getItem(DATASET_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BusinessDataset;
      if (parsed && parsed.business && Array.isArray(parsed.transactions) && Array.isArray(parsed.products)) {
        return parsed;
      }
    }
  } catch {
    // fallback to fresh sample dataset
  }
  const sample = createSampleDataset(LOCAL_BIZ_ID, 'UrbanCart Retail Mart (Sample)');
  saveDataset(sample);
  return sample;
}

function saveDataset(ds: BusinessDataset): void {
  try {
    window.localStorage.setItem(DATASET_STORAGE_KEY, JSON.stringify(ds));
  } catch {
    // ignore storage quota errors
  }
}

function getStoredRole(): Role | null {
  try {
    const r = window.localStorage.getItem(ROLE_STORAGE_KEY);
    if (r === 'owner' || r === 'manager' || r === 'employee') return r;
  } catch {
    // ignore
  }
  return null;
}

function saveRole(role: Role | null): void {
  try {
    if (role) window.localStorage.setItem(ROLE_STORAGE_KEY, role);
    else window.localStorage.removeItem(ROLE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function buildUserForRole(role: Role, createdAt: string): UserAccount {
  const roleLabels: Record<Role, string> = {
    owner: 'Business Owner (UrbanCart)',
    manager: 'Store Manager',
    employee: 'Inventory Associate',
  };
  return {
    id: `demo-${role}`,
    businessId: LOCAL_BIZ_ID,
    fullName: roleLabels[role],
    email: `${role}@urbancart.pizpredict.local`,
    role,
    active: true,
    mustChangePassword: false,
    createdAt,
  };
}

function makeHttpError(message: string, status = 400): Error {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

function assertRoleAllowed(role: Role, allowed: Role[]) {
  if (!allowed.includes(role)) {
    throw makeHttpError(
      `Access denied. Your role (${role}) does not have permission for this resource.`,
      403
    );
  }
}

export async function handleLocalFallbackApi<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  if (path === '/api/auth/demo-session' && method === 'POST') {
    const requestedRole: Role =
      body.role === 'manager' || body.role === 'employee' ? body.role : 'owner';
    saveRole(requestedRole);
    const ds = getStoredDataset();
    const user = buildUserForRole(requestedRole, ds.business.createdAt);
    const scopedDataset = redactDatasetForRole(ds, requestedRole);
    return {
      token: `local-session-${requestedRole}`,
      user,
      business: ds.business,
      dataset: scopedDataset,
      snapshot: buildAnalyticsSnapshot(scopedDataset),
    } as T;
  }

  if (path === '/api/auth/session' && method === 'GET') {
    const role = getStoredRole();
    if (!role) {
      return { authenticated: false, user: null, business: null } as T;
    }
    const ds = getStoredDataset();
    const user = buildUserForRole(role, ds.business.createdAt);
    const includeWorkspace = parsedUrl.searchParams.get('includeWorkspace') === '1';
    const scopedDataset = includeWorkspace ? redactDatasetForRole(ds, role) : undefined;
    return {
      authenticated: true,
      user,
      business: ds.business,
      ...(scopedDataset ? { dataset: scopedDataset, snapshot: buildAnalyticsSnapshot(scopedDataset) } : {}),
    } as T;
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    saveRole(null);
    return { ok: true } as T;
  }

  const activeRole = getStoredRole() || 'owner';
  const ds = getStoredDataset();

  if (path === '/api/workspace/bootstrap' && method === 'GET') {
    const scoped = redactDatasetForRole(ds, activeRole);
    return {
      user: buildUserForRole(activeRole, ds.business.createdAt),
      dataset: scoped,
      snapshot: buildAnalyticsSnapshot(scoped),
    } as T;
  }

  if (path === '/api/workspace/load-sample' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const sample = createSampleDataset(ds.business.id, ds.business.name);
    sample.business.currency = ds.business.currency;
    saveDataset(sample);
    return { dataset: sample, snapshot: buildAnalyticsSnapshot(sample) } as T;
  }

  if (path === '/api/workspace/clear' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const empty = createEmptyDataset(
      ds.business.id,
      ds.business.name.replace(/\s*\(Sample\)$/i, '') || 'My Retail Business',
      ds.business.category || 'Retail'
    );
    empty.business.currency = ds.business.currency;
    empty.gstConfig = ds.gstConfig;
    saveDataset(empty);
    return { dataset: empty, snapshot: buildAnalyticsSnapshot(empty) } as T;
  }

  if (path === '/api/workspace/settings' && method === 'PATCH') {
    assertRoleAllowed(activeRole, ['owner']);
    if (typeof body.businessName === 'string' && body.businessName.trim().length >= 2) {
      ds.business.name = body.businessName.trim().slice(0, 100);
    }
    if (typeof body.category === 'string' && body.category.trim().length >= 2) {
      ds.business.category = body.category.trim().slice(0, 60);
    }
    if (typeof body.currency === 'string' && ['INR', 'USD', 'EUR', 'GBP'].includes(body.currency)) {
      ds.business.currency = body.currency as CurrencyCode;
    }
    saveDataset(ds);
    return { business: ds.business, snapshot: buildAnalyticsSnapshot(ds) } as T;
  }

  if (path === '/api/ledger/quick' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const applied = applyQuickLedgerToDataset(ds, body, makeId);
    if (applied.error) throw makeHttpError(applied.error, 400);
    saveDataset(ds);
    return { dataset: ds, snapshot: buildAnalyticsSnapshot(ds), addedCount: applied.addedCount } as T;
  }

  if (path.startsWith('/api/transactions/') && method === 'DELETE') {
    assertRoleAllowed(activeRole, ['owner']);
    const id = path.slice('/api/transactions/'.length);
    ds.transactions = ds.transactions.filter((t) => t.id !== id);
    saveDataset(ds);
    return { dataset: ds, snapshot: buildAnalyticsSnapshot(ds) } as T;
  }

  if (path === '/api/upload/parse' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const filename = String(body.filename || '');
    if (!filename.toLowerCase().endsWith('.csv') && body.fileType !== 'text/csv') {
      throw makeHttpError(
        'In static offline mode, CSV uploads are supported directly. Start the Node server for Excel/PDF parsing.'
      );
    }
    const csvStr =
      typeof body.textContent === 'string' ? body.textContent : atob(String(body.contentBase64 || ''));
    const parsed = parseCsvText(csvStr);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      throw makeHttpError('No structured rows could be extracted from this CSV file.');
    }
    if (parsed.rows.length > MAX_UPLOAD_ROWS) {
      throw makeHttpError(`Upload exceeds maximum supported limit of ${MAX_UPLOAD_ROWS} rows.`);
    }
    return { preview: detectColumnMappings(parsed.headers, parsed.rows) } as T;
  }

  if (path === '/api/upload/commit' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const rawRows = Array.isArray(body.rawRows) ? (body.rawRows as Record<string, string>[]) : [];
    const result = commitUploadBatchToDataset(
      ds,
      {
        filename: String(body.filename || 'uploaded_data.csv').slice(0, 120),
        fileType: String(body.fileType || 'CSV').slice(0, 60),
        rawRows,
        mappings: (body.mappings || {}) as ColumnMapping,
        replaceExisting: Boolean(body.replaceExisting),
        deduplicate: body.deduplicate !== false,
      },
      makeId
    );
    if (result.error || !result.importSummary) {
      throw makeHttpError(result.error || 'Failed to commit uploaded dataset.');
    }
    saveDataset(ds);
    return {
      dataset: ds,
      snapshot: buildAnalyticsSnapshot(ds),
      importSummary: result.importSummary,
    } as T;
  }

  if (path === '/api/inventory' && method === 'GET') {
    assertRoleAllowed(activeRole, ['owner', 'manager', 'employee']);
    const scoped = redactDatasetForRole(ds, activeRole);
    const snapshot = buildAnalyticsSnapshot(scoped);
    return { products: snapshot.products, rawProducts: scoped.products } as T;
  }

  if (path === '/api/inventory' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner', 'manager']);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw makeHttpError('Product name is required.');
    const toNum = (v: unknown) => {
      if (v === '' || v === null || v === undefined) return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) {
        throw makeHttpError('Numeric inventory values must be non-negative.');
      }
      return n;
    };
    const savedProd = upsertProductInDataset(
      ds,
      {
        productId: typeof body.productId === 'string' ? body.productId : undefined,
        name,
        sku: typeof body.sku === 'string' ? body.sku : undefined,
        category: typeof body.category === 'string' ? body.category : undefined,
        sellingPrice: toNum(body.sellingPrice),
        purchaseCost: toNum(body.purchaseCost),
        stockQty: toNum(body.stockQty),
        reorderLevel: toNum(body.reorderLevel),
      },
      makeId
    );
    saveDataset(ds);
    const scoped = redactDatasetForRole(ds, activeRole);
    return { product: savedProd, dataset: scoped, snapshot: buildAnalyticsSnapshot(scoped) } as T;
  }

  if (path.startsWith('/api/inventory/') && method === 'DELETE') {
    assertRoleAllowed(activeRole, ['owner']);
    const id = path.slice('/api/inventory/'.length);
    ds.products = ds.products.filter((p) => p.id !== id);
    saveDataset(ds);
    return { dataset: ds, snapshot: buildAnalyticsSnapshot(ds) } as T;
  }

  if (path === '/api/marketing/campaigns' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const validated = validateCampaignPayload(body);
    if (validated.error || !validated.campaign) {
      throw makeHttpError(validated.error || 'Invalid campaign payload.');
    }
    const created = {
      ...validated.campaign,
      id: makeId('camp'),
      businessId: ds.business.id,
      createdAt: new Date().toISOString(),
    };
    ds.campaigns.unshift(created);
    saveDataset(ds);
    return { campaign: created, dataset: ds, snapshot: buildAnalyticsSnapshot(ds) } as T;
  }

  if (path === '/api/gst/config' && method === 'PUT') {
    assertRoleAllowed(activeRole, ['owner']);
    const validated = validateGstConfigPatch(body, ds.business.id);
    if (validated.error || !validated.config) {
      throw makeHttpError(validated.error || 'Invalid GST configuration.');
    }
    ds.gstConfig = { ...ds.gstConfig, ...validated.config, businessId: ds.business.id };
    saveDataset(ds);
    return { dataset: ds, snapshot: buildAnalyticsSnapshot(ds) } as T;
  }

  if (path === '/api/actions' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner']);
    const result = buildScopedActionItem(ds.actions, body, ds.business.id, makeId);
    if (result.error || !result.item) {
      throw makeHttpError(result.error || 'Failed to update action item.');
    }
    saveDataset(ds);
    return { action: result.item, dataset: ds } as T;
  }

  if (path === '/api/assistant/ask' && method === 'POST') {
    assertRoleAllowed(activeRole, ['owner', 'manager', 'employee']);
    return buildLocalAssistantReply(ds, activeRole) as T;
  }

  throw makeHttpError(`Endpoint ${path} is unavailable in static preview mode.`, 404);
}
