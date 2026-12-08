import {
  buildAnalyticsSnapshot,
  computeQuantityFromRevenue,
  formatCurrency,
} from './analyticsEngine.ts';
import {
  applyColumnMappings,
  type ColumnMapping,
  detectColumnMappings,
  isValidCalendarDate,
} from './dataProcessor.ts';
import type {
  ActionItem,
  ActionStatus,
  AnalyticsSnapshot,
  BusinessDataset,
  GstConfig,
  LedgerTransaction,
  MarketingCampaign,
  ProductRecord,
  Role,
} from './types.ts';

export const MAX_UPLOAD_ROWS = 10000;

export function isValidIsoDate(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function redactDatasetForRole(ds: BusinessDataset, role: Role): BusinessDataset {
  if (role === 'owner') return ds;

  if (role === 'employee') {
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

export function upsertProductInDataset(
  ds: BusinessDataset,
  input: {
    productId?: string;
    name: string;
    sku?: string;
    category?: string;
    sellingPrice?: number | null;
    purchaseCost?: number | null;
    stockQty?: number | null;
    reorderLevel?: number | null;
  },
  idFactory: (prefix: string) => string
): ProductRecord | null {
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
    id: idFactory('prod'),
    businessId: ds.business.id,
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

export interface QuickLedgerPayload {
  month?: unknown;
  year?: unknown;
  date?: unknown;
  totalMonthlyRevenue?: unknown;
  replaceExisting?: unknown;
  customerName?: unknown;
  items?: unknown;
  expenseAmount?: unknown;
  expenseCategory?: unknown;
  expenseDescription?: unknown;
  gstRate?: unknown;
}

function parseFiniteNum(val: unknown): number | null {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : NaN;
}

export function applyQuickLedgerToDataset(
  ds: BusinessDataset,
  payload: QuickLedgerPayload,
  idFactory: (prefix: string) => string
): { error?: string; addedCount: number; cleanDate: string; cleanMonth: string | null; syncedLines: number } {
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
  } = payload || {};

  let cleanMonth: string | null = null;
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month.trim())) {
    const yNum = Number(month.trim().slice(0, 4));
    const mNum = Number(month.trim().slice(5, 7));
    if (isValidCalendarDate(yNum, mNum, 1)) cleanMonth = month.trim();
  } else if (
    year !== undefined &&
    month !== undefined &&
    /^\d{4}$/.test(String(year).trim()) &&
    /^\d{1,2}$/.test(String(month).trim())
  ) {
    const yNum = Number(String(year).trim());
    const mNum = Number(month);
    if (isValidCalendarDate(yNum, mNum, 1)) {
      cleanMonth = `${String(yNum).padStart(4, '0')}-${String(mNum).padStart(2, '0')}`;
    }
  }

  if (date !== undefined && date !== null && date !== '' && !isValidIsoDate(date)) {
    return {
      error: 'Provided entry date is invalid. Use YYYY-MM-DD.',
      addedCount: 0,
      cleanDate: '',
      cleanMonth,
      syncedLines: 0,
    };
  }

  const cleanDate = cleanMonth
    ? `${cleanMonth}-01`
    : isValidIsoDate(date)
      ? date.trim()
      : `${new Date().toISOString().slice(0, 7)}-01`;

  const monthlyRevTotal = parseFiniteNum(totalMonthlyRevenue);
  if (monthlyRevTotal !== null && (Number.isNaN(monthlyRevTotal) || monthlyRevTotal < 0)) {
    return { error: 'Total Revenue per Month must be a non-negative number.', addedCount: 0, cleanDate, cleanMonth, syncedLines: 0 };
  }

  const parsedExpense = parseFiniteNum(expenseAmount);
  if (parsedExpense !== null && (Number.isNaN(parsedExpense) || parsedExpense < 0)) {
    return { error: 'Expense amount must be a non-negative number.', addedCount: 0, cleanDate, cleanMonth, syncedLines: 0 };
  }

  const parsedGst = parseFiniteNum(gstRate);
  if (parsedGst !== null && (Number.isNaN(parsedGst) || parsedGst < 0 || parsedGst > 100)) {
    return { error: 'GST rate must be between 0 and 100%.', addedCount: 0, cleanDate, cleanMonth, syncedLines: 0 };
  }
  const defaultGst = parsedGst !== null ? parsedGst : ds.gstConfig.defaultRate;

  const productLines = Array.isArray(items) ? (items as Array<Record<string, unknown>>) : [];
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
    const revenuePerProduct = parseFiniteNum(line?.revenuePerProduct);
    const pricePerProduct = parseFiniteNum(line?.pricePerProduct);
    const unitCost = parseFiniteNum(line?.purchaseCost);
    const explicitQty = parseFiniteNum(line?.quantity);

    if (!productName && revenuePerProduct === null && pricePerProduct === null && explicitQty === null) {
      continue;
    }

    if (
      (revenuePerProduct !== null && (Number.isNaN(revenuePerProduct) || revenuePerProduct < 0)) ||
      (pricePerProduct !== null && (Number.isNaN(pricePerProduct) || pricePerProduct < 0)) ||
      (unitCost !== null && (Number.isNaN(unitCost) || unitCost < 0)) ||
      (explicitQty !== null && (Number.isNaN(explicitQty) || explicitQty < 0))
    ) {
      return {
        error: 'Revenue, Price per Product, and Cost must be non-negative numbers.',
        addedCount: 0,
        cleanDate,
        cleanMonth,
        syncedLines: 0,
      };
    }

    let lineRev: number | null = null;
    let computedQty: number | null = null;

    if (revenuePerProduct !== null) {
      if (revenuePerProduct > 0 && (pricePerProduct === null || pricePerProduct <= 0)) {
        return {
          error: `Enter a Price per Product greater than 0 to auto-generate quantity${productName ? ` for "${productName}"` : ''}.`,
          addedCount: 0,
          cleanDate,
          cleanMonth,
          syncedLines: 0,
        };
      }
      lineRev = Math.round(revenuePerProduct * 100) / 100;
      computedQty =
        pricePerProduct !== null && pricePerProduct > 0 ? computeQuantityFromRevenue(lineRev, pricePerProduct) : 0;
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
    return {
      error: 'Product revenues exceed Total Revenue per Month. Increase Total Revenue per Month or lower product revenues.',
      addedCount: 0,
      cleanDate,
      cleanMonth,
      syncedLines: 0,
    };
  }

  const hasAnyContent =
    (monthlyRevTotal !== null && monthlyRevTotal > 0) ||
    (parsedExpense !== null && parsedExpense > 0) ||
    validatedLines.some((l) => Boolean(l.productName) || (l.revenuePerProduct !== null && l.revenuePerProduct > 0));

  if (!hasAnyContent) {
    return {
      error: 'Enter Total Revenue per Month, a product entry, or an expense amount.',
      addedCount: 0,
      cleanDate,
      cleanMonth,
      syncedLines: 0,
    };
  }

  if (replaceExisting === true) {
    ds.transactions = [];
    ds.products = [];
    ds.campaigns = [];
    ds.actions = [];
    ds.uploadBatches = [];
    ds.business.name = ds.business.name.replace(/\s*\(Sample\)$/i, '') || ds.business.name;
  }

  const orderId = idFactory('ORD');
  const cleanCust = typeof customerName === 'string' && customerName.trim() ? customerName.trim() : undefined;
  const custId = cleanCust ? `cust-${cleanCust.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined;
  let addedCount = 0;

  for (const line of validatedLines) {
    const syncedProd = line.productName
      ? upsertProductInDataset(
          ds,
          {
            name: line.productName,
            sellingPrice: line.pricePerProduct,
            purchaseCost: line.unitCost,
          },
          idFactory
        )
      : null;

    if (line.revenuePerProduct !== null && line.revenuePerProduct > 0 && line.quantity !== null && line.quantity > 0) {
      const tx: LedgerTransaction = {
        id: idFactory('tx'),
        businessId: ds.business.id,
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
        isTaxable: defaultGst !== 0,
        customerName: cleanCust,
        customerId: custId,
        orderId,
        source: 'quick-ledger',
      };
      ds.transactions.push(tx);
      addedCount++;
    }
  }

  if (monthlyRevTotal !== null && monthlyRevTotal - productRevenueSum > 0.01) {
    const remainder = Math.round((monthlyRevTotal - productRevenueSum) * 100) / 100;
    ds.transactions.push({
      id: idFactory('tx'),
      businessId: ds.business.id,
      date: cleanDate,
      type: 'sale',
      category: 'Retail Sale',
      description: productRevenueSum > 0 ? 'Unallocated Monthly Revenue' : 'Monthly Total Revenue',
      amount: remainder,
      gstRate: defaultGst,
      isTaxable: defaultGst !== 0,
      customerName: cleanCust,
      customerId: custId,
      orderId,
      source: 'quick-ledger',
    });
    addedCount++;
  }

  if (parsedExpense !== null && parsedExpense > 0) {
    ds.transactions.push({
      id: idFactory('tx'),
      businessId: ds.business.id,
      date: cleanDate,
      type: 'expense',
      category:
        typeof expenseCategory === 'string' && expenseCategory.trim()
          ? expenseCategory.trim()
          : 'Operating Expense',
      description:
        typeof expenseDescription === 'string' && expenseDescription.trim()
          ? expenseDescription.trim()
          : 'Monthly Expense',
      amount: Math.round(parsedExpense * 100) / 100,
      gstRate: defaultGst,
      isTaxable: defaultGst !== 0,
      source: 'quick-ledger',
    });
    addedCount++;
  }

  ds.business.isDemo = false;
  return { addedCount, cleanDate, cleanMonth, syncedLines: validatedLines.length };
}

export function commitUploadBatchToDataset(
  ds: BusinessDataset,
  input: {
    filename: string;
    fileType: string;
    rawRows: Record<string, string>[];
    mappings: ColumnMapping;
    replaceExisting?: boolean;
    deduplicate?: boolean;
  },
  idFactory: (prefix: string) => string
): {
  error?: string;
  importSummary?: { importedCount: number; skippedRows: number; dataQualityScore: number };
} {
  if (input.rawRows.length > MAX_UPLOAD_ROWS) {
    return { error: `Upload exceeds maximum supported limit of ${MAX_UPLOAD_ROWS} rows.` };
  }

  const preview = detectColumnMappings(Object.keys(input.rawRows[0] || {}), input.rawRows);
  const normalized = applyColumnMappings(input.rawRows, input.mappings, input.deduplicate !== false);

  if (normalized.transactions.length === 0) {
    return {
      error:
        'Zero valid financial rows remained after applying mappings. Please check your Revenue/Expense/Amount column selection.',
    };
  }

  if (input.replaceExisting) {
    ds.transactions = [];
    ds.products = [];
    ds.uploadBatches = [];
  }

  const batchId = idFactory('batch');
  for (const item of normalized.transactions) {
    let productId: string | undefined;
    if (item.productName) {
      const prod = upsertProductInDataset(
        ds,
        {
          name: item.productName,
          category: item.category,
          sellingPrice: item.unitPrice ?? null,
          purchaseCost: item.unitCost ?? null,
          stockQty: item.stockQty ?? null,
        },
        idFactory
      );
      productId = prod?.id;
    }

    ds.transactions.push({
      id: idFactory('tx'),
      businessId: ds.business.id,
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
      customerId: item.customerName
        ? `cust-${item.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : undefined,
      source: 'upload',
      batchId,
    });
  }

  ds.uploadBatches.push({
    id: batchId,
    businessId: ds.business.id,
    filename: input.filename,
    fileType: input.fileType,
    uploadedAt: new Date().toISOString(),
    rawRowCount: input.rawRows.length,
    cleanRowCount: normalized.transactions.length,
    duplicateCount: preview.duplicateCount,
    missingValueCount: preview.missingValueCount,
    unusualValueCount: preview.unusualValueCount,
    dataQualityScore: preview.dataQualityScore,
    columnMappings: input.mappings as Record<string, string>,
    warnings: [...preview.warnings, ...normalized.warnings, ...normalized.autoCorrections],
    rawPreview: input.rawRows.slice(0, 6),
  });

  ds.business.isDemo = false;
  return {
    importSummary: {
      importedCount: normalized.transactions.length,
      skippedRows: normalized.skippedRows,
      dataQualityScore: preview.dataQualityScore,
    },
  };
}

export function validateActionStatus(status: unknown): ActionStatus | null {
  if (status === 'pending' || status === 'in_progress' || status === 'completed') {
    return status;
  }
  return null;
}

export function validateGstConfigPatch(
  body: Record<string, unknown>,
  businessId: string
): { config?: Partial<GstConfig>; error?: string } {
  const rateRaw = body.defaultRate;
  const parsedRate = rateRaw === undefined || rateRaw === null || rateRaw === '' ? 18 : Number(rateRaw);
  if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
    return { error: 'Default GST rate must be between 0% and 100%.' };
  }

  let purchaseOverride: number | null = null;
  if (
    body.taxablePurchaseOverride !== '' &&
    body.taxablePurchaseOverride !== null &&
    body.taxablePurchaseOverride !== undefined
  ) {
    const n = Number(body.taxablePurchaseOverride);
    if (!Number.isFinite(n) || n < 0) {
      return { error: 'Taxable purchase override must be a non-negative number.' };
    }
    purchaseOverride = n;
  }

  const registrationStatus =
    body.registrationStatus === 'composition' || body.registrationStatus === 'unregistered'
      ? body.registrationStatus
      : 'regular';

  const supplyType = body.supplyType === 'inter_state' ? 'inter_state' : 'intra_state';

  return {
    config: {
      businessId,
      registrationStatus,
      defaultRate: parsedRate,
      supplyType,
      gstinNote: typeof body.gstinNote === 'string' ? body.gstinNote.trim().slice(0, 120) : undefined,
      taxablePurchaseOverride: purchaseOverride,
    },
  };
}

export function validateCampaignPayload(body: Record<string, unknown>): {
  campaign?: Omit<MarketingCampaign, 'id' | 'businessId' | 'createdAt'>;
  error?: string;
} {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const channel = typeof body.channel === 'string' ? body.channel.trim() : '';
  if (!name) return { error: 'Campaign name is required.' };
  if (!channel) return { error: 'Marketing channel is required.' };

  const numBudget = Number(body.budget ?? 0);
  const numExp = Number(body.expenditure ?? 0);
  if (!Number.isFinite(numBudget) || numBudget < 0 || !Number.isFinite(numExp) || numExp < 0) {
    return { error: 'Budget and expenditure must be valid non-negative numbers.' };
  }

  const toNonNegNullable = (v: unknown, label: string): { value: number | null; err?: string } => {
    if (v === '' || v === null || v === undefined) return { value: null };
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
      return { value: null, err: `${label} must be a non-negative number.` };
    }
    return { value: n };
  };

  const leads = toNonNegNullable(body.leadsGenerated, 'Leads generated');
  const custs = toNonNegNullable(body.newCustomers, 'New customers');
  const orders = toNonNegNullable(body.ordersGenerated, 'Orders generated');
  const attrRev = toNonNegNullable(body.attributedRevenue, 'Attributed revenue');
  const firstErr = leads.err || custs.err || orders.err || attrRev.err;
  if (firstErr) return { error: firstErr };

  const todayIso = new Date().toISOString().slice(0, 10);
  const startDate =
    body.startDate === undefined || body.startDate === ''
      ? todayIso
      : isValidIsoDate(body.startDate)
        ? body.startDate.trim()
        : null;
  const endDate =
    body.endDate === undefined || body.endDate === ''
      ? todayIso
      : isValidIsoDate(body.endDate)
        ? body.endDate.trim()
        : null;
  if (!startDate || !endDate) {
    return { error: 'Campaign start and end dates must be valid calendar dates (YYYY-MM-DD).' };
  }
  if (endDate < startDate) {
    return { error: 'Campaign end date cannot be earlier than start date.' };
  }

  return {
    campaign: {
      name: name.slice(0, 120),
      channel: channel.slice(0, 60),
      startDate,
      endDate,
      budget: numBudget,
      expenditure: numExp,
      leadsGenerated: leads.value,
      newCustomers: custs.value,
      ordersGenerated: orders.value,
      attributedRevenue: attrRev.value,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : undefined,
    },
  };
}

export function buildLocalAssistantReply(
  ds: BusinessDataset,
  activeRole: Role,
  snapshotInput?: AnalyticsSnapshot
) {
  const scoped = redactDatasetForRole(ds, activeRole);
  const snapshot = snapshotInput || buildAnalyticsSnapshot(scoped);
  const curr = ds.business.currency;
  const lowStock = snapshot.products.filter(
    (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
  );
  if (activeRole === 'employee') {
    return {
      answer:
        lowStock.length > 0
          ? `Inventory check: ${lowStock.length} item(s) need restocking: ${lowStock.map((p) => `${p.name} (${p.stockQty} left)`).join(', ')}.`
          : `All ${snapshot.products.length} tracked inventory products are currently well-stocked.`,
      mode: 'deterministic-fallback' as const,
      referencedMetrics: [
        { label: 'Tracked SKUs', value: String(snapshot.products.length), classification: 'Actual Data' },
        { label: 'Low Stock Alerts', value: String(lowStock.length), classification: 'Calculated Result' },
      ],
      missingDataNotes: [],
    };
  }
  return {
    answer: `${ds.business.name} recorded ${formatCurrency(snapshot.kpis.totalRevenue, curr)} revenue across ${snapshot.kpis.orderCount} orders. ${
      activeRole === 'owner'
        ? `Net profit is ${formatCurrency(snapshot.kpis.netProfit, curr)} (${snapshot.kpis.netMarginPct?.toFixed(1) ?? '0'}% margin).`
        : `Top product: ${snapshot.products[0]?.name || 'N/A'}.`
    }`,
    mode: 'deterministic-fallback' as const,
    referencedMetrics: [
      {
        label: 'Total Revenue',
        value: formatCurrency(snapshot.kpis.totalRevenue, curr),
        classification: 'Calculated Result',
      },
    ],
    missingDataNotes: snapshot.dataAvailability.missingCapabilities,
  };
}

export function buildScopedActionItem(
  existingList: ActionItem[],
  body: Record<string, unknown>,
  businessId: string,
  idFactory: (prefix: string) => string
): { item?: ActionItem; error?: string } {
  const insightKey = typeof body.insightKey === 'string' ? body.insightKey.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!insightKey || !title) {
    return { error: 'insightKey and title are required.' };
  }

  let status: ActionStatus = 'pending';
  if (body.status !== undefined) {
    const parsed = validateActionStatus(body.status);
    if (!parsed) {
      return { error: 'Invalid status. Allowed values: pending, in_progress, completed.' };
    }
    status = parsed;
  }

  const now = new Date().toISOString();
  const existing = existingList.find(
    (a) => (body.id && a.id === body.id) || a.insightKey === insightKey
  );
  if (existing) {
    if (body.status !== undefined) existing.status = status;
    if (body.notes !== undefined) existing.notes = String(body.notes).slice(0, 800);
    if (body.actualOutcome !== undefined) existing.actualOutcome = String(body.actualOutcome).slice(0, 500);
    existing.updatedAt = now;
    return { item: existing };
  }

  const priority =
    body.priority === 'Critical' || body.priority === 'High' || body.priority === 'Medium' || body.priority === 'Low'
      ? body.priority
      : 'Medium';
  const difficulty =
    body.difficulty === 'Low' || body.difficulty === 'Medium' || body.difficulty === 'High'
      ? body.difficulty
      : 'Medium';

  const created: ActionItem = {
    id: idFactory('act'),
    businessId,
    insightKey,
    title: title.slice(0, 160),
    problem: String(body.problem || '').slice(0, 400),
    evidence: String(body.evidence || '').slice(0, 400),
    possibleCause: String(body.possibleCause || '').slice(0, 400),
    financialImpact: String(body.financialImpact || '').slice(0, 400),
    solution: String(body.solution || '').slice(0, 400),
    priorityScore: Number.isFinite(Number(body.priorityScore)) ? Number(body.priorityScore) : 70,
    priority,
    difficulty,
    estimatedImprovement: String(body.estimatedImprovement || '').slice(0, 200),
    timeframe: String(body.timeframe || '14–30 days').slice(0, 60),
    successMeasurement: String(body.successMeasurement || '').slice(0, 250),
    status,
    notes: String(body.notes || '').slice(0, 800),
    actualOutcome: body.actualOutcome ? String(body.actualOutcome).slice(0, 500) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  existingList.unshift(created);
  return { item: created };
}
