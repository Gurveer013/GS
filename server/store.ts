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
let pendingFlush = false;

function ensureLoaded() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      state = {
        users: parsed.users || [],
        businesses: parsed.businesses || {},
        audits: parsed.audits || {},
      };
      return;
    } catch {
      // If file is corrupted, initialize clean state
    }
  }
  state = { users: [], businesses: {}, audits: {} };
  scheduleBackgroundPersist();
}

async function persistStateAsync(): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(state), 'utf8');
  await fs.promises.rename(tmpFile, DB_FILE);
}

function scheduleBackgroundPersist(): void {
  if (pendingFlush) return;
  pendingFlush = true;
  writeQueue = writeQueue
    .then(async () => {
      pendingFlush = false;
      await persistStateAsync();
    })
    .catch(() => {
      pendingFlush = false;
    });
}

export function saveDb(): Promise<void> {
  scheduleBackgroundPersist();
  return Promise.resolve();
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
  const cleanName = input.name.trim();
  if (!cleanName) return null;

  const existing =
    (input.productId ? ds.products.find((p) => p.id === input.productId) : undefined) ||
    ds.products.find((p) => p.name.trim().toLowerCase() === cleanName.toLowerCase());

  const now = new Date().toISOString();

  if (existing) {
    existing.name = cleanName;
    if (input.sku !== undefined && input.sku.trim()) existing.sku = input.sku.trim();
    if (input.category !== undefined && input.category.trim()) existing.category = input.category.trim();
    if (input.sellingPrice !== undefined && input.sellingPrice !== null && Number.isFinite(input.sellingPrice)) {
      existing.sellingPrice = input.sellingPrice;
    }
    if (input.purchaseCost !== undefined && input.purchaseCost !== null && Number.isFinite(input.purchaseCost)) {
      existing.purchaseCost = input.purchaseCost;
    }
    if (input.stockQty !== undefined && input.stockQty !== null && Number.isFinite(input.stockQty)) {
      existing.stockQty = input.stockQty;
    }
    if (input.reorderLevel !== undefined && input.reorderLevel !== null && Number.isFinite(input.reorderLevel)) {
      existing.reorderLevel = input.reorderLevel;
    }
    existing.updatedAt = now;
    return existing;
  }

  const created: ProductRecord = {
    id: generateId('prod'),
    businessId,
    name: cleanName,
    sku: input.sku?.trim() || undefined,
    category: input.category?.trim() || 'Retail',
    sellingPrice:
      input.sellingPrice !== undefined && input.sellingPrice !== null && Number.isFinite(input.sellingPrice)
        ? input.sellingPrice
        : null,
    purchaseCost:
      input.purchaseCost !== undefined && input.purchaseCost !== null && Number.isFinite(input.purchaseCost)
        ? input.purchaseCost
        : null,
    stockQty:
      input.stockQty !== undefined && input.stockQty !== null && Number.isFinite(input.stockQty)
        ? input.stockQty
        : null,
    reorderLevel:
      input.reorderLevel !== undefined && input.reorderLevel !== null && Number.isFinite(input.reorderLevel)
        ? input.reorderLevel
        : null,
    updatedAt: now,
  };
  ds.products.push(created);
  return created;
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
  item: Partial<ActionItem> & { insightKey: string; title: string }
): ActionItem | null {
  const ds = state.businesses[businessId];
  if (!ds) return null;
  const now = new Date().toISOString();
  const existing = ds.actions.find(
    (a) => (item.id && a.id === item.id) || a.insightKey === item.insightKey
  );
  if (existing) {
    if (item.status) existing.status = item.status;
    if (item.notes !== undefined) existing.notes = item.notes;
    if (item.actualOutcome !== undefined) existing.actualOutcome = item.actualOutcome;
    existing.updatedAt = now;
    return existing;
  }
  const created: ActionItem = {
    id: generateId('act'),
    businessId,
    insightKey: item.insightKey,
    title: item.title,
    problem: item.problem || '',
    evidence: item.evidence || '',
    possibleCause: item.possibleCause || '',
    financialImpact: item.financialImpact || '',
    solution: item.solution || '',
    priorityScore: item.priorityScore ?? 70,
    priority: item.priority || 'Medium',
    difficulty: item.difficulty || 'Medium',
    estimatedImprovement: item.estimatedImprovement || '',
    timeframe: item.timeframe || '14–30 days',
    successMeasurement: item.successMeasurement || '',
    status: item.status || 'pending',
    notes: item.notes || '',
    actualOutcome: item.actualOutcome,
    createdAt: now,
    updatedAt: now,
  };
  ds.actions.unshift(created);
  return created;
}
