import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AnalyticsSnapshot,
  BusinessDataset,
  CurrencyCode,
} from '../shared/types';
import { sanitizeSpreadsheetCell } from '../shared/workspaceService';
import {
  formatCurrency,
  formatPct,
  MonthlyFocusReport,
  QuarterlySummaryReport,
  TimelineReport,
} from '../shared/analyticsEngine';

const cell = sanitizeSpreadsheetCell;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportBusinessExcelReport(
  dataset: BusinessDataset,
  snapshot: AnalyticsSnapshot,
  reportContext?: {
    title: string;
    timeline?: TimelineReport;
    monthly?: MonthlyFocusReport;
    quarterly?: QuarterlySummaryReport;
  }
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PIZPREDICT AI';
  wb.created = new Date();
  const curr: CurrencyCode = dataset.business.currency;

  // Sheet 1: Executive Summary
  const exec = wb.addWorksheet('Executive Summary');
  exec.columns = [
    { header: 'Metric / Dimension', key: 'metric', width: 36 },
    { header: 'Value', key: 'value', width: 28 },
    { header: 'Classification / Note', key: 'note', width: 48 },
  ];
  exec.addRows([
    { metric: 'Business Name', value: cell(dataset.business.name), note: dataset.business.isDemo ? 'Sample Demo Dataset' : 'Actual Business Data' },
    { metric: 'Report Context', value: cell(reportContext?.title || 'Full Workspace Report'), note: `Generated ${new Date().toLocaleString()}` },
    { metric: 'Data Quality Score', value: `${snapshot.dataQualityScore}/100`, note: 'Calculated from completeness, duplicates & formatting' },
    { metric: 'Business Health Score', value: `${snapshot.healthScore.overall}/100`, note: cell(snapshot.healthScore.methodologyNote) },
    { metric: 'Total Revenue', value: formatCurrency(snapshot.kpis.totalRevenue, curr), note: 'Calculated Result (Actual sales sum)' },
    { metric: 'Total Expenses', value: formatCurrency(snapshot.kpis.totalExpenses, curr), note: 'Calculated Result (Actual expense sum)' },
    { metric: 'Gross Profit', value: formatCurrency(snapshot.kpis.grossProfit, curr), note: snapshot.kpis.grossProfit !== null ? 'Revenue - COGS' : 'Insufficient COGS data' },
    { metric: 'Net Profit', value: formatCurrency(snapshot.kpis.netProfit, curr), note: 'Total Revenue - Total Expenses' },
    { metric: 'Net Profit Margin', value: formatPct(snapshot.kpis.netMarginPct), note: '(Net Profit / Revenue) * 100' },
    { metric: 'Expense Ratio', value: formatPct(snapshot.kpis.expenseRatioPct), note: '(Total Expenses / Revenue) * 100' },
    { metric: 'Estimated Net GST Payable', value: formatCurrency(snapshot.gst.netGstPayable, curr), note: `Estimate (${snapshot.gst.registrationStatus})` },
  ]);

  // Sheet 2: Timeline / Monthly Series
  const periodsSheet = wb.addWorksheet('Period Performance');
  periodsSheet.columns = [
    { header: 'Period', key: 'period', width: 18 },
    { header: 'Revenue', key: 'revenue', width: 16 },
    { header: 'Expenses', key: 'expenses', width: 16 },
    { header: 'Net Profit', key: 'profit', width: 16 },
    { header: 'Orders / Sales', key: 'orders', width: 14 },
  ];
  if (reportContext?.timeline) {
    reportContext.timeline.periods.forEach((p) => {
      periodsSheet.addRow({ period: cell(p.label), revenue: p.revenue, expenses: p.expenses, profit: p.profit, orders: p.salesCount });
    });
  } else {
    snapshot.monthlySeries.forEach((m) => {
      periodsSheet.addRow({ period: cell(m.label), revenue: m.revenue, expenses: m.expenses, profit: m.netProfit, orders: m.orderCount });
    });
  }

  // Sheet 3: Products & Inventory
  const prodSheet = wb.addWorksheet('Products & Inventory');
  prodSheet.columns = [
    { header: 'Product Name', key: 'name', width: 34 },
    { header: 'Trend Rank (Revenue)', key: 'trendRank', width: 18 },
    { header: 'Selling Price', key: 'sellingPrice', width: 15 },
    { header: 'Purchase Cost', key: 'purchaseCost', width: 15 },
    { header: 'Units Sold', key: 'quantitySold', width: 12 },
    { header: 'Revenue', key: 'revenue', width: 16 },
    { header: 'Gross Margin %', key: 'grossMargin', width: 15 },
    { header: 'Stock Qty', key: 'stockQty', width: 12 },
    { header: 'Reorder Level', key: 'reorderLevel', width: 14 },
    { header: 'Stock Status', key: 'stockStatus', width: 18 },
  ];
  snapshot.products.forEach((p) => {
    prodSheet.addRow({
      name: cell(p.name),
      trendRank: p.isTied ? `${p.trendRank} (Tied)` : p.trendRank,
      sellingPrice: p.sellingPrice ?? 'N/A',
      purchaseCost: p.purchaseCost ?? 'N/A',
      quantitySold: p.quantitySold,
      revenue: p.revenue,
      grossMargin: p.grossMarginPct !== null ? `${p.grossMarginPct.toFixed(1)}%` : 'N/A',
      stockQty: p.stockQty ?? 'N/A',
      reorderLevel: p.reorderLevel ?? 'N/A',
      stockStatus: p.stockStatus,
    });
  });

  // Sheet 4: Revenue Forecasts
  const fcSheet = wb.addWorksheet('Revenue Forecasts');
  fcSheet.columns = [
    { header: 'Forecast Period', key: 'period', width: 20 },
    { header: 'Lowest Prediction', key: 'low', width: 20 },
    { header: 'Average Prediction', key: 'avg', width: 20 },
    { header: 'Highest Prediction', key: 'high', width: 20 },
    { header: 'Model / Sufficiency', key: 'note', width: 42 },
  ];
  snapshot.forecasts.revenue.horizons.forEach((h) => {
    fcSheet.addRow({
      period: h.periodLabel,
      low: h.lowestPrediction ?? 'Insufficient Data',
      avg: h.averagePrediction ?? 'Insufficient Data',
      high: h.highestPrediction ?? 'Insufficient Data',
      note: `${snapshot.forecasts.revenue.dataSufficiencyStatus} — ${snapshot.forecasts.revenue.modelUsed}`,
    });
  });

  // Sheet 5: Marketing & GST
  const mktSheet = wb.addWorksheet('Marketing & GST');
  mktSheet.columns = [
    { header: 'Campaign / Tax Line', key: 'name', width: 32 },
    { header: 'Channel / Type', key: 'channel', width: 20 },
    { header: 'Spend / Taxable Base', key: 'spend', width: 20 },
    { header: 'Attributed Rev / Est GST', key: 'rev', width: 22 },
    { header: 'ROI / Note', key: 'note', width: 34 },
  ];
  snapshot.marketing.campaigns.forEach((c) => {
    mktSheet.addRow({
      name: cell(c.name),
      channel: cell(c.channel),
      spend: c.expenditure,
      rev: c.attributedRevenue ?? 'Missing Attribution',
      note: c.roiPct !== null ? `${c.roiPct.toFixed(1)}% ROI` : c.attributionStatus,
    });
  });
  mktSheet.addRow({
    name: 'GST Output Estimate',
    channel: snapshot.gst.registrationStatus,
    spend: snapshot.gst.taxableSales,
    rev: snapshot.gst.outputGstEstimate,
    note: `Applied rate ${snapshot.gst.appliedRate}% (Estimate)`,
  });
  mktSheet.addRow({
    name: 'GST Input Credit Estimate',
    channel: snapshot.gst.supplyType,
    spend: snapshot.gst.taxablePurchases,
    rev: snapshot.gst.inputGstEstimate,
    note: `Net Payable Estimate: ${snapshot.gst.netGstPayable}`,
  });

  // Sheet 6: Insights & Actions
  const actSheet = wb.addWorksheet('Insights & Action Plan');
  actSheet.columns = [
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Score', key: 'score', width: 10 },
    { header: 'Issue / Opportunity', key: 'title', width: 36 },
    { header: 'Evidence', key: 'evidence', width: 42 },
    { header: 'Recommended Action', key: 'action', width: 42 },
    { header: 'Estimated Improvement', key: 'est', width: 32 },
  ];
  snapshot.insights.forEach((ins) => {
    actSheet.addRow({
      priority: ins.priority,
      score: ins.priorityScore,
      title: cell(ins.title),
      evidence: cell(ins.evidence),
      action: cell(ins.recommendedAction),
      est: cell(ins.estimatedImprovement),
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const safeName = dataset.business.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${safeName}_pizpredict_report.xlsx`
  );
}

export function exportBusinessPdfReport(
  dataset: BusinessDataset,
  snapshot: AnalyticsSnapshot,
  reportContext?: {
    title: string;
    timeline?: TimelineReport;
    monthly?: MonthlyFocusReport;
    quarterly?: QuarterlySummaryReport;
  }
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const curr: CurrencyCode = dataset.business.currency;

  doc.setFontSize(18);
  doc.text(`PIZPREDICT AI — ${reportContext?.title || 'Executive Business Report'}`, 40, 44);
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(
    `Business: ${dataset.business.name} | Category: ${dataset.business.category} | Generated: ${new Date().toLocaleDateString()}`,
    40,
    62
  );
  doc.text(
    `Data Status: ${dataset.business.isDemo ? 'Built-in Sample Dataset' : 'User Business Dataset'} | Data Quality Score: ${snapshot.dataQualityScore}/100`,
    40,
    76
  );

  doc.setTextColor(20);
  doc.setFontSize(12);
  doc.text('1. Executive Summary & Financial Performance', 40, 104);

  autoTable(doc, {
    startY: 114,
    head: [['Metric', 'Value', 'Methodology / Classification']],
    body: [
      ['Total Revenue', formatCurrency(snapshot.kpis.totalRevenue, curr), 'Calculated Result'],
      ['Total Expenses', formatCurrency(snapshot.kpis.totalExpenses, curr), 'Calculated Result'],
      ['Gross Profit', formatCurrency(snapshot.kpis.grossProfit, curr), snapshot.kpis.grossProfit !== null ? 'Revenue - COGS' : 'Insufficient COGS data'],
      ['Net Profit', formatCurrency(snapshot.kpis.netProfit, curr), 'Total Revenue - Total Expenses'],
      ['Net Profit Margin', formatPct(snapshot.kpis.netMarginPct), '(Net Profit / Revenue) x 100'],
      ['Business Health Score', `${snapshot.healthScore.overall}/100`, `Risk: ${snapshot.healthScore.riskIndicator}`],
      ['Estimated Net GST Payable', formatCurrency(snapshot.gst.netGstPayable, curr), `Estimate (${snapshot.gst.registrationStatus})`],
    ],
    styles: { fontSize: 9 },
  });

  const yAfterExec = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  doc.setFontSize(12);
  doc.text('2. Product Performance & Revenue-Rank Trend', 40, yAfterExec);

  autoTable(doc, {
    startY: yAfterExec + 10,
    head: [['Product', 'Trend Rank', 'Units', 'Revenue', 'Margin %', 'Stock Status']],
    body: snapshot.products.slice(0, 12).map((p) => [
      p.name,
      p.isTied ? `${p.trendRank} (Tied)` : p.trendRank,
      String(p.quantitySold),
      formatCurrency(p.revenue, curr),
      p.grossMarginPct !== null ? `${p.grossMarginPct.toFixed(1)}%` : 'N/A',
      p.stockStatus,
    ]),
    styles: { fontSize: 8 },
  });

  const yAfterProd = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  doc.setFontSize(12);
  doc.text('3. Revenue Forecast & Prediction Intervals (Statistical Estimates)', 40, yAfterProd);

  autoTable(doc, {
    startY: yAfterProd + 10,
    head: [['Horizon', 'Lowest Prediction', 'Average Prediction', 'Highest Prediction']],
    body: snapshot.forecasts.revenue.horizons.map((h) => [
      h.periodLabel,
      formatCurrency(h.lowestPrediction, curr),
      formatCurrency(h.averagePrediction, curr),
      formatCurrency(h.highestPrediction, curr),
    ]),
    styles: { fontSize: 9 },
  });

  const yAfterFc = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  if (yAfterFc < 700) {
    doc.setFontSize(12);
    doc.text('4. Top Priority Insights & Recommended Actions', 40, yAfterFc);
    autoTable(doc, {
      startY: yAfterFc + 10,
      head: [['Priority', 'Issue / Opportunity', 'Recommended Action']],
      body: snapshot.insights.slice(0, 6).map((i) => [
        `${i.priority} (${i.priorityScore})`,
        i.title,
        i.recommendedAction,
      ]),
      styles: { fontSize: 8 },
    });
  }

  const safeName = dataset.business.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`${safeName}_pizpredict_report.pdf`);
}
