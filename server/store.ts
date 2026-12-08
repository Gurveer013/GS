import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type {
  ActionItem,
  AuditRecord,
  BusinessDataset,
  GstConfig,
  MarketingCampaign,
  ProductRecord,
  Role,
} from '../src/shared/types.ts';
import { createEmptyDataset, createSampleDataset } from '../src/shared/sampleDataset.ts';
import { buildScopedActionItem, upsertProductInDataset } from '../src/shared/workspaceService.ts';

export interface StoredUser {
  id: string;
  businessId: string;
  fullName: string;
  email: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  mustChangePassword: boolean;
  resetTokenHash?: string;
  resetTokenExpiresAt?: number;
  resetAttempts?: number;
  createdAt: string;
  lastLoginAt?: string;
}

export interface DatabaseState {
  users: StoredUser[];
  businesses: Record<string, BusinessDataset>;
  audits: Record<string, AuditRecord[]>;
}

function resolveWritableDataDir(): string {
  const localDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'pizpredict-data');
    try {
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    } catch {
      // in-memory fallback
    }
    return tmpDir;
  }
}

const DATA_DIR = resolveWritableDataDir();
const DB_FILE = path.join(DATA_DIR, 'pizpredict-store.json');

let state: DatabaseState = {
  users: [],
  businesses: {},
  audits: {},
};

let writeQueue: Promise<void> = Promise.resolve();
let dirty = false;
let activeWritePromise: Promise<void> | null = null;

function ensureLoaded() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      state = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        businesses: parsed.businesses && typeof parsed.businesses === 'object' ? parsed.businesses : {},
        audits: parsed.audits && typeof parsed.audits === 'object' ? parsed.audits : {},
      };
      return;
    } catch (err) {
      const backupFile = path.join(DATA_DIR, `pizpredict-store.corrupt.${Date.now()}.json`);
      try {
        fs.copyFileSync(DB_FILE, backupFile);
        console.warn(`[store] Corrupt database file backed up to ${path.basename(backupFile)}.`, err instanceof Error ? err.message : '');
      } catch {
        // ignore backup error
      }
    }
  }
  state = { users: [], businesses: {}, audits: {} };
  void scheduleBackgroundPersist();
}

async function persistStateAsync(): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const serialized = JSON.stringify(state);
  try {
    await fs.promises.writeFile(tmpFile, serialized, 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) await fs.promises.unlink(tmpFile);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function scheduleBackgroundPersist(): Promise<void> {
  dirty = true;
  if (activeWritePromise) {
    return activeWritePromise;
  }
  activeWritePromise = writeQueue
    .then(async () => {
      while (dirty) {
        dirty = false;
        await persistStateAsync();
      }
    })
    .finally(() => {
      activeWritePromise = null;
    });
  writeQueue = activeWritePromise.catch(() => undefined);
  return activeWritePromise;
}

const businessVersions = new Map<string, number>();

export function getBusinessVersion(businessId: string): number {
  return businessVersions.get(businessId) ?? 1;
}

export function bumpBusinessVersion(businessId: string): number {
  const next = getBusinessVersion(businessId) + 1;
  businessVersions.set(businessId, next);
  return next;
}

export function saveDb(businessId?: string): Promise<void> {
  if (businessId) bumpBusinessVersion(businessId);
  return scheduleBackgroundPersist();
}

export function flushDbSync(): void {
  dirty = false;
  const tmpFile = `${DB_FILE}.${process.pid}.flush.tmp`;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(tmpFile, JSON.stringify(state), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

ensureLoaded();

export function getDbState(): DatabaseState {
  return state;
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export function getBusinessDataset(businessId: string): BusinessDataset | undefined {
  return state.businesses[businessId];
}

export function createBusinessWithSampleOrEmpty(
  businessId: string,
  businessName: string,
  category: string,
  useSample: boolean
): BusinessDataset {
  const ds = useSample
    ? createSampleDataset(businessId, businessName)
    : createEmptyDataset(businessId, businessName, category);
  ds.business.category = category || ds.business.category;
  state.businesses[businessId] = ds;
  state.audits[businessId] = [];
  return ds;
}

export function ensureDemoBusiness(demoBusinessId: string): BusinessDataset {
  if (!state.businesses[demoBusinessId]) {
    state.businesses[demoBusinessId] = createSampleDataset(demoBusinessId, 'UrbanCart Retail Mart (Sample)');
    state.audits[demoBusinessId] = [
      {
        id: generateId('aud'),
        businessId: demoBusinessId,
        actorId: 'workspace-system',
        actorName: 'Workspace Initializer',
        actorRole: 'owner',
        action: 'SAMPLE_DATASET_INITIALIZED',
        target: 'UrbanCart Retail Mart',
        details: 'Loaded 14-month fictional retail dataset for evaluation.',
        timestamp: new Date().toISOString(),
      },
    ];
    scheduleBackgroundPersist();
  }
  return state.businesses[demoBusinessId];
}

export function upsertProductSync(
  businessId: string,
  input: {
    productId?: string;
    name: string;
    sku?: string;
    category?: string;
    sellingPrice?: number | null;
    purchaseCost?: number | null;
    stockQty?: number | null;
    reorderLevel?: number | null;
  }
): ProductRecord | null {
  const ds = state.businesses[businessId];
  if (!ds) return null;
  return upsertProductInDataset(ds, input, generateId);
}

export function addAuditRecord(
  businessId: string,
  actor: { id: string; fullName: string; role: Role },
  action: string,
  target: string,
  details: string
): AuditRecord {
  if (!state.audits[businessId]) state.audits[businessId] = [];
  const rec: AuditRecord = {
    id: generateId('aud'),
    businessId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    target,
    details,
    timestamp: new Date().toISOString(),
  };
  state.audits[businessId].unshift(rec);
  if (state.audits[businessId].length > 200) {
    state.audits[businessId] = state.audits[businessId].slice(0, 200);
  }
  return rec;
}

export function getAudits(businessId: string): AuditRecord[] {
  return state.audits[businessId] || [];
}

export function addMarketingCampaign(
  businessId: string,
  campaign: Omit<MarketingCampaign, 'id' | 'businessId' | 'createdAt'>
): MarketingCampaign | null {
  const ds = state.businesses[businessId];
  if (!ds) return null;
  const created: MarketingCampaign = {
    ...campaign,
    id: generateId('camp'),
    businessId,
    createdAt: new Date().toISOString(),
  };
  ds.campaigns.unshift(created);
  return created;
}

export function updateGstConfig(businessId: string, patch: Partial<GstConfig>): GstConfig | null {
  const ds = state.businesses[businessId];
  if (!ds) return null;
  ds.gstConfig = { ...ds.gstConfig, ...patch, businessId };
  return ds.gstConfig;
}

export function upsertActionItem(
  businessId: string,
  item: Record<string, unknown>
): { action: ActionItem | null; error?: string } {
  const ds = state.businesses[businessId];
  if (!ds) return { action: null, error: 'Business not found.' };
  const result = buildScopedActionItem(ds.actions, item, businessId, generateId);
  if (result.error || !result.item) {
    return { action: null, error: result.error };
  }
  return { action: result.item };
}
