import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { AnalyticsSnapshot, BusinessDataset, Role } from '../src/shared/types.ts';
import { formatCurrency } from '../src/shared/analyticsEngine.ts';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

export interface AiAssistantReply {
  answer: string;
  mode: 'gemini-4-hydrogen' | 'deterministic-fallback';
  referencedMetrics: Array<{ label: string; value: string; classification: string }>;
  chartData?: Array<{ name: string; value: number; secondary?: number }>;
  chartTitle?: string;
  missingDataNotes: string[];
}

function buildRoleScopedContext(
  role: Role,
  dataset: BusinessDataset,
  snapshot: AnalyticsSnapshot
): Record<string, unknown> {
  const curr = dataset.business.currency;
  if (role === 'employee') {
    return {
      role: 'employee',
      businessName: dataset.business.name,
      permittedScope: 'Inventory Intelligence ONLY (read-only). No financial, sales, customer, marketing, or tax data.',
      inventoryItems: snapshot.products.map((p) => ({
        name: p.name,
        category: p.category,
        stockQty: p.stockQty,
        reorderLevel: p.reorderLevel,
        stockStatus: p.stockStatus,
        sellingPrice: p.sellingPrice !== null ? formatCurrency(p.sellingPrice, curr) : 'Not set',
        estimatedReorderUnits: p.estimatedReorderUnits,
      })),
    };
  }

  if (role === 'manager') {
    return {
      role: 'manager',
      businessName: dataset.business.name,
      currency: curr,
      permittedScope: 'Sales, Inventory, Customer, and Marketing Intelligence only (financial profit/expense/tax excluded).',
      salesSummary: {
        totalRevenue: formatCurrency(snapshot.kpis.totalRevenue, curr),
        revenueGrowthPct: snapshot.kpis.revenueGrowthPct,
        orderCount: snapshot.kpis.orderCount,
        averageOrderValue: formatCurrency(snapshot.kpis.averageOrderValue, curr),
      },
      monthlyRevenue: snapshot.monthlySeries.map((m) => ({ month: m.label, revenue: m.revenue })),
      products: snapshot.products.map((p) => ({
        name: p.name,
        revenue: p.revenue,
        quantitySold: p.quantitySold,
        trendRank: p.trendRank,
        stockQty: p.stockQty,
        reorderLevel: p.reorderLevel,
        stockStatus: p.stockStatus,
      })),
      customers: {
        totalCustomers: snapshot.customers.totalCustomers,
        repeatRatePct: snapshot.customers.repeatRatePct,
      },
      marketing: snapshot.marketing,
    };
  }

  // Owner: complete authorized context
  return {
    role: 'owner',
    businessName: dataset.business.name,
    currency: curr,
    dataQualityScore: snapshot.dataQualityScore,
    missingCapabilities: snapshot.dataAvailability.missingCapabilities,
    kpis: snapshot.kpis,
    healthScore: snapshot.healthScore,
    monthlySeries: snapshot.monthlySeries,
    expenseBreakdown: snapshot.expenseBreakdown,
    products: snapshot.products.map((p) => ({
      name: p.name,
      revenue: p.revenue,
      grossProfit: p.grossProfit,
      grossMarginPct: p.grossMarginPct,
      trendRank: p.trendRank,
      stockQty: p.stockQty,
      reorderLevel: p.reorderLevel,
      stockStatus: p.stockStatus,
      estimatedReorderUnits: p.estimatedReorderUnits,
    })),
    revenueForecast: snapshot.forecasts.revenue.horizons,
    forecastSufficiency: snapshot.forecasts.revenue.dataSufficiencyStatus,
    marketingSummary: {
      totalSpend: snapshot.marketing.totalSpend,
      verifiedRoiPct: snapshot.marketing.verifiedRoiPct,
      cac: snapshot.marketing.cac,
      unattributedCampaigns: snapshot.marketing.unattributedCampaignCount,
    },
    gstSummary: {
      status: snapshot.gst.registrationStatus,
      outputGstEstimate: snapshot.gst.outputGstEstimate,
      inputGstEstimate: snapshot.gst.inputGstEstimate,
      netGstPayable: snapshot.gst.netGstPayable,
    },
    topInsights: snapshot.insights.slice(0, 6).map((i) => ({
      title: i.title,
      evidence: i.evidence,
      recommendedAction: i.recommendedAction,
      priority: i.priority,
    })),
  };
}

function deterministicFallbackAnswer(
  question: string,
  role: Role,
  dataset: BusinessDataset,
  snapshot: AnalyticsSnapshot
): AiAssistantReply {
  const q = question.toLowerCase();
  const curr = dataset.business.currency;

  if (role === 'employee') {
    const lowStock = snapshot.products.filter(
      (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
    );
    if (q.includes('profit') || q.includes('revenue') || q.includes('expense') || q.includes('tax') || q.includes('gst') || q.includes('marketing')) {
      return {
        answer:
          'Your Employee role has read-only access to Inventory Intelligence only. Financial, sales, marketing, and tax figures are restricted to Owner/Manager roles.',
        mode: 'deterministic-fallback',
        referencedMetrics: [
          { label: 'Tracked SKUs', value: String(snapshot.products.length), classification: 'Actual Data' },
          { label: 'Low-Stock Alerts', value: String(lowStock.length), classification: 'Calculated Result' },
        ],
        missingDataNotes: [],
      };
    }

    return {
      answer:
        lowStock.length > 0
          ? `Inventory status check: ${lowStock.length} product(s) currently require restocking attention: ${lowStock
              .map((p) => `${p.name} (${p.stockQty} left vs reorder level ${p.reorderLevel})`)
              .join('; ')}.`
          : `All ${snapshot.products.length} tracked inventory products are currently above their reorder levels.`,
      mode: 'deterministic-fallback',
      referencedMetrics: [
        { label: 'Tracked Products', value: String(snapshot.products.length), classification: 'Actual Data' },
        { label: 'Low Stock Items', value: String(lowStock.length), classification: 'Calculated Result' },
      ],
      chartTitle: 'Stock Quantity by Product',
      chartData: snapshot.products
        .filter((p) => p.stockQty !== null)
        .map((p) => ({ name: p.name.slice(0, 22), value: p.stockQty ?? 0, secondary: p.reorderLevel ?? 0 })),
      missingDataNotes: [],
    };
  }

  if (role === 'manager' && (q.includes('profit') || q.includes('expense') || q.includes('gst') || q.includes('tax'))) {
    return {
      answer:
        'Your Manager role is authorized for Sales, Inventory, Customer, and Marketing Intelligence. Detailed net profit, operating expenses, and GST tax filings are restricted to the Owner role.',
      mode: 'deterministic-fallback',
      referencedMetrics: [
        { label: 'Total Revenue', value: formatCurrency(snapshot.kpis.totalRevenue, curr), classification: 'Calculated Result' },
        { label: 'Orders', value: String(snapshot.kpis.orderCount), classification: 'Calculated Result' },
      ],
      missingDataNotes: [],
    };
  }

  if (q.includes('restock') || q.includes('inventory') || q.includes('stock')) {
    const lowStock = snapshot.products.filter(
      (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
    );
    return {
      answer:
        lowStock.length > 0
          ? `${lowStock.length} product(s) need restocking: ${lowStock
              .map(
                (p) =>
                  `${p.name} has ${p.stockQty} units (reorder threshold ${p.reorderLevel}; suggested reorder ~${p.estimatedReorderUnits ?? 'review'} units)`
              )
              .join('. ')}.`
          : 'No products are currently below their configured reorder levels.',
      mode: 'deterministic-fallback',
      referencedMetrics: lowStock.slice(0, 3).map((p) => ({
        label: p.name,
        value: `${p.stockQty ?? 0} units (${p.stockStatus})`,
        classification: 'Actual Data',
      })),
      chartTitle: 'Current Stock vs Reorder Level',
      chartData: snapshot.products
        .filter((p) => p.stockQty !== null)
        .map((p) => ({ name: p.name.slice(0, 20), value: p.stockQty ?? 0, secondary: p.reorderLevel ?? 0 })),
      missingDataNotes: snapshot.dataAvailability.missingCapabilities,
    };
  }

  if (q.includes('forecast') || q.includes('next month')) {
    const next1 = snapshot.forecasts.revenue.horizons[0];
    return {
      answer:
        snapshot.forecasts.revenue.dataSufficiencyStatus === 'Insufficient'
          ? `Forecasting is unavailable: ${snapshot.forecasts.revenue.limitationReason}`
          : `Based on ${snapshot.forecasts.revenue.monthsAvailable} months using ${snapshot.forecasts.revenue.modelUsed}, next month's average revenue prediction is ${formatCurrency(next1.averagePrediction, curr)} (prediction interval: ${formatCurrency(next1.lowestPrediction, curr)} to ${formatCurrency(next1.highestPrediction, curr)}). Note: this range reflects statistical uncertainty, not a guarantee.`,
      mode: 'deterministic-fallback',
      referencedMetrics: [
        { label: 'Lowest Prediction', value: formatCurrency(next1.lowestPrediction, curr), classification: 'Prediction' },
        { label: 'Average Prediction', value: formatCurrency(next1.averagePrediction, curr), classification: 'Prediction' },
        { label: 'Highest Prediction', value: formatCurrency(next1.highestPrediction, curr), classification: 'Prediction' },
      ],
      missingDataNotes: snapshot.forecasts.revenue.limitationReason ? [snapshot.forecasts.revenue.limitationReason] : [],
    };
  }

  if (q.includes('10%') && q.includes('expense') && role === 'owner') {
    const newExp = Math.round(snapshot.kpis.totalExpenses * 0.9);
    const newProfit = snapshot.kpis.totalRevenue - newExp;
    const gain = newProfit - snapshot.kpis.netProfit;
    return {
      answer: `Hypothetical Simulation: Reducing operating expenses by 10% lowers total expenses from ${formatCurrency(snapshot.kpis.totalExpenses, curr)} to ${formatCurrency(newExp, curr)}, increasing Net Profit by ${formatCurrency(gain, curr)} to ${formatCurrency(newProfit, curr)}.`,
      mode: 'deterministic-fallback',
      referencedMetrics: [
        { label: 'Actual Net Profit', value: formatCurrency(snapshot.kpis.netProfit, curr), classification: 'Calculated Result' },
        { label: 'Simulated Net Profit (-10% Exp)', value: formatCurrency(newProfit, curr), classification: 'Hypothetical Simulation' },
      ],
      missingDataNotes: [],
    };
  }

  if (q.includes('marketing')) {
    return {
      answer: snapshot.marketing.hasData
        ? `Total marketing spend is ${formatCurrency(snapshot.marketing.totalSpend, curr)}. Across campaigns with verified revenue attribution (${snapshot.marketing.attributedCampaignCount} of ${snapshot.marketing.campaigns.length}), attributed revenue is ${formatCurrency(snapshot.marketing.totalAttributedRevenue, curr)} with verified ROI of ${snapshot.marketing.verifiedRoiPct !== null ? `${snapshot.marketing.verifiedRoiPct.toFixed(1)}%` : 'N/A'}.`
        : 'No marketing campaigns have been entered yet.',
      mode: 'deterministic-fallback',
      referencedMetrics: [
        { label: 'Total Spend', value: formatCurrency(snapshot.marketing.totalSpend, curr), classification: 'Actual Data' },
        {
          label: 'Verified ROI',
          value: snapshot.marketing.verifiedRoiPct !== null ? `${snapshot.marketing.verifiedRoiPct.toFixed(1)}%` : 'Missing Attribution',
          classification: 'Calculated Result',
        },
      ],
      missingDataNotes:
        snapshot.marketing.unattributedCampaignCount > 0
          ? [`${snapshot.marketing.unattributedCampaignCount} campaign(s) lack revenue attribution.`]
          : [],
    };
  }

  if ((q.includes('most profit') || q.includes('product')) && role === 'owner') {
    const byProfit = [...snapshot.products]
      .filter((p) => p.grossProfit !== null)
      .sort((a, b) => (b.grossProfit ?? 0) - (a.grossProfit ?? 0));
    const top = byProfit[0] || snapshot.products[0];
    return {
      answer: top
        ? `${top.name} leads with ${formatCurrency(top.revenue, curr)} revenue${top.grossProfit !== null ? ` and ${formatCurrency(top.grossProfit, curr)} gross profit (${top.grossMarginPct?.toFixed(1)}% margin)` : ''}.`
        : 'No product sales records found yet.',
      mode: 'deterministic-fallback',
      referencedMetrics: top
        ? [
            { label: 'Top Product', value: top.name, classification: 'Actual Data' },
            { label: 'Product Revenue', value: formatCurrency(top.revenue, curr), classification: 'Calculated Result' },
          ]
        : [],
      chartTitle: 'Revenue by Product',
      chartData: snapshot.products.slice(0, 6).map((p) => ({ name: p.name.slice(0, 20), value: p.revenue })),
      missingDataNotes: snapshot.dataAvailability.missingCapabilities,
    };
  }

  // General business health / profit / leakage summary
  const topInsight = snapshot.insights[0];
  return {
    answer:
      role === 'owner'
        ? `${dataset.business.name} recorded ${formatCurrency(snapshot.kpis.totalRevenue, curr)} revenue, ${formatCurrency(snapshot.kpis.totalExpenses, curr)} expenses, and ${formatCurrency(snapshot.kpis.netProfit, curr)} net profit (${snapshot.kpis.netMarginPct?.toFixed(1) ?? '0'}% margin). ${topInsight ? `Top priority: ${topInsight.title} — ${topInsight.recommendedAction}` : ''}`
        : `${dataset.business.name} generated ${formatCurrency(snapshot.kpis.totalRevenue, curr)} across ${snapshot.kpis.orderCount} sales orders. Top revenue product: ${snapshot.products[0]?.name ?? 'N/A'}.`,
    mode: 'deterministic-fallback',
    referencedMetrics: [
      { label: 'Total Revenue', value: formatCurrency(snapshot.kpis.totalRevenue, curr), classification: 'Calculated Result' },
      ...(role === 'owner'
        ? [
            { label: 'Net Profit', value: formatCurrency(snapshot.kpis.netProfit, curr), classification: 'Calculated Result' },
            { label: 'Health Score', value: `${snapshot.healthScore.overall}/100`, classification: 'Calculated Result' },
          ]
        : []),
    ],
    chartTitle: 'Monthly Revenue Trend',
    chartData: snapshot.monthlySeries.slice(-6).map((m) => ({ name: m.label, value: m.revenue, secondary: role === 'owner' ? m.netProfit : undefined })),
    missingDataNotes: snapshot.dataAvailability.missingCapabilities,
  };
}

export async function askBusinessAssistant(
  question: string,
  role: Role,
  dataset: BusinessDataset,
  snapshot: AnalyticsSnapshot
): Promise<AiAssistantReply> {
  const fallback = deterministicFallbackAnswer(question, role, dataset, snapshot);

  if (!ai) {
    return fallback;
  }

  try {
    const contextObj = buildRoleScopedContext(role, dataset, snapshot);
    const systemInstruction = `You are PIZPREDICT AI, a concise, accurate business intelligence advisor for small retail businesses.
STRICT RULES:
1. Only use numbers, product names, and facts provided in the AUTHORIZED BUSINESS CONTEXT JSON below. NEVER invent facts, customers, stock levels, or numbers.
2. Strictly enforce role boundaries: If role is "employee", discuss ONLY inventory and stock status; politely refuse sales/financial/marketing/tax questions. If role is "manager", discuss ONLY sales, inventory, customers, and marketing; politely refuse net profit/operating expenses/GST tax questions.
3. Explicitly distinguish Actual Data, Calculated Results, Hypotheses/AI Interpretations, and Predictions (noting uncertainty).
4. Explain findings in simple, jargon-free language for a retail business owner, and state any missing data clearly.
5. Keep your answer focused, practical, and under 180 words.`;

    const geminiPromise = ai.models
      .generateContent({
        model: 'gemini-4-hydrogen',
        contents: `AUTHORIZED BUSINESS CONTEXT:\n${JSON.stringify(contextObj)}\n\nUSER QUESTION: ${question}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      })
      .then((r) => r.text?.trim() || null);

    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
    const text = await Promise.race([geminiPromise, timeoutPromise]);
    if (!text) return fallback;

    return {
      ...fallback,
      answer: text,
      mode: 'gemini-4-hydrogen',
    };
  } catch {
    return fallback;
  }
}
