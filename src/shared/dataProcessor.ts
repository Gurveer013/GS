import { computeQuantityFromRevenue } from './analyticsEngine.ts';

export interface ColumnMapping {
  date?: string;
  type?: string;
  amount?: string;
  revenue?: string;
  expense?: string;
  category?: string;
  description?: string;
  productName?: string;
  quantity?: string;
  pricePerProduct?: string;
  purchaseCost?: string;
  stockQty?: string;
  customerName?: string;
  gstRate?: string;
}

export interface ParsedUploadPreview {
  headers: string[];
  rawRows: Record<string, string>[];
  suggestedMappings: ColumnMapping;
  ambiguousFields: string[];
  duplicateCount: number;
  missingValueCount: number;
  unusualValueCount: number;
  dataQualityScore: number;
  warnings: string[];
}

export interface NormalizedImportResult {
  transactions: Array<{
    date: string;
    type: 'sale' | 'expense';
    category: string;
    description: string;
    productName?: string;
    quantity?: number | null;
    unitPrice?: number | null;
    unitCost?: number | null;
    amount: number;
    gstRate?: number | null;
    customerName?: string;
    stockQty?: number | null;
  }>;
  skippedRows: number;
  autoCorrections: string[];
  warnings: string[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function normalizeDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (!isValidCalendarDate(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // YYYY-MM or YYYY/MM
  const ymMatch = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymMatch) {
    const y = Number(ymMatch[1]);
    const m = Number(ymMatch[2]);
    if (isValidCalendarDate(y, m, 1)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
    }
    return null;
  }

  // DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    // Disambiguate DD/MM vs MM/DD: if p1 > 12, definitely DD/MM; if p2 > 12, MM/DD; default DD/MM
    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    }
    if (isValidCalendarDate(y, month, day)) {
      return `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // DD-MMM-YYYY e.g., 15-Oct-2026
  const mmmMatch = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s,](\d{4})$/);
  if (mmmMatch) {
    const day = Number(mmmMatch[1]);
    const month = MONTH_MAP[mmmMatch[2].toLowerCase()];
    const year = Number(mmmMatch[3]);
    if (month && isValidCalendarDate(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    if (y >= 1900 && y <= 2100) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return null;
}

export function parseNumericValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .trim()
    .replace(/[₹$€£,\s]/g, '')
    .replace(/^\((.+)\)$/, '-$1');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (ch === '"') {
      if (inQuotes && csvText[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
      if (current.trim().length > 0) lines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);

  if (lines.length === 0) return { headers: [], rows: [] };

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (c === ',' && !q) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += c;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h, i) => h || `Column_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const values = splitRow(lines[r]);
    if (values.every((v) => v === '')) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

export function detectColumnMappings(headers: string[], rawRows: Record<string, string>[]): ParsedUploadPreview {
  const lowerHeaders = headers.map((h) => ({ orig: h, norm: h.toLowerCase().replace(/[^a-z0-9]/g, '') }));

  const findMatch = (patterns: string[]): string | undefined => {
    for (const pat of patterns) {
      const exact = lowerHeaders.find((h) => h.norm === pat);
      if (exact) return exact.orig;
    }
    for (const pat of patterns) {
      const partial = lowerHeaders.find((h) => h.norm.includes(pat));
      if (partial) return partial.orig;
    }
    return undefined;
  };

  const suggestedMappings: ColumnMapping = {
    date: findMatch(['date', 'transactiondate', 'txdate', 'period', 'orderdate', 'month']),
    type: findMatch(['type', 'txtype', 'entrytype', 'recordtype', 'kind']),
    revenue: findMatch(['revenue', 'sales', 'saleamount', 'totalrevenue', 'income']),
    expense: findMatch(['expense', 'expenses', 'cost', 'spend', 'outflow']),
    amount: findMatch(['amount', 'total', 'value', 'netamount']),
    productName: findMatch(['productname', 'product', 'itemname', 'item', 'sku', 'service']),
    quantity: findMatch(['quantity', 'qty', 'units', 'unitssold', 'count']),
    pricePerProduct: findMatch(['priceperproduct', 'unitprice', 'sellingprice', 'priceperunit', 'rate', 'price']),
    purchaseCost: findMatch(['purchasecost', 'unitcost', 'costprice', 'cogs', 'buyprice']),
    stockQty: findMatch(['stockqty', 'stock', 'inventory', 'available', 'onhand']),
    category: findMatch(['category', 'dept', 'department', 'group', 'expensecategory']),
    description: findMatch(['description', 'desc', 'notes', 'memo', 'details']),
    customerName: findMatch(['customername', 'customer', 'client', 'buyer']),
    gstRate: findMatch(['gstrate', 'gst', 'taxrate', 'tax']),
  };

  const ambiguousFields: string[] = [];
  if (!suggestedMappings.date) ambiguousFields.push('date');
  if (!suggestedMappings.amount && !suggestedMappings.revenue && !suggestedMappings.expense) {
    ambiguousFields.push('amount / revenue / expense');
  }

  // Quality diagnostics
  const seen = new Set<string>();
  let duplicateCount = 0;
  let missingValueCount = 0;
  let unusualValueCount = 0;

  for (const row of rawRows) {
    const sig = JSON.stringify(row);
    if (seen.has(sig)) duplicateCount++;
    else seen.add(sig);

    for (const key of headers) {
      if (row[key] === '' || row[key] === undefined || row[key] === null) {
        missingValueCount++;
      }
    }

    const numCol = suggestedMappings.amount || suggestedMappings.revenue || suggestedMappings.expense;
    if (numCol) {
      const val = parseNumericValue(row[numCol]);
      if (val === null || val < 0) unusualValueCount++;
    }
  }

  const totalCells = Math.max(1, rawRows.length * Math.max(1, headers.length));
  const missingRatio = missingValueCount / totalCells;
  const dupRatio = rawRows.length > 0 ? duplicateCount / rawRows.length : 0;
  const unusualRatio = rawRows.length > 0 ? unusualValueCount / rawRows.length : 0;

  let score = 100 - Math.round(missingRatio * 35 + dupRatio * 25 + unusualRatio * 25);
  if (ambiguousFields.length > 0) score -= 12 * ambiguousFields.length;
  score = Math.max(15, Math.min(100, score));

  const warnings: string[] = [];
  if (duplicateCount > 0) warnings.push(`${duplicateCount} duplicate row(s) detected and flagged.`);
  if (missingValueCount > 0) warnings.push(`${missingValueCount} empty cell(s) detected.`);
  if (unusualValueCount > 0) warnings.push(`${unusualValueCount} row(s) have negative or non-numeric amounts.`);
  if (ambiguousFields.length > 0)
    warnings.push(`Please confirm column mappings for: ${ambiguousFields.join(', ')}.`);

  return {
    headers,
    rawRows,
    suggestedMappings,
    ambiguousFields,
    duplicateCount,
    missingValueCount,
    unusualValueCount,
    dataQualityScore: score,
    warnings,
  };
}

export function applyColumnMappings(
  rawRows: Record<string, string>[],
  mappings: ColumnMapping,
  deduplicate = true
): NormalizedImportResult {
  const transactions: NormalizedImportResult['transactions'] = [];
  const autoCorrections: string[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;
  const seen = new Set<string>();

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (deduplicate) {
      const sig = JSON.stringify(row);
      if (seen.has(sig)) {
        skippedRows++;
        continue;
      }
      seen.add(sig);
    }

    const rawDate = mappings.date ? row[mappings.date] : undefined;
    const normalizedDate = normalizeDateString(rawDate) || new Date().toISOString().slice(0, 10);
    if (rawDate && normalizeDateString(rawDate) && String(rawDate).trim() !== normalizedDate) {
      if (autoCorrections.length < 5) {
        autoCorrections.push(`Normalized date "${rawDate}" -> "${normalizedDate}"`);
      }
    }

    const productName = mappings.productName ? String(row[mappings.productName] || '').trim() || undefined : undefined;
    const quantity = mappings.quantity ? parseNumericValue(row[mappings.quantity]) : null;
    const unitPrice = mappings.pricePerProduct ? parseNumericValue(row[mappings.pricePerProduct]) : null;
    const unitCost = mappings.purchaseCost ? parseNumericValue(row[mappings.purchaseCost]) : null;
    const stockQty = mappings.stockQty ? parseNumericValue(row[mappings.stockQty]) : null;
    const gstRate = mappings.gstRate ? parseNumericValue(row[mappings.gstRate]) : null;
    const customerName = mappings.customerName ? String(row[mappings.customerName] || '').trim() || undefined : undefined;
    const category = mappings.category ? String(row[mappings.category] || '').trim() || 'General' : 'General';
    const description = mappings.description
      ? String(row[mappings.description] || '').trim() || productName || category
      : productName || category;

    const revVal = mappings.revenue ? parseNumericValue(row[mappings.revenue]) : null;
    const expVal = mappings.expense ? parseNumericValue(row[mappings.expense]) : null;
    const amtVal = mappings.amount ? parseNumericValue(row[mappings.amount]) : null;
    const rawType = mappings.type ? String(row[mappings.type] || '').trim().toLowerCase() : '';

    // Handle files that have both Revenue and Expense columns on the same row
    if (mappings.revenue && mappings.expense && revVal !== null && expVal !== null && revVal > 0 && expVal > 0) {
      const derivedQty =
        quantity !== null
          ? quantity
          : computeQuantityFromRevenue(Math.abs(revVal), unitPrice);
      transactions.push({
        date: normalizedDate,
        type: 'sale',
        category,
        description,
        productName,
        quantity: derivedQty,
        unitPrice,
        unitCost,
        amount: Math.abs(revVal),
        gstRate,
        customerName,
        stockQty,
      });
      transactions.push({
        date: normalizedDate,
        type: 'expense',
        category: category === 'General' ? 'Operating Expense' : category,
        description: `${description} (Expense)`,
        amount: Math.abs(expVal),
        gstRate,
      });
      continue;
    }

    let type: 'sale' | 'expense' = 'sale';
    let amount: number | null = null;

    if (rawType.includes('exp') || rawType.includes('cost') || rawType.includes('out')) {
      type = 'expense';
      amount = expVal ?? amtVal;
    } else if (rawType.includes('sale') || rawType.includes('rev') || rawType.includes('inc')) {
      type = 'sale';
      amount = revVal ?? amtVal;
    } else if (expVal !== null && expVal > 0 && (revVal === null || revVal === 0)) {
      type = 'expense';
      amount = expVal;
    } else if (revVal !== null && revVal > 0) {
      type = 'sale';
      amount = revVal;
    } else if (amtVal !== null) {
      if (amtVal < 0) {
        type = 'expense';
        amount = Math.abs(amtVal);
      } else {
        type = 'sale';
        amount = amtVal;
      }
    } else if (quantity !== null && unitPrice !== null) {
      type = 'sale';
      amount = quantity * unitPrice;
    }

    if (amount === null || !Number.isFinite(amount)) {
      skippedRows++;
      if (warnings.length < 5) warnings.push(`Row ${i + 1} skipped: no valid numeric revenue/expense amount.`);
      continue;
    }

    const finalAmount = Math.abs(amount);
    let finalQty = quantity;
    if (type === 'sale' && finalQty === null && unitPrice !== null && unitPrice > 0) {
      finalQty = computeQuantityFromRevenue(finalAmount, unitPrice);
      if (finalQty !== null && autoCorrections.length < 5) {
        autoCorrections.push(`Derived Quantity (${finalQty}) from Revenue / Price per Product`);
      }
    }

    transactions.push({
      date: normalizedDate,
      type,
      category,
      description,
      productName,
      quantity: finalQty,
      unitPrice,
      unitCost,
      amount: finalAmount,
      gstRate,
      customerName,
      stockQty,
    });
  }

  return { transactions, skippedRows, autoCorrections, warnings };
}
