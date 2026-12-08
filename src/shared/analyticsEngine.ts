import type {
  AnalyticsSnapshot,
  BusinessDataset,
  CurrencyCode,
  ForecastHorizon,
  ForecastResult,
  FormulaTrace,
  GstSummaryResult,
  LedgerTransaction,
  MonthlyPeriodSummary,
  ProductAnalytics,
  ProductRecord,
  ProductTrendRank,
  StructuredInsight,
} from './types.ts';

export function safeDiv(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}

export function computeQuantityFromRevenue(
  revenuePerProduct: number | null | undefined,
  pricePerProduct: number | null | undefined
): number | null {
  if (
    revenuePerProduct === null ||
    revenuePerProduct === undefined ||
    pricePerProduct === null ||
    pricePerProduct === undefined ||
    !Number.isFinite(revenuePerProduct) ||
    !Number.isFinite(pricePerProduct) ||
    revenuePerProduct < 0 ||
    pricePerProduct <= 0
  ) {
    return null;
  }
  return Math.round((revenuePerProduct / pricePerProduct) * 100) / 100;
}

export function formatCurrency(amount: number | null | undefined, currency: CurrencyCode = 'INR'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  const localeMap: Record<CurrencyCode, string> = {
    INR: 'en-IN',
    USD: 'en-US',
    EUR: 'de-DE',
    GBP: 'en-GB',
  };
  return new Intl.NumberFormat(localeMap[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits: Math.abs(amount) >= 100 ? 0 : 2,
  }).format(amount);
}

export function formatCompactCurrency(amount: number | null | undefined, currency: CurrencyCode = 'INR'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  const symMap: Record<CurrencyCode, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
  };
  const sym = symMap[currency] || '₹';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (currency === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(1)}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(1)}L`;
    if (abs >= 1e3) return `${sign}${sym}${Math.round(abs / 1e3)}k`;
    return `${sign}${sym}${Math.round(abs)}`;
  }
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${sym}${Math.round(abs / 1e3)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function computeGrowthPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return null;
  return num / denom;
}

/**
 * Exact Product Revenue Ranking Trend Classification (Module 5):
 * - 1 product: Very High
 * - 2 products: highest Very High, lowest Very Low
 * - 3 products: highest Very High, middle Moderate, lowest Very Low
 * - 4+ products:
 *   Highest-revenue: Very High
 *   Second-highest: High
 *   Second-lowest: Low
 *   Lowest-revenue: Very Low
 *   All remaining: Moderate
 * Consistent tie-handling: products with identical revenue (rounded to 2 decimals)
 * share the same tier determined by distinct revenue tiers, and carry `isTied: true` + `tiedWith`.
 */
export function classifyProductRevenueTrends<T extends { name: string; revenue: number }>(
  items: T[]
): Array<T & { trendRank: ProductTrendRank; isTied: boolean; tiedWith: string[] }> {
  if (items.length === 0) return [];

  // Sort deterministically: revenue DESC, name ASC
  const sorted = [...items].sort((a, b) => {
    const diff = b.revenue - a.revenue;
    if (Math.abs(diff) > 0.005) return diff;
    return a.name.localeCompare(b.name);
  });

  // Group by distinct revenue (rounded to 2 decimals)
  const revenueGroups: Array<{ revKey: number; members: T[] }> = [];
  for (const item of sorted) {
    const revKey = Math.round(item.revenue * 100) / 100;
    const existing = revenueGroups.find((g) => Math.abs(g.revKey - revKey) < 0.005);
    if (existing) {
      existing.members.push(item);
    } else {
      revenueGroups.push({ revKey, members: [item] });
    }
  }

  const tierCount = revenueGroups.length;
  const assignTierRank = (groupIdx: number): ProductTrendRank => {
    if (tierCount === 1) return 'Very High';
    if (tierCount === 2) return groupIdx === 0 ? 'Very High' : 'Very Low';
    if (tierCount === 3) {
      if (groupIdx === 0) return 'Very High';
      if (groupIdx === 1) return 'Moderate';
      return 'Very Low';
    }
    if (groupIdx === 0) return 'Very High';
    if (groupIdx === 1) return 'High';
    if (groupIdx === tierCount - 2) return 'Low';
    if (groupIdx === tierCount - 1) return 'Very Low';
    return 'Moderate';
  };

  const result: Array<T & { trendRank: ProductTrendRank; isTied: boolean; tiedWith: string[] }> = [];
  revenueGroups.forEach((group, groupIdx) => {
    const rank = assignTierRank(groupIdx);
    const isTied = group.members.length > 1;
    group.members.forEach((m) => {
      result.push({
        ...m,
        trendRank: rank,
        isTied,
        tiedWith: isTied ? group.members.filter((o) => o.name !== m.name).map((o) => o.name) : [],
      });
    });
  });

  return result;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function addMonths(ym: string, offset: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Deterministic Forecast & Prediction Interval Engine (Part 9)
 * Uses OLS Linear Regression + Optional Multiplicative Seasonality (>=12 months)
 * + Residual Standard Error * t-multiplier * sqrt(1 + 1/n + distance) for 85% prediction interval.
 */
export function computeForecast(
  monthlySeries: MonthlyPeriodSummary[],
  metric: 'revenue' | 'expense' | 'profit'
): ForecastResult {
  const values = monthlySeries.map((m) =>
    metric === 'revenue' ? m.revenue : metric === 'expense' ? m.expenses : m.netProfit
  );
  const n = values.length;

  const historicalChart = monthlySeries.map((m, idx) => ({
    period: m.label,
    actual: Math.round(values[idx]),
    isForecast: false,
  }));

  if (n < 3) {
    return {
      metric,
      dataSufficiencyStatus: 'Insufficient',
      monthsAvailable: n,
      modelUsed: 'Insufficient History (Requires >= 3 monthly periods)',
      uncertaintyExplanation:
        'A reliable statistical forecast and prediction interval require at least 3 distinct monthly reporting periods.',
      limitationReason: `Only ${n} monthly period${n === 1 ? '' : 's'} available. Upload additional historical months or enter ledger entries across multiple months to unlock statistical forecasting.`,
      horizons: [
        { periodLabel: 'Next Month', monthsAhead: 1, lowestPrediction: null, averagePrediction: null, highestPrediction: null },
        { periodLabel: 'Next 3 Months', monthsAhead: 3, lowestPrediction: null, averagePrediction: null, highestPrediction: null },
        { periodLabel: 'Next 6 Months', monthsAhead: 6, lowestPrediction: null, averagePrediction: null, highestPrediction: null },
      ],
      chartSeries: historicalChart,
    };
  }

  // Ordinary Least Squares linear regression y = a + b*x, x = 0..n-1
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let ssXY = 0;
  let ssXX = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    ssXY += dx * (values[i] - meanY);
    ssXX += dx * dx;
  }
  const slope = ssXX !== 0 ? ssXY / ssXX : 0;
  const intercept = meanY - slope * meanX;

  // Optional simple seasonal adjustment if >= 12 months and values are positive
  const useSeasonality = n >= 12 && values.every((v) => v > 0);
  const seasonalIndices: Record<number, number> = {};
  if (useSeasonality) {
    const monthBuckets: Record<number, number[]> = {};
    for (let i = 0; i < n; i++) {
      const mNum = Number(monthlySeries[i].month.split('-')[1]);
      const trendVal = Math.max(1, intercept + slope * i);
      const ratio = values[i] / trendVal;
      if (!monthBuckets[mNum]) monthBuckets[mNum] = [];
      monthBuckets[mNum].push(ratio);
    }
    for (let mNum = 1; mNum <= 12; mNum++) {
      const arr = monthBuckets[mNum];
      seasonalIndices[mNum] = arr && arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 1;
    }
  }

  // Residual Standard Error
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const mNum = Number(monthlySeries[i].month.split('-')[1]);
    const basePred = intercept + slope * i;
    const fitted = useSeasonality ? basePred * (seasonalIndices[mNum] ?? 1) : basePred;
    const err = values[i] - fitted;
    sse += err * err;
  }
  const dof = Math.max(1, n - 2);
  const rse = Math.sqrt(sse / dof);
  // Conservative t-factor (~85% prediction interval for small samples, widening smoothly for smaller n)
  const zFactor = n <= 4 ? 1.85 : n <= 8 ? 1.55 : 1.44;
  // Minimum floor dispersion of 4% of mean to avoid false zero-width intervals on synthetic flat lines
  const effectiveSe = Math.max(rse, Math.abs(meanY) * 0.04);

  const lastYm = monthlySeries[n - 1].month;
  const futureMonthly: Array<{ period: string; low: number; avg: number; high: number }> = [];

  for (let h = 1; h <= 6; h++) {
    const x = n - 1 + h;
    const targetYm = addMonths(lastYm, h);
    const targetMNum = Number(targetYm.split('-')[1]);
    const rawPred = intercept + slope * x;
    const seasonalMul = useSeasonality ? (seasonalIndices[targetMNum] ?? 1) : 1;
    const avg = rawPred * seasonalMul;
    const predDistVar = 1 + 1 / n + ((x - meanX) * (x - meanX)) / Math.max(1, ssXX);
    const margin = zFactor * effectiveSe * Math.sqrt(predDistVar);

    const clampNonNeg = metric !== 'profit';
    const low = clampNonNeg ? Math.max(0, avg - margin) : avg - margin;
    const high = clampNonNeg ? Math.max(low, avg + margin) : avg + margin;

    futureMonthly.push({
      period: monthLabel(targetYm),
      low: Math.round(low),
      avg: Math.round(avg),
      high: Math.round(high),
    });
  }

  const sumHorizon = (monthsAhead: number): ForecastHorizon => {
    const slice = futureMonthly.slice(0, monthsAhead);
    // Cumulative interval width scales by sqrt(k) to reflect independent forecast errors across months
    const totalAvg = slice.reduce((acc, s) => acc + s.avg, 0);
    const halfWidths = slice.map((s) => (s.high - s.low) / 2);
    const combinedHalfWidth = Math.sqrt(halfWidths.reduce((acc, hw) => acc + hw * hw, 0));
    const clampNonNeg = metric !== 'profit';
    const low = clampNonNeg ? Math.max(0, totalAvg - combinedHalfWidth) : totalAvg - combinedHalfWidth;
    const high = totalAvg + combinedHalfWidth;
    return {
      periodLabel:
        monthsAhead === 1 ? 'Next Month' : monthsAhead === 3 ? 'Next 3 Months' : 'Next 6 Months',
      monthsAhead,
      lowestPrediction: Math.round(low),
      averagePrediction: Math.round(totalAvg),
      highestPrediction: Math.round(high),
    };
  };

  const chartSeries = [
    ...historicalChart,
    ...futureMonthly.map((f) => ({
      period: f.period,
      lowest: f.low,
      average: f.avg,
      highest: f.high,
      isForecast: true,
    })),
  ];

  const dataSufficiencyStatus = n >= 6 ? 'Sufficient' : 'Limited';
  const modelUsed = useSeasonality
    ? 'Linear Regression Trend + Monthly Seasonal Index (85% Prediction Interval)'
    : 'Ordinary Least Squares Linear Trend (85% Prediction Interval)';

  return {
    metric,
    dataSufficiencyStatus,
    monthsAvailable: n,
    modelUsed,
    uncertaintyExplanation:
      dataSufficiencyStatus === 'Limited'
        ? `Based on ${n} monthly periods. Prediction intervals are widened because fewer than 6 months of history are available. Intervals represent statistical uncertainty, not guaranteed outcomes.`
        : `Computed from ${n} monthly periods using residual standard error and horizon distance scaling. Intervals represent statistical uncertainty, not guaranteed minimums or maximums.`,
    limitationReason:
      dataSufficiencyStatus === 'Limited'
        ? 'Fewer than 6 months available; seasonal cycles cannot yet be measured.'
        : null,
    horizons: [sumHorizon(1), sumHorizon(3), sumHorizon(6)],
    chartSeries,
  };
}

export function computeGstSummary(
  transactions: LedgerTransaction[],
  dataset: BusinessDataset
): GstSummaryResult {
  const { gstConfig } = dataset;
  const rate = gstConfig.defaultRate ?? 18;
  const isUnregistered = gstConfig.registrationStatus === 'unregistered';

  let taxableSales = 0;
  let nonTaxableSales = 0;
  let outputGstEstimate = 0;
  let taxablePurchases = 0;
  let inputGstEstimate = 0;

  const byMonth: Record<
    string,
    { taxableSales: number; nonTaxableSales: number; outputGst: number; inputGst: number }
  > = {};

  for (const tx of transactions) {
    const ym = tx.date.slice(0, 7);
    if (!byMonth[ym]) {
      byMonth[ym] = { taxableSales: 0, nonTaxableSales: 0, outputGst: 0, inputGst: 0 };
    }
    const txRate = tx.gstRate ?? rate;
    const taxable = tx.isTaxable !== false && txRate > 0;

    if (tx.type === 'sale') {
      if (taxable && !isUnregistered) {
        taxableSales += tx.amount;
        const gst = (tx.amount * txRate) / 100;
        outputGstEstimate += gst;
        byMonth[ym].taxableSales += tx.amount;
        byMonth[ym].outputGst += gst;
      } else {
        nonTaxableSales += tx.amount;
        byMonth[ym].nonTaxableSales += tx.amount;
      }
    } else if (tx.type === 'expense') {
      if (taxable && gstConfig.registrationStatus === 'regular') {
        taxablePurchases += tx.amount;
        const gst = (tx.amount * txRate) / 100;
        inputGstEstimate += gst;
        byMonth[ym].inputGst += gst;
      }
    }
  }

  if (
    gstConfig.taxablePurchaseOverride !== null &&
    gstConfig.taxablePurchaseOverride !== undefined &&
    Number.isFinite(gstConfig.taxablePurchaseOverride)
  ) {
    taxablePurchases = gstConfig.taxablePurchaseOverride;
    inputGstEstimate =
      gstConfig.registrationStatus === 'regular' ? (taxablePurchases * rate) / 100 : 0;
  }

  if (gstConfig.registrationStatus === 'composition') {
    // Composition scheme typically pays flat turnover tax (e.g., 1% retail) with no input tax credit
    outputGstEstimate = taxableSales * 0.01;
    inputGstEstimate = 0;
  }

  const netGstPayable = isUnregistered ? 0 : outputGstEstimate - inputGstEstimate;
  const isIntra = gstConfig.supplyType === 'intra_state';
  const cgstEstimate = isIntra ? Math.max(0, netGstPayable) / 2 : 0;
  const sgstEstimate = isIntra ? Math.max(0, netGstPayable) / 2 : 0;
  const igstEstimate = !isIntra ? Math.max(0, netGstPayable) : 0;

  const periodBreakdown = Object.keys(byMonth)
    .sort()
    .map((ym) => {
      const m = byMonth[ym];
      const out = gstConfig.registrationStatus === 'composition' ? m.taxableSales * 0.01 : m.outputGst;
      const inp = gstConfig.registrationStatus === 'regular' ? m.inputGst : 0;
      return {
        period: monthLabel(ym),
        taxableSales: Math.round(m.taxableSales),
        nonTaxableSales: Math.round(m.nonTaxableSales),
        outputGst: Math.round(out),
        inputGst: Math.round(inp),
        netGst: Math.round(out - inp),
      };
    });

  const notes = [
    'All GST amounts shown are platform estimates calculated from entered rates and transaction totals.',
    'PIZPREDICT AI does not file GST returns or verify official government portal compliance.',
    gstConfig.registrationStatus === 'composition'
      ? 'Composition scheme selected: estimated at 1% of taxable turnover with zero Input Tax Credit.'
      : gstConfig.registrationStatus === 'unregistered'
        ? 'Unregistered status selected: estimated GST liability is zero.'
        : 'Regular GST registration selected: Input Tax Credit offset applied where taxable purchase records exist.',
  ];

  return {
    registrationStatus: gstConfig.registrationStatus,
    supplyType: gstConfig.supplyType,
    appliedRate: rate,
    taxableSales: Math.round(taxableSales),
    nonTaxableSales: Math.round(nonTaxableSales),
    taxablePurchases: Math.round(taxablePurchases),
    outputGstEstimate: Math.round(outputGstEstimate),
    inputGstEstimate: Math.round(inputGstEstimate),
    netGstPayable: Math.round(netGstPayable),
    cgstEstimate: Math.round(cgstEstimate),
    sgstEstimate: Math.round(sgstEstimate),
    igstEstimate: Math.round(igstEstimate),
    periodBreakdown,
    notes,
  };
}

export function buildAnalyticsSnapshot(
  dataset: BusinessDataset,
  dateFilter?: { start?: string | null; end?: string | null }
): AnalyticsSnapshot {
  const start = dateFilter?.start || null;
  const end = dateFilter?.end || null;

  const filteredTx = dataset.transactions.filter((tx) => {
    if (start && tx.date < start) return false;
    if (end && tx.date > end) return false;
    return true;
  });

  const salesTx = filteredTx.filter((t) => t.type === 'sale');
  const expenseTx = filteredTx.filter((t) => t.type === 'expense');

  const totalRevenue = salesTx.reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = expenseTx.reduce((acc, t) => acc + t.amount, 0);
  const netProfit = totalRevenue - totalExpenses;

  // COGS calculation (strictly when cost data exists on transactions or matched products)
  const productMap = new Map<string, ProductRecord>();
  for (const p of dataset.products) {
    productMap.set(p.id, p);
    productMap.set(p.name.trim().toLowerCase(), p);
  }

  let hasAnyCost = false;
  let totalCogsVal = 0;
  let salesWithCostCount = 0;
  for (const tx of salesTx) {
    const matchedProd =
      (tx.productId ? productMap.get(tx.productId) : undefined) ||
      (tx.productName ? productMap.get(tx.productName.trim().toLowerCase()) : undefined);
    const unitCost = tx.unitCost ?? matchedProd?.purchaseCost ?? null;
    if (unitCost !== null && tx.quantity !== null && tx.quantity !== undefined) {
      hasAnyCost = true;
      salesWithCostCount++;
      totalCogsVal += unitCost * tx.quantity;
    }
  }

  const totalCogs = hasAnyCost && salesWithCostCount > 0 ? totalCogsVal : null;
  const grossProfit = totalCogs !== null ? totalRevenue - totalCogs : null;
  const grossMarginPct = grossProfit !== null && totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : null;
  const netMarginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : null;
  const expenseRatioPct = totalRevenue > 0 ? (totalExpenses / totalRevenue) * 100 : null;

  // Monthly series
  const monthBuckets: Record<string, LedgerTransaction[]> = {};
  for (const tx of filteredTx) {
    const ym = tx.date.slice(0, 7);
    if (!monthBuckets[ym]) monthBuckets[ym] = [];
    monthBuckets[ym].push(tx);
  }
  const sortedMonths = Object.keys(monthBuckets).sort();
  const monthlySeries: MonthlyPeriodSummary[] = sortedMonths.map((ym) => {
    const list = monthBuckets[ym];
    const mSales = list.filter((t) => t.type === 'sale');
    const mExp = list.filter((t) => t.type === 'expense');
    const rev = mSales.reduce((a, b) => a + b.amount, 0);
    const exp = mExp.reduce((a, b) => a + b.amount, 0);

    let mCogs = 0;
    let mHasCost = false;
    for (const s of mSales) {
      const mp =
        (s.productId ? productMap.get(s.productId) : undefined) ||
        (s.productName ? productMap.get(s.productName.trim().toLowerCase()) : undefined);
      const uc = s.unitCost ?? mp?.purchaseCost ?? null;
      if (uc !== null && s.quantity) {
        mHasCost = true;
        mCogs += uc * s.quantity;
      }
    }

    const gp = mHasCost ? rev - mCogs : null;
    const np = rev - exp;
    const uniqueOrders = new Set(mSales.map((s) => s.orderId || s.id)).size;
    const unitsSold = mSales.reduce((a, b) => a + (b.quantity ?? 0), 0);
    const mktSpend = dataset.campaigns
      .filter((c) => c.startDate.slice(0, 7) <= ym && c.endDate.slice(0, 7) >= ym)
      .reduce((a, b) => a + b.expenditure / Math.max(1, 2), 0);

    return {
      month: ym,
      label: monthLabel(ym),
      revenue: Math.round(rev),
      expenses: Math.round(exp),
      cogs: mHasCost ? Math.round(mCogs) : null,
      grossProfit: gp !== null ? Math.round(gp) : null,
      netProfit: Math.round(np),
      netMarginPct: rev > 0 ? (np / rev) * 100 : null,
      expenseRatioPct: rev > 0 ? (exp / rev) * 100 : null,
      orderCount: uniqueOrders,
      unitsSold,
      marketingSpend: Math.round(mktSpend),
    };
  });

  // Latest vs previous period growth
  const len = monthlySeries.length;
  const revenueGrowthPct =
    len >= 2 ? computeGrowthPct(monthlySeries[len - 1].revenue, monthlySeries[len - 2].revenue) : null;
  const expenseGrowthPct =
    len >= 2 ? computeGrowthPct(monthlySeries[len - 1].expenses, monthlySeries[len - 2].expenses) : null;

  const orderCount = new Set(salesTx.map((s) => s.orderId || s.id)).size;
  const averageOrderValue = orderCount > 0 && totalRevenue > 0 ? totalRevenue / orderCount : null;

  // Expense category breakdown
  const expCatMap: Record<string, { total: number; prev: number; curr: number }> = {};
  const lastMonthKey = len >= 1 ? monthlySeries[len - 1].month : null;
  const prevMonthKey = len >= 2 ? monthlySeries[len - 2].month : null;

  for (const tx of expenseTx) {
    const cat = tx.category || 'General Operating Expense';
    if (!expCatMap[cat]) expCatMap[cat] = { total: 0, prev: 0, curr: 0 };
    expCatMap[cat].total += tx.amount;
    const ym = tx.date.slice(0, 7);
    if (ym === lastMonthKey) expCatMap[cat].curr += tx.amount;
    if (ym === prevMonthKey) expCatMap[cat].prev += tx.amount;
  }

  const expenseBreakdown = Object.entries(expCatMap)
    .map(([category, v]) => ({
      category,
      amount: Math.round(v.total),
      sharePct: totalExpenses > 0 ? (v.total / totalExpenses) * 100 : 0,
      recentChangePct: prevMonthKey && v.prev > 0 ? computeGrowthPct(v.curr, v.prev) : null,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Product Analytics (strictly matched to distinct products in dataset)
  const productAgg = new Map<
    string,
    {
      productId: string;
      name: string;
      category: string;
      sellingPrice: number | null;
      purchaseCost: number | null;
      quantitySold: number;
      revenue: number;
      cogs: number;
      hasCogs: boolean;
      recentRev: number;
      prevRev: number;
      stockQty: number | null;
      reorderLevel: number | null;
    }
  >();

  for (const p of dataset.products) {
    productAgg.set(p.id, {
      productId: p.id,
      name: p.name,
      category: p.category || 'Retail',
      sellingPrice: p.sellingPrice,
      purchaseCost: p.purchaseCost,
      quantitySold: 0,
      revenue: 0,
      cogs: 0,
      hasCogs: false,
      recentRev: 0,
      prevRev: 0,
      stockQty: p.stockQty,
      reorderLevel: p.reorderLevel,
    });
  }

  for (const tx of salesTx) {
    if (!tx.productName && !tx.productId) continue;
    const matched =
      (tx.productId ? productMap.get(tx.productId) : undefined) ||
      (tx.productName ? productMap.get(tx.productName.trim().toLowerCase()) : undefined);
    const key = matched ? matched.id : `ad-hoc-${(tx.productName || '').trim().toLowerCase()}`;
    if (!productAgg.has(key)) {
      productAgg.set(key, {
        productId: key,
        name: tx.productName || 'Unnamed Product',
        category: tx.category || 'Retail',
        sellingPrice: tx.unitPrice ?? null,
        purchaseCost: tx.unitCost ?? null,
        quantitySold: 0,
        revenue: 0,
        cogs: 0,
        hasCogs: false,
        recentRev: 0,
        prevRev: 0,
        stockQty: null,
        reorderLevel: null,
      });
    }
    const agg = productAgg.get(key)!;
    agg.revenue += tx.amount;
    if (tx.quantity !== null && tx.quantity !== undefined) {
      agg.quantitySold += tx.quantity;
    }
    const uc = tx.unitCost ?? agg.purchaseCost;
    if (uc !== null && tx.quantity !== null && tx.quantity !== undefined) {
      agg.hasCogs = true;
      agg.cogs += uc * tx.quantity;
    }
    const ym = tx.date.slice(0, 7);
    if (ym === lastMonthKey) agg.recentRev += tx.amount;
    if (ym === prevMonthKey) agg.prevRev += tx.amount;
  }

  const rawProducts = Array.from(productAgg.values()).map((agg) => {
    const gp = agg.hasCogs ? agg.revenue - agg.cogs : null;
    const gm = gp !== null && agg.revenue > 0 ? (gp / agg.revenue) * 100 : null;
    const share = totalRevenue > 0 ? (agg.revenue / totalRevenue) * 100 : 0;
    const revChange = agg.prevRev > 0 ? computeGrowthPct(agg.recentRev, agg.prevRev) : null;
    const valuationBasis = agg.purchaseCost ?? agg.sellingPrice;
    const stockValue =
      agg.stockQty !== null && valuationBasis !== null ? agg.stockQty * valuationBasis : null;

    let stockStatus: ProductAnalytics['stockStatus'] = 'Stock Not Provided';
    if (agg.stockQty !== null) {
      if (agg.stockQty <= 0) stockStatus = 'Out of Stock';
      else if (agg.reorderLevel !== null && agg.stockQty <= agg.reorderLevel) stockStatus = 'Low Stock';
      else if (agg.reorderLevel !== null && agg.stockQty >= agg.reorderLevel * 4 && agg.quantitySold < agg.stockQty * 0.5)
        stockStatus = 'Overstock';
      else stockStatus = 'In Stock';
    }

    const avgMonthlyQty = sortedMonths.length > 0 ? agg.quantitySold / sortedMonths.length : agg.quantitySold;
    const movementVelocity: ProductAnalytics['movementVelocity'] =
      agg.quantitySold === 0
        ? 'No Recent Sales'
        : avgMonthlyQty >= 30
          ? 'Fast-Moving'
          : avgMonthlyQty >= 12
            ? 'Steady'
            : 'Slow-Moving';

    const estimatedReorderUnits =
      agg.stockQty !== null && agg.reorderLevel !== null && agg.stockQty <= agg.reorderLevel
        ? Math.max(1, Math.ceil(Math.max(agg.reorderLevel * 2, avgMonthlyQty * 1.5) - agg.stockQty))
        : null;

    return {
      productId: agg.productId,
      name: agg.name,
      category: agg.category,
      sellingPrice: agg.sellingPrice,
      purchaseCost: agg.purchaseCost,
      quantitySold: agg.quantitySold,
      revenue: Math.round(agg.revenue),
      cogs: agg.hasCogs ? Math.round(agg.cogs) : null,
      grossProfit: gp !== null ? Math.round(gp) : null,
      grossMarginPct: gm,
      revenueSharePct: share,
      recentPeriodRevenue: Math.round(agg.recentRev),
      previousPeriodRevenue: Math.round(agg.prevRev),
      revenueChangePct: revChange,
      stockQty: agg.stockQty,
      reorderLevel: agg.reorderLevel,
      stockValue: stockValue !== null ? Math.round(stockValue) : null,
      stockStatus,
      movementVelocity,
      estimatedReorderUnits,
    };
  });

  const products: ProductAnalytics[] = classifyProductRevenueTrends(rawProducts);

  const inventoryValuedItems = products.filter((p) => p.stockValue !== null);
  const totalInventoryValue =
    inventoryValuedItems.length > 0
      ? inventoryValuedItems.reduce((a, b) => a + (b.stockValue ?? 0), 0)
      : null;
  const inventoryTurnover =
    totalCogs !== null && totalInventoryValue !== null && totalInventoryValue > 0
      ? totalCogs / totalInventoryValue
      : null;

  // Customer Analytics (strictly when customer data exists)
  const customerMap = new Map<
    string,
    { customerId: string; name: string; orders: number; totalSpent: number; firstMonth: string; lastDate: string }
  >();
  for (const tx of salesTx) {
    if (!tx.customerId && !tx.customerName) continue;
    const cid = tx.customerId || `cust-${(tx.customerName || '').trim().toLowerCase()}`;
    if (!customerMap.has(cid)) {
      customerMap.set(cid, {
        customerId: cid,
        name: tx.customerName || cid,
        orders: 0,
        totalSpent: 0,
        firstMonth: tx.date.slice(0, 7),
        lastDate: tx.date,
      });
    }
    const c = customerMap.get(cid)!;
    c.orders += 1;
    c.totalSpent += tx.amount;
    if (tx.date.slice(0, 7) < c.firstMonth) c.firstMonth = tx.date.slice(0, 7);
    if (tx.date > c.lastDate) c.lastDate = tx.date;
  }

  const custList = Array.from(customerMap.values()).sort((a, b) => b.totalSpent - a.totalSpent);
  const totalCustomers = custList.length;
  const repeatCustomers = custList.filter((c) => c.orders >= 2).length;
  const repeatRatePct = totalCustomers > 0 ? (repeatCustomers / totalCustomers) * 100 : null;
  const avgFreq = totalCustomers > 0 ? custList.reduce((a, c) => a + c.orders, 0) / totalCustomers : null;
  const custTotalRev = custList.reduce((a, c) => a + c.totalSpent, 0);
  const custAov = totalCustomers > 0 ? custTotalRev / custList.reduce((a, c) => a + c.orders, 0) : null;

  // Period retention formula: ((Ending Customers - New Customers) / Starting Customers) * 100
  let retentionRatePct: number | null = null;
  if (sortedMonths.length >= 2 && totalCustomers > 0) {
    const midIdx = Math.floor(sortedMonths.length / 2);
    const splitMonth = sortedMonths[midIdx];
    const startSet = new Set(
      salesTx.filter((t) => (t.customerId || t.customerName) && t.date.slice(0, 7) < splitMonth).map((t) => t.customerId || t.customerName)
    );
    const endSet = new Set(
      salesTx.filter((t) => (t.customerId || t.customerName) && t.date.slice(0, 7) >= splitMonth).map((t) => t.customerId || t.customerName)
    );
    let newInSecondHalf = 0;
    endSet.forEach((id) => {
      if (!startSet.has(id)) newInSecondHalf++;
    });
    if (startSet.size > 0) {
      retentionRatePct = Math.max(0, Math.min(100, ((endSet.size - newInSecondHalf) / startSet.size) * 100));
    }
  }

  const marginMultiplier = grossMarginPct !== null ? Math.max(0.05, grossMarginPct / 100) : 0.35;
  const estimatedClv =
    avgFreq !== null && custAov !== null ? avgFreq * custAov * marginMultiplier * 1.5 : null;

  const highValue = custList.filter((c) => c.orders >= 5);
  const regularBuyers = custList.filter((c) => c.orders >= 2 && c.orders < 5);
  const singleBuyers = custList.filter((c) => c.orders < 2);
  const segments =
    totalCustomers > 0
      ? [
          {
            segment: 'High-Frequency Loyal (5+ orders)',
            count: highValue.length,
            revenue: Math.round(highValue.reduce((a, b) => a + b.totalSpent, 0)),
            sharePct: custTotalRev > 0 ? (highValue.reduce((a, b) => a + b.totalSpent, 0) / custTotalRev) * 100 : 0,
          },
          {
            segment: 'Repeat Buyers (2-4 orders)',
            count: regularBuyers.length,
            revenue: Math.round(regularBuyers.reduce((a, b) => a + b.totalSpent, 0)),
            sharePct: custTotalRev > 0 ? (regularBuyers.reduce((a, b) => a + b.totalSpent, 0) / custTotalRev) * 100 : 0,
          },
          {
            segment: 'One-Time Shoppers (1 order)',
            count: singleBuyers.length,
            revenue: Math.round(singleBuyers.reduce((a, b) => a + b.totalSpent, 0)),
            sharePct: custTotalRev > 0 ? (singleBuyers.reduce((a, b) => a + b.totalSpent, 0) / custTotalRev) * 100 : 0,
          },
        ]
      : [];

  // Marketing Analytics
  const totalBudget = dataset.campaigns.reduce((a, c) => a + c.budget, 0);
  const totalSpend = dataset.campaigns.reduce((a, c) => a + c.expenditure, 0);
  const attributedCamps = dataset.campaigns.filter((c) => c.attributedRevenue !== null && c.attributedRevenue !== undefined);
  const totalAttributedRevenue = attributedCamps.reduce((a, c) => a + (c.attributedRevenue ?? 0), 0);
  const attributedSpend = attributedCamps.reduce((a, c) => a + c.expenditure, 0);
  const verifiedRoiPct =
    attributedSpend > 0 ? ((totalAttributedRevenue - attributedSpend) / attributedSpend) * 100 : null;
  const totalNewCustomers = dataset.campaigns.reduce((a, c) => a + (c.newCustomers ?? 0), 0);
  const spendWithCustomerCount = dataset.campaigns
    .filter((c) => c.newCustomers !== null && c.newCustomers > 0)
    .reduce((a, c) => a + c.expenditure, 0);
  const cac = totalNewCustomers > 0 ? spendWithCustomerCount / totalNewCustomers : null;

  const campaignAnalytics = dataset.campaigns.map((c) => {
    const hasAttr = c.attributedRevenue !== null && c.attributedRevenue !== undefined;
    const roi =
      hasAttr && c.expenditure > 0
        ? (((c.attributedRevenue ?? 0) - c.expenditure) / c.expenditure) * 100
        : null;
    const campCac = c.newCustomers && c.newCustomers > 0 ? c.expenditure / c.newCustomers : null;
    const util = c.budget > 0 ? (c.expenditure / c.budget) * 100 : null;
    return {
      id: c.id,
      name: c.name,
      channel: c.channel,
      startDate: c.startDate,
      endDate: c.endDate,
      budget: c.budget,
      expenditure: c.expenditure,
      budgetUtilizationPct: util,
      attributedRevenue: c.attributedRevenue,
      roiPct: roi,
      cac: campCac,
      leadsGenerated: c.leadsGenerated,
      newCustomers: c.newCustomers,
      ordersGenerated: c.ordersGenerated,
      attributionStatus: (hasAttr ? 'Verified Attribution' : 'Missing Revenue Attribution') as
        | 'Verified Attribution'
        | 'Missing Revenue Attribution',
      efficiencyNote: !hasAttr
        ? 'Attributed revenue not provided — verified campaign ROI cannot be calculated.'
        : roi !== null && roi >= 100
          ? 'Strong positive attributed return.'
          : roi !== null && roi >= 0
            ? 'Modest positive return; monitor cost per acquisition.'
            : 'Negative return on attributed spend.',
    };
  });

  // Forecasts
  const revenueForecast = computeForecast(monthlySeries, 'revenue');
  const expenseForecast = computeForecast(monthlySeries, 'expense');
  const profitForecast = computeForecast(monthlySeries, 'profit');

  // GST
  const gst = computeGstSummary(filteredTx, dataset);

  // Business Health Score (Transparent weighted 0-100)
  const profitabilityScore =
    netMarginPct === null
      ? 40
      : Math.max(0, Math.min(100, Math.round(50 + netMarginPct * 2.2)));
  const costEfficiencyScore =
    expenseRatioPct === null
      ? 40
      : Math.max(0, Math.min(100, Math.round(120 - expenseRatioPct * 0.9)));
  const revenuePerformanceScore =
    revenueGrowthPct === null
      ? totalRevenue > 0
        ? 60
        : 20
      : Math.max(15, Math.min(100, Math.round(62 + revenueGrowthPct * 1.4)));
  const financialHealthScore = Math.round(
    (profitabilityScore * 0.5 + costEfficiencyScore * 0.5)
  );
  const overallHealth =
    totalRevenue === 0 && totalExpenses === 0
      ? 0
      : Math.round(
          financialHealthScore * 0.25 +
            revenuePerformanceScore * 0.25 +
            profitabilityScore * 0.25 +
            costEfficiencyScore * 0.25
        );

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const priorityAreas: string[] = [];

  if (revenueGrowthPct !== null && revenueGrowthPct > 3) {
    strengths.push(`Recent monthly revenue grew by ${revenueGrowthPct.toFixed(1)}% month-over-month.`);
  }
  if (netMarginPct !== null && netMarginPct >= 15) {
    strengths.push(`Healthy net profit margin of ${netMarginPct.toFixed(1)}% across the selected period.`);
  }
  if (repeatRatePct !== null && repeatRatePct >= 40) {
    strengths.push(`Strong repeat customer base (${repeatRatePct.toFixed(1)}% repeat purchase rate).`);
  }
  if (verifiedRoiPct !== null && verifiedRoiPct > 100) {
    strengths.push(`Attributed marketing campaigns deliver ${verifiedRoiPct.toFixed(0)}% verified ROI.`);
  }
  if (strengths.length === 0 && totalRevenue > 0) {
    strengths.push(`Active sales recorded across ${orderCount} transactions totaling ${formatCurrency(totalRevenue, dataset.business.currency)}.`);
  }

  if (expenseGrowthPct !== null && revenueGrowthPct !== null && expenseGrowthPct > revenueGrowthPct + 5) {
    weaknesses.push(
      `Operating expenses grew faster (${expenseGrowthPct.toFixed(1)}%) than revenue (${revenueGrowthPct.toFixed(1)}%), compressing margins.`
    );
    priorityAreas.push('Audit fastest-growing expense categories and halt margin leakage.');
  }
  if (netMarginPct !== null && netMarginPct < 10) {
    weaknesses.push(`Thin net profit margin (${netMarginPct.toFixed(1)}%) leaves limited buffer against cost shocks.`);
    priorityAreas.push('Improve unit pricing or reduce overhead ratio.');
  }
  const lowStockCount = products.filter((p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock').length;
  if (lowStockCount > 0) {
    weaknesses.push(`${lowStockCount} product${lowStockCount > 1 ? 's are' : ' is'} at or below reorder level.`);
    priorityAreas.push('Replenish low-stock SKUs to prevent missed revenue.');
  }
  if (campaignAnalytics.some((c) => c.attributionStatus === 'Missing Revenue Attribution')) {
    weaknesses.push('Some marketing campaigns lack attributed revenue tracking.');
    priorityAreas.push('Enforce coupon or UTM tracking on offline/unattributed campaigns.');
  }

  const riskIndicator: AnalyticsSnapshot['healthScore']['riskIndicator'] =
    overallHealth === 0
      ? 'Elevated'
      : netProfit < 0 || (expenseGrowthPct !== null && expenseGrowthPct > 25)
        ? 'Critical'
        : weaknesses.length >= 3 || overallHealth < 55
          ? 'Elevated'
          : weaknesses.length >= 1 || overallHealth < 75
            ? 'Moderate'
            : 'Low';

  const growthIndicator: AnalyticsSnapshot['healthScore']['growthIndicator'] =
    revenueGrowthPct !== null && revenueGrowthPct >= 8
      ? 'Strong'
      : revenueGrowthPct !== null && revenueGrowthPct >= 0
        ? 'Moderate'
        : totalRevenue > 0
          ? 'Limited'
          : 'Needs Attention';

  // Cross-module & Insight-to-Action Engine (Parts 12 & 13)
  const insights: StructuredInsight[] = [];

  // 1. Cross-Module: Revenue up while Net Profit down OR Expense Growth outpacing Revenue Growth
  if (len >= 2) {
    const curr = monthlySeries[len - 1];
    const prev = monthlySeries[len - 2];
    const revChg = computeGrowthPct(curr.revenue, prev.revenue);
    const profChg = computeGrowthPct(curr.netProfit, prev.netProfit);
    const expChg = computeGrowthPct(curr.expenses, prev.expenses);

    if (revChg !== null && profChg !== null && revChg > 0 && profChg < 0) {
      const topSpike = expenseBreakdown.find((e) => (e.recentChangePct ?? 0) > 15);
      insights.push({
        key: 'cross-rev-up-profit-down',
        category: 'cross_module',
        title: `Revenue rose ${revChg.toFixed(1)}% while Net Profit dropped ${Math.abs(profChg).toFixed(1)}%`,
        problem: `Despite higher top-line sales in ${curr.label}, bottom-line net profit declined compared to ${prev.label}.`,
        evidence: `Revenue moved from ${formatCurrency(prev.revenue, dataset.business.currency)} to ${formatCurrency(curr.revenue, dataset.business.currency)} (+${revChg.toFixed(1)}%), while expenses rose ${expChg?.toFixed(1) ?? '—'}%${topSpike ? `, led by ${topSpike.category} (+${topSpike.recentChangePct?.toFixed(1)}%)` : ''}.`,
        possibleCause: `Hypothesis: Variable fulfillment/logistics costs or input cost increases absorbed the incremental sales margin.`,
        isHypothesis: true,
        financialImpact: `Net profit fell by ${formatCurrency(Math.abs(curr.netProfit - prev.netProfit), dataset.business.currency)} in ${curr.label}.`,
        estimatedImpactValue: Math.abs(curr.netProfit - prev.netProfit),
        recommendedAction: topSpike
          ? `Audit ${topSpike.category} invoices immediately and run a 10% expense-reduction simulation in the What-If Simulator.`
          : 'Review supplier unit costs and discount levels on high-volume SKUs.',
        priority: 'Critical',
        priorityScore: 94,
        priorityBreakdown: { urgency: 25, financialImpact: 25, evidenceQuality: 24, implementationEase: 20 },
        difficulty: 'Medium',
        estimatedImprovement: `Potential ${formatCurrency(Math.round(Math.abs(curr.netProfit - prev.netProfit) * 0.7), dataset.business.currency)}/mo margin recovery (estimate)`,
        timeframe: '14–30 days',
        successMeasurement: `Expense ratio returns below ${Math.round((prev.expenseRatioPct ?? 75))}% of revenue.`,
        dataLabel: 'Calculated Result',
      });
    }
  }

  // 2. Profit Leakage: Fastest growing expense category
  const spikingExpense = expenseBreakdown.find((e) => (e.recentChangePct ?? 0) >= 20 && e.sharePct >= 8);
  if (spikingExpense) {
    insights.push({
      key: `leakage-exp-${spikingExpense.category.toLowerCase().replace(/\s+/g, '-')}`,
      category: 'profit_leakage',
      title: `Surge in ${spikingExpense.category} (+${spikingExpense.recentChangePct?.toFixed(1)}%)`,
      problem: `${spikingExpense.category} expanded significantly faster than historical averages.`,
      evidence: `${spikingExpense.category} accounts for ${spikingExpense.sharePct.toFixed(1)}% of total expenses (${formatCurrency(spikingExpense.amount, dataset.business.currency)}) with a +${spikingExpense.recentChangePct?.toFixed(1)}% jump in the latest month.`,
      possibleCause: 'Hypothesis: Uncapped vendor surcharges, emergency ordering, or seasonal rate hikes.',
      isHypothesis: true,
      financialImpact: `Accounts for ${spikingExpense.sharePct.toFixed(1)}% of total cost outflow.`,
      estimatedImpactValue: Math.round(spikingExpense.amount * 0.12),
      recommendedAction: `Request itemized breakdown for ${spikingExpense.category} and solicit 2 competing vendor quotes.`,
      priority: 'High',
      priorityScore: 86,
      priorityBreakdown: { urgency: 22, financialImpact: 22, evidenceQuality: 24, implementationEase: 18 },
      difficulty: 'Medium',
      estimatedImprovement: `Up to 10–15% reduction in ${spikingExpense.category} spend (hypothetical estimate)`,
      timeframe: '7–21 days',
      successMeasurement: `Monthly ${spikingExpense.category} spend stabilizes within 5% of 3-month moving average.`,
      dataLabel: 'Calculated Result',
    });
  }

  // 3. Cross-Module: High revenue product with low gross margin
  const lowMarginStar = products.find(
    (p) => p.revenueSharePct >= 10 && p.grossMarginPct !== null && p.grossMarginPct < 22
  );
  if (lowMarginStar) {
    insights.push({
      key: `cross-low-margin-${lowMarginStar.productId}`,
      category: 'cross_module',
      title: `High-revenue SKU "${lowMarginStar.name}" carries thin margin (${lowMarginStar.grossMarginPct?.toFixed(1)}%)`,
      problem: `Generates ${lowMarginStar.revenueSharePct.toFixed(1)}% of total revenue but delivers weak per-unit gross margin.`,
      evidence: `Revenue: ${formatCurrency(lowMarginStar.revenue, dataset.business.currency)}, COGS: ${formatCurrency(lowMarginStar.cogs, dataset.business.currency)}, Gross Margin: ${lowMarginStar.grossMarginPct?.toFixed(1)}%.`,
      possibleCause: 'Hypothesis: High wholesale unit cost or frequent promotional discounting eroding margin.',
      isHypothesis: true,
      financialImpact: `A 5% price adjustment or cost reduction adds ~${formatCurrency(Math.round(lowMarginStar.revenue * 0.05), dataset.business.currency)} gross profit.`,
      estimatedImpactValue: Math.round(lowMarginStar.revenue * 0.05),
      recommendedAction: 'Test a modest 4–6% price increase or bundle with higher-margin items.',
      priority: 'High',
      priorityScore: 82,
      priorityBreakdown: { urgency: 18, financialImpact: 22, evidenceQuality: 24, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: `Potential +3% to +5% gross margin lift on this SKU (estimate)`,
      timeframe: '7–14 days',
      successMeasurement: `SKU gross margin exceeds 25% without >5% drop in unit velocity.`,
      dataLabel: 'Calculated Result',
    });
  }

  // 4. Risk & Inventory: Low Stock or Out of Stock fast movers
  const urgentLowStock = products.filter(
    (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
  );
  if (urgentLowStock.length > 0) {
    const first = urgentLowStock[0];
    insights.push({
      key: `risk-stock-${first.productId}`,
      category: 'risk',
      title: `Low-stock risk on ${urgentLowStock.length} active product${urgentLowStock.length > 1 ? 's' : ''}`,
      problem: `${first.name} has ${first.stockQty} units left vs reorder level of ${first.reorderLevel}.`,
      evidence: `Sold ${first.quantitySold} units generating ${formatCurrency(first.revenue, dataset.business.currency)}; current stock is ${first.stockStatus}.`,
      possibleCause: 'Replenishment cycle lagging current sales velocity.',
      isHypothesis: false,
      financialImpact: `Potential lost revenue if top SKUs run out of stock before restock arrives.`,
      estimatedImpactValue: Math.round(first.recentPeriodRevenue || first.revenue / Math.max(1, sortedMonths.length)),
      recommendedAction: `Reorder ~${first.estimatedReorderUnits ?? 30} units of ${first.name} immediately.`,
      priority: 'High',
      priorityScore: 88,
      priorityBreakdown: { urgency: 24, financialImpact: 20, evidenceQuality: 24, implementationEase: 20 },
      difficulty: 'Low',
      estimatedImprovement: 'Protects ongoing sales continuity (estimate)',
      timeframe: '1–7 days',
      successMeasurement: 'Stock quantity maintained above reorder level.',
      dataLabel: 'Calculated Result',
    });
  }

  // 5. Cross-Module: Overstock / Slow-Moving Inventory tied-up cash
  const overstockItem = products.find(
    (p) =>
      (p.stockStatus === 'Overstock' || p.movementVelocity === 'Slow-Moving') &&
      (p.stockValue ?? 0) > 0 &&
      (p.revenueChangePct ?? 0) < 0
  );
  if (overstockItem) {
    insights.push({
      key: `growth-overstock-${overstockItem.productId}`,
      category: 'growth',
      title: `Unlock tied-up capital in slow-moving "${overstockItem.name}"`,
      problem: `Stock remains elevated (${overstockItem.stockQty} units) while recent sales declined ${Math.abs(overstockItem.revenueChangePct ?? 0).toFixed(1)}%.`,
      evidence: `Estimated stock value: ${formatCurrency(overstockItem.stockValue, dataset.business.currency)}; velocity classified as ${overstockItem.movementVelocity}.`,
      possibleCause: 'Hypothesis: Over-purchasing relative to current customer demand.',
      isHypothesis: true,
      financialImpact: `${formatCurrency(overstockItem.stockValue, dataset.business.currency)} capital locked in slow inventory.`,
      estimatedImpactValue: Math.round((overstockItem.stockValue ?? 0) * 0.4),
      recommendedAction: 'Create a 15% bundle promotion pairing this item with fast-moving products.',
      priority: 'Medium',
      priorityScore: 72,
      priorityBreakdown: { urgency: 16, financialImpact: 18, evidenceQuality: 20, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: `Free up 30–40% of tied working capital (estimated opportunity)`,
      timeframe: '14–30 days',
      successMeasurement: 'Reduce excess units by 35% within 30 days.',
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 6. Marketing attribution gap or high ROI expansion
  const unattributedCamp = campaignAnalytics.find((c) => c.attributionStatus === 'Missing Revenue Attribution');
  if (unattributedCamp) {
    insights.push({
      key: `risk-mkt-attr-${unattributedCamp.id}`,
      category: 'risk',
      title: `Unattributed marketing spend on "${unattributedCamp.name}"`,
      problem: `${formatCurrency(unattributedCamp.expenditure, dataset.business.currency)} spent with no attributed revenue recorded.`,
      evidence: `Campaign "${unattributedCamp.name}" (${unattributedCamp.channel}) has null attributedRevenue.`,
      possibleCause: 'Offline or untracked campaign lacks promo codes or conversion tracking.',
      isHypothesis: false,
      financialImpact: `${formatCurrency(unattributedCamp.expenditure, dataset.business.currency)} unverified spend.`,
      estimatedImpactValue: unattributedCamp.expenditure,
      recommendedAction: 'Attach unique discount codes or pause unmeasured spend until attribution is configured.',
      priority: 'Medium',
      priorityScore: 74,
      priorityBreakdown: { urgency: 18, financialImpact: 18, evidenceQuality: 22, implementationEase: 16 },
      difficulty: 'Low',
      estimatedImprovement: 'Improves marketing capital allocation accountability',
      timeframe: '7 days',
      successMeasurement: '100% of active campaigns report attributed orders and revenue.',
      dataLabel: 'Calculated Result',
    });
  }

  // 7. Revenue concentration risk
  const topProd = products[0];
  if (topProd && topProd.revenueSharePct >= 45 && products.length >= 2) {
    insights.push({
      key: 'risk-rev-concentration',
      category: 'risk',
      title: `High revenue concentration on "${topProd.name}" (${topProd.revenueSharePct.toFixed(1)}%)`,
      problem: 'Almost half of total revenue relies on a single product.',
      evidence: `${topProd.name} generated ${formatCurrency(topProd.revenue, dataset.business.currency)} out of ${formatCurrency(totalRevenue, dataset.business.currency)}.`,
      possibleCause: 'Limited cross-selling or underdeveloped secondary product lines.',
      isHypothesis: true,
      financialImpact: 'Supply disruption or price pressure on one SKU poses high business risk.',
      estimatedImpactValue: Math.round(topProd.revenue * 0.2),
      recommendedAction: 'Promote mid-tier products as cross-sell add-ons at checkout.',
      priority: 'Medium',
      priorityScore: 69,
      priorityBreakdown: { urgency: 15, financialImpact: 18, evidenceQuality: 22, implementationEase: 14 },
      difficulty: 'Medium',
      estimatedImprovement: 'Diversifies revenue stream below 35% single-SKU share (estimated opportunity)',
      timeframe: '30–60 days',
      successMeasurement: 'Secondary SKUs grow >15% in next quarter.',
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 8. Growth Opportunity: Repeat Customer Expansion
  if (totalCustomers >= 3 && repeatRatePct !== null) {
    insights.push({
      key: 'growth-repeat-retention',
      category: 'growth',
      title: 'Expand repeat customer purchase frequency via loyalty follow-up',
      problem: `${singleBuyers.length} one-time shoppers have not yet converted into repeat buyers.`,
      evidence: `Current repeat rate is ${repeatRatePct.toFixed(1)}% with average order value ${formatCurrency(custAov, dataset.business.currency)}.`,
      possibleCause: 'Hypothesis: Absence of automated post-purchase re-order reminders.',
      isHypothesis: true,
      financialImpact: `Converting 20% of one-time buyers adds ~${formatCurrency(Math.round(singleBuyers.length * 0.2 * (custAov ?? 0)), dataset.business.currency)} per reorder cycle.`,
      estimatedImpactValue: Math.round(singleBuyers.length * 0.2 * (custAov ?? 0)),
      recommendedAction: 'Launch a 21-day WhatsApp/email reorder reminder for consumable items.',
      priority: 'Medium',
      priorityScore: 76,
      priorityBreakdown: { urgency: 16, financialImpact: 20, evidenceQuality: 20, implementationEase: 20 },
      difficulty: 'Low',
      estimatedImprovement: `Estimated +8–12% repeat revenue lift (hypothetical opportunity)`,
      timeframe: '14–30 days',
      successMeasurement: `Repeat buyer rate rises above ${Math.min(95, Math.round(repeatRatePct + 8))}%.`,
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 9. Growth Opportunity: Scale Top-Selling Product (works even on single-month custom product entries)
  if (products.length >= 1 && products[0].revenue > 0) {
    const hero = products[0];
    const upsideVal = Math.round(hero.revenue * 0.12);
    insights.push({
      key: `growth-scale-top-${hero.productId}`,
      category: 'growth',
      title: `Grow sales volume on top product "${hero.name}"`,
      problem: `"${hero.name}" already leads your store (${hero.revenueSharePct.toFixed(1)}% share across ${Math.round(hero.quantitySold * 100) / 100} units).`,
      evidence: `Generated ${formatCurrency(hero.revenue, dataset.business.currency)}${hero.sellingPrice ? ` at ${formatCurrency(hero.sellingPrice, dataset.business.currency)}/unit` : ''}.`,
      possibleCause: 'Hypothesis: Strong buyer demand can support featured placement or multi-pack offers.',
      isHypothesis: true,
      financialImpact: `A 12% unit lift adds ~${formatCurrency(upsideVal, dataset.business.currency)}.`,
      estimatedImpactValue: upsideVal,
      recommendedAction: `Feature "${hero.name}" prominently and test a 2-pack or add-on bundle.`,
      priority: 'High',
      priorityScore: 81,
      priorityBreakdown: { urgency: 19, financialImpact: 22, evidenceQuality: 22, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: `+${formatCurrency(upsideVal, dataset.business.currency)} potential revenue lift (estimate)`,
      timeframe: '14–30 days',
      successMeasurement: `Increase monthly "${hero.name}" units by 10–15%.`,
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 10. Growth Opportunity: Cross-Sell Lower-Share Products
  if (products.length >= 2 && products[products.length - 1].revenue > 0 && products[0].productId !== products[products.length - 1].productId) {
    const tail = products[products.length - 1];
    const hero = products[0];
    const liftVal = Math.round(tail.revenue * 0.25);
    insights.push({
      key: `growth-bundle-${tail.productId}`,
      category: 'growth',
      title: `Boost "${tail.name}" (${tail.revenueSharePct.toFixed(1)}% share) via combo bundles`,
      problem: `"${tail.name}" trails your top product "${hero.name}" (${hero.revenueSharePct.toFixed(1)}% share).`,
      evidence: `Generated ${formatCurrency(tail.revenue, dataset.business.currency)} across ${Math.round(tail.quantitySold * 100) / 100} units.`,
      possibleCause: 'Hypothesis: Low visibility at checkout or single-item buying habits.',
      isHypothesis: true,
      financialImpact: `Lifting "${tail.name}" sales by 25% adds ~${formatCurrency(liftVal, dataset.business.currency)}.`,
      estimatedImpactValue: liftVal,
      recommendedAction: `Pair "${tail.name}" with "${hero.name}" at checkout for a small combo discount.`,
      priority: 'Medium',
      priorityScore: 75,
      priorityBreakdown: { urgency: 16, financialImpact: 19, evidenceQuality: 22, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: `+${formatCurrency(liftVal, dataset.business.currency)} incremental sales (estimate)`,
      timeframe: '14–30 days',
      successMeasurement: `Share of "${tail.name}" rises above ${Math.min(40, Math.round(tail.revenueSharePct + 5))}%.`,
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 11. Growth Opportunity: 5% Pricing / Margin Optimization
  if (totalRevenue > 0) {
    const uplift5Pct = Math.round(totalRevenue * 0.05);
    insights.push({
      key: 'growth-pricing-uplift',
      category: 'growth',
      title: 'Test a 5% price or margin uplift on top-moving items',
      problem: `Even small pricing or cost improvements compound directly into net profit (${formatCurrency(netProfit, dataset.business.currency)} current net profit).`,
      evidence: `Based on ${formatCurrency(totalRevenue, dataset.business.currency)} total revenue${netMarginPct !== null ? ` at ${netMarginPct.toFixed(1)}% net margin` : ''}.`,
      possibleCause: 'Hypothesis: Top products often tolerate modest 4–6% price adjustments without volume loss.',
      isHypothesis: true,
      financialImpact: `A 5% top-line lift adds ~${formatCurrency(uplift5Pct, dataset.business.currency)}.`,
      estimatedImpactValue: uplift5Pct,
      recommendedAction: 'Preview +5% selling price in the What-If Simulator before updating shelf prices.',
      priority: 'Medium',
      priorityScore: 73,
      priorityBreakdown: { urgency: 15, financialImpact: 20, evidenceQuality: 20, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: `~${formatCurrency(uplift5Pct, dataset.business.currency)} potential profit boost (estimate)`,
      timeframe: '7–14 days',
      successMeasurement: 'Net margin expands without reducing unit sales.',
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 12. Growth Opportunity: Forecasting Readiness or Positive Momentum
  if (totalRevenue > 0 && monthlySeries.length < 3) {
    const needed = 3 - monthlySeries.length;
    insights.push({
      key: 'growth-history-forecasting',
      category: 'growth',
      title: `Add ${needed} more month${needed > 1 ? 's' : ''} of data to unlock demand predictions`,
      problem: `You currently have ${monthlySeries.length} month${monthlySeries.length > 1 ? 's' : ''} entered; statistical forecasting requires at least 3 months.`,
      evidence: `Entered revenue so far: ${formatCurrency(totalRevenue, dataset.business.currency)} across ${monthlySeries.map((m) => m.label).join(', ')}.`,
      possibleCause: 'Multi-month history is needed to measure trend direction and seasonal swings.',
      isHypothesis: false,
      financialImpact: 'Prevents over-ordering or running out of high-demand items.',
      estimatedImpactValue: Math.round(totalRevenue * 0.08),
      recommendedAction: 'Use Upload Data to enter 1–2 prior months of sales and expenses.',
      priority: 'Medium',
      priorityScore: 70,
      priorityBreakdown: { urgency: 15, financialImpact: 16, evidenceQuality: 21, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: 'Unlocks Lowest / Average / Highest 6-month sales forecasts',
      timeframe: '5 minutes',
      successMeasurement: '3+ distinct monthly periods recorded.',
      dataLabel: 'Estimated Opportunity',
    });
  } else if (revenueGrowthPct !== null && revenueGrowthPct > 3) {
    insights.push({
      key: 'growth-momentum-capture',
      category: 'growth',
      title: `Capitalize on +${revenueGrowthPct.toFixed(1)}% recent monthly growth`,
      problem: 'Sales momentum increased in the latest period, creating upside if stock stays available.',
      evidence: `Latest month grew +${revenueGrowthPct.toFixed(1)}% over the prior month.`,
      possibleCause: 'Rising customer demand or effective product mix.',
      isHypothesis: true,
      financialImpact: `Sustaining this pace adds ~${formatCurrency(Math.round((monthlySeries[len - 1]?.revenue ?? 0) * 0.1), dataset.business.currency)} next month.`,
      estimatedImpactValue: Math.round((monthlySeries[len - 1]?.revenue ?? 0) * 0.1),
      recommendedAction: 'Check Inventory Intelligence reorder levels for your top 2 products before next month.',
      priority: 'High',
      priorityScore: 79,
      priorityBreakdown: { urgency: 18, financialImpact: 21, evidenceQuality: 22, implementationEase: 18 },
      difficulty: 'Low',
      estimatedImprovement: 'Captures +8–10% recurring demand (estimate)',
      timeframe: '7–21 days',
      successMeasurement: 'Zero stockouts on top-tier SKUs next month.',
      dataLabel: 'Estimated Opportunity',
    });
  }

  // 13. Minimal-Input Guidance: Sales recorded without Operating Expenses
  if (totalRevenue > 0 && expenseTx.length === 0) {
    insights.push({
      key: 'risk-missing-expenses',
      category: 'risk',
      title: 'Sales recorded without expenses — Net Profit reflects gross inflow only',
      problem: 'No operating expenses (rent, stock purchases, payroll, utilities) have been logged for the entered period.',
      evidence: `Total Revenue is ${formatCurrency(totalRevenue, dataset.business.currency)} with ${formatCurrency(0, dataset.business.currency)} recorded expenses across ${monthlySeries.length} month${monthlySeries.length === 1 ? '' : 's'}.`,
      possibleCause: 'Only sales entries were submitted so far.',
      isHypothesis: false,
      financialImpact: 'Net margin reads 100% until rent, supplier costs, and overheads are included.',
      estimatedImpactValue: Math.round(totalRevenue * 0.25),
      recommendedAction: 'Add your monthly expense total in Upload Data → Monthly Entry to uncover true profit margin and expense ratio.',
      priority: 'High',
      priorityScore: 84,
      priorityBreakdown: { urgency: 22, financialImpact: 20, evidenceQuality: 22, implementationEase: 20 },
      difficulty: 'Low',
      estimatedImprovement: 'Accurate net margin & profit-leakage diagnostics (actual tracking)',
      timeframe: '2 minutes',
      successMeasurement: 'Expense records added for active reporting months.',
      dataLabel: 'Calculated Result',
    });
  }

  insights.sort((a, b) => b.priorityScore - a.priorityScore);

  // Formula transparency log (Part 8 & Part 17)
  const curr = dataset.business.currency;
  const formulas: FormulaTrace[] = [
    {
      metric: 'Net Profit',
      formula: 'Total Revenue − Total Expenses',
      inputsUsed: `${formatCurrency(totalRevenue, curr)} − ${formatCurrency(totalExpenses, curr)}`,
      valueDisplay: formatCurrency(netProfit, curr),
      dataLabel: 'Calculated Result',
    },
    {
      metric: 'Gross Profit',
      formula: 'Total Revenue − Cost of Goods Sold (COGS)',
      inputsUsed:
        totalCogs !== null
          ? `${formatCurrency(totalRevenue, curr)} − ${formatCurrency(totalCogs, curr)}`
          : 'Requires product purchase cost and quantity sold',
      valueDisplay: grossProfit !== null ? formatCurrency(grossProfit, curr) : 'Insufficient COGS Data',
      dataLabel: grossProfit !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Gross Profit Margin',
      formula: '(Gross Profit / Revenue) × 100',
      inputsUsed:
        grossProfit !== null && totalRevenue > 0
          ? `(${formatCurrency(grossProfit, curr)} / ${formatCurrency(totalRevenue, curr)}) × 100`
          : 'Requires Gross Profit and non-zero Revenue',
      valueDisplay: grossMarginPct !== null ? formatPct(grossMarginPct) : 'Insufficient Data',
      dataLabel: grossMarginPct !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Net Profit Margin',
      formula: '(Net Profit / Revenue) × 100',
      inputsUsed:
        totalRevenue > 0
          ? `(${formatCurrency(netProfit, curr)} / ${formatCurrency(totalRevenue, curr)}) × 100`
          : 'Requires non-zero Revenue',
      valueDisplay: netMarginPct !== null ? formatPct(netMarginPct) : 'Insufficient Data',
      dataLabel: netMarginPct !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Expense Ratio',
      formula: '(Total Expenses / Revenue) × 100',
      inputsUsed:
        totalRevenue > 0
          ? `(${formatCurrency(totalExpenses, curr)} / ${formatCurrency(totalRevenue, curr)}) × 100`
          : 'Requires non-zero Revenue',
      valueDisplay: expenseRatioPct !== null ? formatPct(expenseRatioPct) : 'Insufficient Data',
      dataLabel: expenseRatioPct !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Revenue Growth (MoM)',
      formula: '((Current Revenue − Previous Revenue) / |Previous Revenue|) × 100',
      inputsUsed:
        len >= 2
          ? `(${formatCurrency(monthlySeries[len - 1].revenue, curr)} − ${formatCurrency(monthlySeries[len - 2].revenue, curr)}) / ${formatCurrency(monthlySeries[len - 2].revenue, curr)}`
          : 'Requires >= 2 monthly periods',
      valueDisplay: revenueGrowthPct !== null ? formatPct(revenueGrowthPct) : 'Insufficient Data',
      dataLabel: revenueGrowthPct !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Average Order Value',
      formula: 'Total Revenue / Number of Orders',
      inputsUsed:
        orderCount > 0 ? `${formatCurrency(totalRevenue, curr)} / ${orderCount} orders` : 'No sales orders',
      valueDisplay: averageOrderValue !== null ? formatCurrency(averageOrderValue, curr) : 'Insufficient Data',
      dataLabel: averageOrderValue !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Inventory Turnover',
      formula: 'COGS / Average Inventory Value',
      inputsUsed:
        totalCogs !== null && totalInventoryValue !== null
          ? `${formatCurrency(totalCogs, curr)} / ${formatCurrency(totalInventoryValue, curr)}`
          : 'Requires COGS and stocked inventory valuation',
      valueDisplay: inventoryTurnover !== null ? `${inventoryTurnover.toFixed(2)}x` : 'Insufficient Data',
      dataLabel: inventoryTurnover !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Marketing ROI (Verified)',
      formula: '((Attributed Revenue − Attributed Spend) / Attributed Spend) × 100',
      inputsUsed:
        attributedSpend > 0
          ? `(${formatCurrency(totalAttributedRevenue, curr)} − ${formatCurrency(attributedSpend, curr)}) / ${formatCurrency(attributedSpend, curr)}`
          : 'Requires campaign with attributed revenue',
      valueDisplay: verifiedRoiPct !== null ? formatPct(verifiedRoiPct) : 'Insufficient Data',
      dataLabel: verifiedRoiPct !== null ? 'Calculated Result' : 'Insufficient Data',
    },
    {
      metric: 'Customer Acquisition Cost (CAC)',
      formula: 'Marketing Spend / New Customers Acquired',
      inputsUsed:
        totalNewCustomers > 0
          ? `${formatCurrency(spendWithCustomerCount, curr)} / ${totalNewCustomers} customers`
          : 'Requires new customers count on campaigns',
      valueDisplay: cac !== null ? formatCurrency(cac, curr) : 'Insufficient Data',
      dataLabel: cac !== null ? 'Calculated Result' : 'Insufficient Data',
    },
  ];

  // Correlations (never confuse correlation with causation)
  const revArr = monthlySeries.map((m) => m.revenue);
  const expArr = monthlySeries.map((m) => m.expenses);
  const profArr = monthlySeries.map((m) => m.netProfit);
  const revExpCorr = pearsonCorrelation(revArr, expArr);
  const expProfCorr = pearsonCorrelation(expArr, profArr);

  const correlations = [
    {
      pair: 'Monthly Revenue vs Operating Expenses',
      coefficient: revExpCorr,
      interpretation:
        revExpCorr === null
          ? 'Requires >= 3 months to evaluate correlation.'
          : revExpCorr > 0.6
            ? `Strong positive co-movement (r = ${revExpCorr.toFixed(2)}). Note: correlation does not establish causation.`
            : `Moderate/weak co-movement (r = ${revExpCorr.toFixed(2)}).`,
    },
    {
      pair: 'Monthly Expenses vs Net Profit',
      coefficient: expProfCorr,
      interpretation:
        expProfCorr === null
          ? 'Requires >= 3 months to evaluate correlation.'
          : expProfCorr < -0.4
            ? `Inverse co-movement (r = ${expProfCorr.toFixed(2)}): higher expense months coincide with lower net profit.`
            : `Correlation r = ${expProfCorr.toFixed(2)}. Note: correlation does not imply direct causation.`,
    },
  ];

  // Data availability & quality
  const missingCapabilities: string[] = [];
  if (salesTx.length === 0) missingCapabilities.push('Sales transactions needed for revenue & product trends.');
  if (expenseTx.length === 0) missingCapabilities.push('Expense records needed for net profit & leakage detection.');
  if (!hasAnyCost) missingCapabilities.push('Product purchase costs needed for COGS, gross margin & inventory turnover.');
  if (dataset.products.every((p) => p.stockQty === null))
    missingCapabilities.push('Stock quantities needed for reorder alerts & stock valuation.');
  if (totalCustomers === 0) missingCapabilities.push('Customer names/IDs needed for retention & CLV analysis.');
  if (dataset.campaigns.length === 0) missingCapabilities.push('Marketing campaigns needed for CAC & campaign ROI.');

  const latestBatchScore =
    dataset.uploadBatches.length > 0
      ? dataset.uploadBatches[dataset.uploadBatches.length - 1].dataQualityScore
      : filteredTx.length > 0
        ? 92
        : 0;

  return {
    generatedAt: new Date().toISOString(),
    dateRange: { start, end },
    dataQualityScore: latestBatchScore,
    dataAvailability: {
      hasSales: salesTx.length > 0,
      hasExpenses: expenseTx.length > 0,
      hasProducts: products.length > 0,
      hasProductCosts: hasAnyCost,
      hasInventory: dataset.products.some((p) => p.stockQty !== null),
      hasCustomers: totalCustomers > 0,
      hasMarketing: dataset.campaigns.length > 0,
      monthsCount: monthlySeries.length,
      missingCapabilities,
    },
    kpis: {
      totalRevenue: Math.round(totalRevenue),
      totalExpenses: Math.round(totalExpenses),
      totalCogs: totalCogs !== null ? Math.round(totalCogs) : null,
      grossProfit: grossProfit !== null ? Math.round(grossProfit) : null,
      netProfit: Math.round(netProfit),
      grossMarginPct,
      netMarginPct,
      expenseRatioPct,
      revenueGrowthPct,
      expenseGrowthPct,
      averageOrderValue,
      orderCount,
      inventoryTurnover,
      totalInventoryValue,
    },
    healthScore: {
      overall: overallHealth,
      financialHealth: financialHealthScore,
      revenuePerformance: revenuePerformanceScore,
      profitability: profitabilityScore,
      costEfficiency: costEfficiencyScore,
      riskIndicator,
      growthIndicator,
      strengths,
      weaknesses,
      priorityAreas,
      summary:
        totalRevenue === 0 && totalExpenses === 0
          ? 'No business transactions recorded yet. Upload a file, add a Quick Business Ledger Entry, or load the sample dataset to generate business intelligence.'
          : `${dataset.business.name} recorded ${formatCurrency(totalRevenue, curr)} revenue and ${formatCurrency(netProfit, curr)} net profit (${netMarginPct !== null ? netMarginPct.toFixed(1) : '0'}% margin) across ${monthlySeries.length} month${monthlySeries.length === 1 ? '' : 's'}.`,
      methodologyNote:
        'Transparent weighted composite (25% Financial Health, 25% Revenue Performance, 25% Profitability, 25% Cost Efficiency). Operational benchmark only — not a credit or audited financial rating.',
    },
    monthlySeries,
    expenseBreakdown,
    products,
    customers: {
      hasData: totalCustomers > 0,
      totalCustomers,
      repeatCustomers,
      repeatRatePct,
      retentionRatePct,
      averagePurchaseFrequency: avgFreq,
      averageOrderValue: custAov,
      estimatedClv,
      clvAssumptions:
        'Assumes 18-month active customer lifespan × purchase frequency × average order value × gross margin (or 35% baseline if COGS absent).',
      segments,
      topCustomers: custList.slice(0, 8).map((c) => ({
        customerId: c.customerId,
        name: c.name,
        orders: c.orders,
        totalSpent: Math.round(c.totalSpent),
        lastDate: c.lastDate,
      })),
    },
    marketing: {
      hasData: dataset.campaigns.length > 0,
      totalBudget,
      totalSpend,
      budgetUtilizationPct: totalBudget > 0 ? (totalSpend / totalBudget) * 100 : null,
      totalAttributedRevenue,
      attributedCampaignCount: attributedCamps.length,
      unattributedCampaignCount: dataset.campaigns.length - attributedCamps.length,
      verifiedRoiPct,
      totalNewCustomers,
      cac,
      campaigns: campaignAnalytics,
    },
    forecasts: {
      revenue: revenueForecast,
      expense: expenseForecast,
      profit: profitForecast,
    },
    gst,
    insights,
    formulas,
    correlations,
  };
}

export interface SimulationInput {
  priceDeltaPct: number;
  volumeDeltaPct: number;
  productCostDeltaPct: number;
  opexDeltaPct: number;
  marketingDeltaPct: number;
  conversionDeltaPct: number;
}

export interface SimulationResult {
  label: string;
  projectedRevenue: number;
  projectedCogs: number | null;
  projectedOpex: number;
  projectedTotalCosts: number;
  projectedGrossProfit: number | null;
  projectedNetProfit: number;
  projectedNetMarginPct: number | null;
  breakEvenRevenue: number | null;
  netProfitDelta: number;
  potentialSavings: number;
}

export function runWhatIfSimulation(
  snapshot: AnalyticsSnapshot,
  input: SimulationInput,
  label = 'Custom Hypothetical Scenario'
): SimulationResult {
  const baseRev = snapshot.kpis.totalRevenue;
  const baseCogs = snapshot.kpis.totalCogs ?? 0;
  const hasCogs = snapshot.kpis.totalCogs !== null;
  const baseTotalExp = snapshot.kpis.totalExpenses;
  const baseOpex = Math.max(0, baseTotalExp);
  const baseMkt = snapshot.marketing.totalSpend;

  const effectiveVolMultiplier =
    (1 + input.volumeDeltaPct / 100) * (1 + input.conversionDeltaPct / 100);
  const priceMultiplier = 1 + input.priceDeltaPct / 100;

  const projectedRevenue = Math.max(0, Math.round(baseRev * priceMultiplier * effectiveVolMultiplier));
  const projectedCogs = hasCogs
    ? Math.max(0, Math.round(baseCogs * effectiveVolMultiplier * (1 + input.productCostDeltaPct / 100)))
    : null;

  const nonMktOpex = Math.max(0, baseOpex - baseMkt);
  const projectedMkt = Math.max(0, baseMkt * (1 + input.marketingDeltaPct / 100));
  const projectedOpex = Math.round(nonMktOpex * (1 + input.opexDeltaPct / 100) + projectedMkt);
  const projectedTotalCosts = projectedOpex;
  const projectedGrossProfit = projectedCogs !== null ? projectedRevenue - projectedCogs : null;
  const projectedNetProfit = projectedRevenue - projectedTotalCosts;
  const projectedNetMarginPct = projectedRevenue > 0 ? (projectedNetProfit / projectedRevenue) * 100 : null;

  const contribRatio =
    projectedRevenue > 0 && projectedCogs !== null
      ? (projectedRevenue - projectedCogs) / projectedRevenue
      : projectedRevenue > 0
        ? 0.4
        : 0;
  const breakEvenRevenue = contribRatio > 0 ? Math.round(projectedOpex / contribRatio) : null;

  const netProfitDelta = projectedNetProfit - snapshot.kpis.netProfit;
  const potentialSavings = Math.max(0, baseTotalExp - projectedTotalCosts);

  return {
    label,
    projectedRevenue,
    projectedCogs,
    projectedOpex,
    projectedTotalCosts,
    projectedGrossProfit,
    projectedNetProfit,
    projectedNetMarginPct,
    breakEvenRevenue,
    netProfitDelta,
    potentialSavings,
  };
}

// Part 11: Report Builders (Full Timeline, Monthly Focus, Quarterly Summary)
export interface TimelineReport {
  grouping: 'daily' | 'weekly' | 'monthly' | 'quarterly';
  startDate: string | null;
  endDate: string | null;
  summary: AnalyticsSnapshot['kpis'];
  periods: Array<{
    key: string;
    label: string;
    revenue: number;
    expenses: number;
    profit: number;
    salesCount: number;
    topProduct: string;
  }>;
  alerts: StructuredInsight[];
  hasData: boolean;
}

function isoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 7);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function quarterFromDate(dateStr: string): string {
  const y = dateStr.slice(0, 4);
  const m = Number(dateStr.slice(5, 7));
  const q = Math.ceil(m / 3);
  return `${y}-Q${q}`;
}

export function buildFullTimelineReport(
  dataset: BusinessDataset,
  grouping: 'daily' | 'weekly' | 'monthly' | 'quarterly',
  startDate?: string | null,
  endDate?: string | null
): TimelineReport {
  const snap = buildAnalyticsSnapshot(dataset, { start: startDate, end: endDate });
  const txs = dataset.transactions.filter((tx) => {
    if (startDate && tx.date < startDate) return false;
    if (endDate && tx.date > endDate) return false;
    return true;
  });

  const groups: Record<string, LedgerTransaction[]> = {};
  for (const tx of txs) {
    const key =
      grouping === 'daily'
        ? tx.date
        : grouping === 'weekly'
          ? isoWeekKey(tx.date)
          : grouping === 'monthly'
            ? tx.date.slice(0, 7)
            : quarterFromDate(tx.date);
    if (!groups[key]) groups[key] = [];
    groups[key].push(tx);
  }

  const periods = Object.keys(groups)
    .sort()
    .map((key) => {
      const list = groups[key];
      const sales = list.filter((t) => t.type === 'sale');
      const exps = list.filter((t) => t.type === 'expense');
      const rev = sales.reduce((a, b) => a + b.amount, 0);
      const exp = exps.reduce((a, b) => a + b.amount, 0);
      const prodRev: Record<string, number> = {};
      sales.forEach((s) => {
        if (s.productName) prodRev[s.productName] = (prodRev[s.productName] || 0) + s.amount;
      });
      const topProd = Object.entries(prodRev).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
      return {
        key,
        label: grouping === 'monthly' ? monthLabel(key) : key,
        revenue: Math.round(rev),
        expenses: Math.round(exp),
        profit: Math.round(rev - exp),
        salesCount: sales.length,
        topProduct: topProd,
      };
    });

  return {
    grouping,
    startDate: startDate ?? null,
    endDate: endDate ?? null,
    summary: snap.kpis,
    periods,
    alerts: snap.insights.slice(0, 5),
    hasData: txs.length > 0,
  };
}

export interface MonthlyFocusReport {
  monthKey: string;
  monthLabel: string;
  previousMonthKey: string | null;
  hasData: boolean;
  snapshot: AnalyticsSnapshot;
  comparison: {
    revenueGrowthPct: number | null;
    expenseGrowthPct: number | null;
    profitChangePct: number | null;
    previousRevenue: number | null;
    previousExpenses: number | null;
    previousNetProfit: number | null;
  };
  bestProducts: ProductAnalytics[];
  lowestProducts: ProductAnalytics[];
  inventoryAlerts: ProductAnalytics[];
}

export function buildMonthlyFocusReport(dataset: BusinessDataset, monthKey: string): MonthlyFocusReport {
  const allMonths = Array.from(new Set(dataset.transactions.map((t) => t.date.slice(0, 7)))).sort();
  const idx = allMonths.indexOf(monthKey);
  const prevMonthKey = idx > 0 ? allMonths[idx - 1] : null;

  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-31`;
  const snapshot = buildAnalyticsSnapshot(dataset, { start: monthStart, end: monthEnd });

  let prevRevenue: number | null = null;
  let prevExpenses: number | null = null;
  let prevNetProfit: number | null = null;
  if (prevMonthKey) {
    const prevSnap = buildAnalyticsSnapshot(dataset, {
      start: `${prevMonthKey}-01`,
      end: `${prevMonthKey}-31`,
    });
    prevRevenue = prevSnap.kpis.totalRevenue;
    prevExpenses = prevSnap.kpis.totalExpenses;
    prevNetProfit = prevSnap.kpis.netProfit;
  }

  const activeProducts = snapshot.products.filter((p) => p.revenue > 0);
  const inventoryAlerts = snapshot.products.filter(
    (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock' || p.stockStatus === 'Overstock'
  );

  return {
    monthKey,
    monthLabel: monthLabel(monthKey),
    previousMonthKey: prevMonthKey,
    hasData: snapshot.dataAvailability.hasSales || snapshot.dataAvailability.hasExpenses,
    snapshot,
    comparison: {
      revenueGrowthPct: prevRevenue !== null ? computeGrowthPct(snapshot.kpis.totalRevenue, prevRevenue) : null,
      expenseGrowthPct: prevExpenses !== null ? computeGrowthPct(snapshot.kpis.totalExpenses, prevExpenses) : null,
      profitChangePct: prevNetProfit !== null ? computeGrowthPct(snapshot.kpis.netProfit, prevNetProfit) : null,
      previousRevenue: prevRevenue,
      previousExpenses: prevExpenses,
      previousNetProfit: prevNetProfit,
    },
    bestProducts: activeProducts.slice(0, 3),
    lowestProducts: [...activeProducts].reverse().slice(0, 3),
    inventoryAlerts,
  };
}

export interface QuarterlySummaryReport {
  quarterKey: string;
  previousQuarterKey: string | null;
  hasData: boolean;
  snapshot: AnalyticsSnapshot;
  comparison: {
    revenueGrowthPct: number | null;
    expenseGrowthPct: number | null;
    profitChangePct: number | null;
    previousRevenue: number | null;
    previousExpenses: number | null;
    previousNetProfit: number | null;
  };
  monthByMonth: MonthlyPeriodSummary[];
}

function quarterBounds(qKey: string): { start: string; end: string } {
  const [yStr, qStr] = qKey.split('-Q');
  const y = Number(yStr);
  const q = Number(qStr);
  const startM = (q - 1) * 3 + 1;
  const endM = q * 3;
  return {
    start: `${y}-${String(startM).padStart(2, '0')}-01`,
    end: `${y}-${String(endM).padStart(2, '0')}-31`,
  };
}

export function buildQuarterlySummaryReport(
  dataset: BusinessDataset,
  quarterKey: string
): QuarterlySummaryReport {
  const allQuarters = Array.from(new Set(dataset.transactions.map((t) => quarterFromDate(t.date)))).sort();
  const idx = allQuarters.indexOf(quarterKey);
  const prevQuarterKey = idx > 0 ? allQuarters[idx - 1] : null;

  const { start, end } = quarterBounds(quarterKey);
  const snapshot = buildAnalyticsSnapshot(dataset, { start, end });

  let prevRevenue: number | null = null;
  let prevExpenses: number | null = null;
  let prevNetProfit: number | null = null;
  if (prevQuarterKey) {
    const prevB = quarterBounds(prevQuarterKey);
    const prevSnap = buildAnalyticsSnapshot(dataset, prevB);
    prevRevenue = prevSnap.kpis.totalRevenue;
    prevExpenses = prevSnap.kpis.totalExpenses;
    prevNetProfit = prevSnap.kpis.netProfit;
  }

  return {
    quarterKey,
    previousQuarterKey: prevQuarterKey,
    hasData: snapshot.dataAvailability.hasSales || snapshot.dataAvailability.hasExpenses,
    snapshot,
    comparison: {
      revenueGrowthPct: prevRevenue !== null ? computeGrowthPct(snapshot.kpis.totalRevenue, prevRevenue) : null,
      expenseGrowthPct: prevExpenses !== null ? computeGrowthPct(snapshot.kpis.totalExpenses, prevExpenses) : null,
      profitChangePct: prevNetProfit !== null ? computeGrowthPct(snapshot.kpis.netProfit, prevNetProfit) : null,
      previousRevenue: prevRevenue,
      previousExpenses: prevExpenses,
      previousNetProfit: prevNetProfit,
    },
    monthByMonth: snapshot.monthlySeries,
  };
}
