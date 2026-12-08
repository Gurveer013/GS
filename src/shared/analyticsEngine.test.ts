import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnalyticsSnapshot,
  buildFullTimelineReport,
  buildMonthlyFocusReport,
  buildQuarterlySummaryReport,
  classifyProductRevenueTrends,
  computeForecast,
  computeGrowthPct,
  computeQuantityFromRevenue,
  runWhatIfSimulation,
  safeDiv,
} from './analyticsEngine';
import { createEmptyDataset, createSampleDataset } from './sampleDataset';
import { detectColumnMappings, applyColumnMappings, parseCsvText, normalizeDateString } from './dataProcessor';

test('safeDiv and computeGrowthPct guard against division by zero', () => {
  assert.equal(safeDiv(100, 0), null);
  assert.equal(safeDiv(100, 4), 25);
  assert.equal(computeGrowthPct(150, 0), null);
  assert.equal(computeGrowthPct(115, 100), 15);
  assert.equal(computeGrowthPct(80, 100), -20);
});

test('classifyProductRevenueTrends handles 1, 2, 3, 4+, and tied products accurately', () => {
  // 1 product -> Very High
  const one = classifyProductRevenueTrends([{ name: 'Alpha', revenue: 500 }]);
  assert.equal(one[0].trendRank, 'Very High');

  // 2 products -> Very High, Very Low
  const two = classifyProductRevenueTrends([
    { name: 'Beta', revenue: 200 },
    { name: 'Alpha', revenue: 500 },
  ]);
  assert.equal(two[0].name, 'Alpha');
  assert.equal(two[0].trendRank, 'Very High');
  assert.equal(two[1].name, 'Beta');
  assert.equal(two[1].trendRank, 'Very Low');

  // 3 products -> Very High, Moderate, Very Low
  const three = classifyProductRevenueTrends([
    { name: 'Low', revenue: 100 },
    { name: 'Top', revenue: 900 },
    { name: 'Mid', revenue: 400 },
  ]);
  assert.equal(three.find((p) => p.name === 'Top')?.trendRank, 'Very High');
  assert.equal(three.find((p) => p.name === 'Mid')?.trendRank, 'Moderate');
  assert.equal(three.find((p) => p.name === 'Low')?.trendRank, 'Very Low');

  // 5 products -> Very High, High, Moderate, Low, Very Low
  const five = classifyProductRevenueTrends([
    { name: 'P1', revenue: 1000 },
    { name: 'P2', revenue: 800 },
    { name: 'P3', revenue: 600 },
    { name: 'P4', revenue: 400 },
    { name: 'P5', revenue: 200 },
  ]);
  assert.equal(five.find((p) => p.name === 'P1')?.trendRank, 'Very High');
  assert.equal(five.find((p) => p.name === 'P2')?.trendRank, 'High');
  assert.equal(five.find((p) => p.name === 'P3')?.trendRank, 'Moderate');
  assert.equal(five.find((p) => p.name === 'P4')?.trendRank, 'Low');
  assert.equal(five.find((p) => p.name === 'P5')?.trendRank, 'Very Low');

  // Ties -> marked with isTied and identical tier
  const tied = classifyProductRevenueTrends([
    { name: 'A', revenue: 500 },
    { name: 'B', revenue: 500 },
    { name: 'C', revenue: 300 },
    { name: 'D', revenue: 100 },
  ]);
  assert.equal(tied.find((p) => p.name === 'A')?.trendRank, 'Very High');
  assert.equal(tied.find((p) => p.name === 'B')?.trendRank, 'Very High');
  assert.equal(tied.find((p) => p.name === 'A')?.isTied, true);
  assert.equal(tied.find((p) => p.name === 'C')?.trendRank, 'Moderate');
  assert.equal(tied.find((p) => p.name === 'D')?.trendRank, 'Very Low');
});

test('Forecast engine handles insufficient data (<3 months) and sufficient data (>=12 months)', () => {
  const emptyDs = createEmptyDataset('b1', 'Test Shop', 'Retail');
  const emptySnap = buildAnalyticsSnapshot(emptyDs);
  assert.equal(emptySnap.forecasts.revenue.dataSufficiencyStatus, 'Insufficient');
  assert.equal(emptySnap.forecasts.revenue.horizons[0].averagePrediction, null);

  const sampleDs = createSampleDataset('b2', 'Sample Mart');
  const sampleSnap = buildAnalyticsSnapshot(sampleDs);
  assert.equal(sampleSnap.forecasts.revenue.dataSufficiencyStatus, 'Sufficient');
  for (const h of sampleSnap.forecasts.revenue.horizons) {
    assert.ok(h.lowestPrediction !== null);
    assert.ok(h.averagePrediction !== null);
    assert.ok(h.highestPrediction !== null);
    assert.ok(h.lowestPrediction! <= h.averagePrediction!);
    assert.ok(h.averagePrediction! <= h.highestPrediction!);
  }
});

test('Sample dataset calculates accurate KPIs, GST, reports, and What-If simulations', () => {
  const ds = createSampleDataset('b3', 'UrbanCart');
  const snap = buildAnalyticsSnapshot(ds);

  assert.equal(snap.kpis.netProfit, snap.kpis.totalRevenue - snap.kpis.totalExpenses);
  assert.equal(snap.products.length, 6);
  assert.ok(snap.insights.length >= 3);
  assert.ok(snap.gst.outputGstEstimate > 0);
  assert.equal(snap.gst.netGstPayable, snap.gst.outputGstEstimate - snap.gst.inputGstEstimate);

  // Reports
  const tl = buildFullTimelineReport(ds, 'monthly');
  assert.equal(tl.hasData, true);
  assert.equal(tl.periods.length, 14);

  const mf = buildMonthlyFocusReport(ds, '2026-11');
  assert.equal(mf.hasData, true);
  assert.equal(mf.previousMonthKey, '2026-10');

  const qs = buildQuarterlySummaryReport(ds, '2026-Q4');
  assert.equal(qs.hasData, true);
  assert.equal(qs.previousQuarterKey, '2026-Q3');

  // What-If simulation: -10% expenses increases net profit
  const sim = runWhatIfSimulation(snap, {
    priceDeltaPct: 0,
    volumeDeltaPct: 0,
    productCostDeltaPct: 0,
    opexDeltaPct: -10,
    marketingDeltaPct: 0,
    conversionDeltaPct: 0,
  });
  assert.ok(sim.projectedNetProfit > snap.kpis.netProfit);
});

test('CSV processor normalizes dates, detects duplicates, and maps Price per Product', () => {
  const csv = [
    'Date,Product,Quantity,Price per Product,Category',
    '15/10/2026,Organic Tea,4,250,Beverages',
    '15/10/2026,Organic Tea,4,250,Beverages',
    '2026-10-18,Honey Jar,2,400,Pantry',
  ].join('\n');

  const { headers, rows } = parseCsvText(csv);
  const preview = detectColumnMappings(headers, rows);
  assert.equal(preview.duplicateCount, 1);
  assert.equal(preview.suggestedMappings.pricePerProduct, 'Price per Product');

  const normalized = applyColumnMappings(rows, preview.suggestedMappings, true);
  assert.equal(normalized.transactions.length, 2);
  assert.equal(normalized.transactions[0].date, '2026-10-15');
  assert.equal(normalized.transactions[0].amount, 1000);
  assert.equal(normalizeDateString('05-Nov-2026'), '2026-11-05');
  assert.equal(normalizeDateString('2026-12'), '2026-12-01');
});

test('computeQuantityFromRevenue generates exact quantity and guards invalid prices', () => {
  assert.equal(computeQuantityFromRevenue(1000, 250), 4);
  assert.equal(computeQuantityFromRevenue(500, 200), 2.5);
  assert.equal(computeQuantityFromRevenue(0, 200), 0);
  assert.equal(computeQuantityFromRevenue(1000, 0), null);
  assert.equal(computeQuantityFromRevenue(1000, -50), null);
  assert.equal(computeQuantityFromRevenue(-100, 50), null);
  assert.equal(computeQuantityFromRevenue(null, 50), null);

  const monthlyCsv = [
    'Month,Product Name,Revenue,Price per Product',
    '2026-12,Artisan Coffee,7000,350',
  ].join('\n');
  const parsed = parseCsvText(monthlyCsv);
  const preview = detectColumnMappings(parsed.headers, parsed.rows);
  const imported = applyColumnMappings(parsed.rows, preview.suggestedMappings, true);
  assert.equal(imported.transactions.length, 1);
  assert.equal(imported.transactions[0].date, '2026-12-01');
  assert.equal(imported.transactions[0].amount, 7000);
  assert.equal(imported.transactions[0].unitPrice, 350);
  assert.equal(imported.transactions[0].quantity, 20);
});

test('Replacing sample data with custom product entries produces exact outputs from user inputs', () => {
  const custom = createEmptyDataset('b-custom', 'Custom Store', 'Retail');
  const q1 = computeQuantityFromRevenue(12000, 300)!;
  const q2 = computeQuantityFromRevenue(3000, 150)!;
  custom.products.push(
    { id: 'p1', businessId: 'b-custom', name: 'Widget A', sellingPrice: 300, purchaseCost: null, stockQty: null, reorderLevel: null, updatedAt: '2026-12-01' },
    { id: 'p2', businessId: 'b-custom', name: 'Widget B', sellingPrice: 150, purchaseCost: null, stockQty: null, reorderLevel: null, updatedAt: '2026-12-01' }
  );
  custom.transactions.push(
    { id: 't1', businessId: 'b-custom', date: '2026-12-01', type: 'sale', category: 'Retail Sale', description: 'Widget A', productId: 'p1', productName: 'Widget A', quantity: q1, unitPrice: 300, amount: 12000, source: 'quick-ledger' },
    { id: 't2', businessId: 'b-custom', date: '2026-12-01', type: 'sale', category: 'Retail Sale', description: 'Widget B', productId: 'p2', productName: 'Widget B', quantity: q2, unitPrice: 150, amount: 3000, source: 'quick-ledger' }
  );

  const snap = buildAnalyticsSnapshot(custom);
  assert.equal(snap.kpis.totalRevenue, 15000);
  assert.equal(snap.products.length, 2);
  assert.equal(snap.products[0].name, 'Widget A');
  assert.equal(snap.products[0].quantitySold, 40);
  assert.equal(snap.products[0].trendRank, 'Very High');
  assert.equal(snap.products[1].name, 'Widget B');
  assert.equal(snap.products[1].quantitySold, 20);
  assert.equal(snap.products[1].trendRank, 'Very Low');

  const growthInsights = snap.insights.filter((i) => i.category === 'growth');
  assert.ok(growthInsights.length >= 3, 'Expected Growth Opportunities to populate from custom product entries');
});
