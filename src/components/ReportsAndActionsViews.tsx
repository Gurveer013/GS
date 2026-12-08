import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Download } from 'lucide-react';
import { apiRequest } from '../utils/api';
import {
  ActionItem,
  ActionStatus,
  AnalyticsSnapshot,
  BusinessDataset,
} from '../shared/types';
import {
  buildFullTimelineReport,
  buildMonthlyFocusReport,
  buildQuarterlySummaryReport,
  formatCompactCurrency,
  formatCurrency,
  formatPct,
  quarterFromDate,
} from '../shared/analyticsEngine';
import { exportBusinessExcelReport, exportBusinessPdfReport } from '../utils/exportReports';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

export const ReportsView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const curr = dataset.business.currency;
  const [activeTab, setActiveTab] = useState<'timeline' | 'monthly' | 'quarterly'>('timeline');

  // Available months and quarters derived dynamically from actual records
  const availableMonths = useMemo(
    () => Array.from(new Set(dataset.transactions.map((t) => t.date.slice(0, 7)))).sort(),
    [dataset.transactions]
  );
  const availableQuarters = useMemo(
    () => Array.from(new Set(dataset.transactions.map((t) => quarterFromDate(t.date)))).sort(),
    [dataset.transactions]
  );

  // Full Timeline controls
  const [grouping, setGrouping] = useState<'daily' | 'weekly' | 'monthly' | 'quarterly'>('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string | null>(null);

  // Monthly Focus & Quarterly Summary selectors
  const [selectedMonth, setSelectedMonth] = useState(
    availableMonths[availableMonths.length - 1] || ''
  );
  const [selectedQuarter, setSelectedQuarter] = useState(
    availableQuarters[availableQuarters.length - 1] || ''
  );

  const effectiveMonth = availableMonths.includes(selectedMonth)
    ? selectedMonth
    : availableMonths[availableMonths.length - 1] || '';
  const effectiveQuarter = availableQuarters.includes(selectedQuarter)
    ? selectedQuarter
    : availableQuarters[availableQuarters.length - 1] || '';

  const timelineReport = useMemo(
    () => buildFullTimelineReport(dataset, grouping, startDate || null, endDate || null),
    [dataset, grouping, startDate, endDate]
  );
  const monthlyReport = useMemo(
    () => (effectiveMonth ? buildMonthlyFocusReport(dataset, effectiveMonth) : null),
    [dataset, effectiveMonth]
  );
  const quarterlyReport = useMemo(
    () => (effectiveQuarter ? buildQuarterlySummaryReport(dataset, effectiveQuarter) : null),
    [dataset, effectiveQuarter]
  );

  const handleExportPdf = () => {
    exportBusinessPdfReport(dataset, snapshot, {
      title:
        activeTab === 'timeline'
          ? 'Full Timeline Business Report'
          : activeTab === 'monthly'
            ? `Monthly Focus Report (${monthlyReport?.monthLabel || ''})`
            : `Quarterly Summary Report (${quarterlyReport?.quarterKey || ''})`,
      timeline: timelineReport,
      monthly: monthlyReport || undefined,
      quarterly: quarterlyReport || undefined,
    });
  };

  const handleExportExcel = async () => {
    await exportBusinessExcelReport(dataset, snapshot, {
      title:
        activeTab === 'timeline'
          ? 'Full Timeline Business Report'
          : activeTab === 'monthly'
            ? `Monthly Focus Report (${monthlyReport?.monthLabel || ''})`
            : `Quarterly Summary Report (${quarterlyReport?.quarterKey || ''})`,
      timeline: timelineReport,
      monthly: monthlyReport || undefined,
      quarterly: quarterlyReport || undefined,
    });
  };

  if (dataset.transactions.length === 0) {
    return (
      <EmptyStateBlock
        title="No records available to generate reports"
        description="Upload business data or enter transactions in Quick Business Ledger Entry to unlock Full Timeline, Monthly Focus, and Quarterly Summary reports."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Business Reports</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            View timelines, monthly summaries, and export PDF or Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div role="tablist" aria-label="Report Format" className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {(
          [
            ['timeline', 'Full Timeline'],
            ['monthly', 'Monthly Focus'],
            ['quarterly', 'Quarterly Summary'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`px-4 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SECTION 1: FULL TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div>
                <label htmlFor="tl-group" className="mr-2 font-medium">Grouping:</label>
                <select
                  id="tl-group"
                  value={grouping}
                  onChange={(e) => {
                    setGrouping(e.target.value as typeof grouping);
                    setSelectedPeriodKey(null);
                  }}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="tl-start" className="font-medium">From:</label>
                <input
                  id="tl-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono"
                />
                <label htmlFor="tl-end" className="font-medium">To:</label>
                <input
                  id="tl-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono"
                />
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <DataLabel label="Calculated Result" />
          </div>

          {!timelineReport.hasData ? (
            <EmptyStateBlock
              title="No records inside selected timeline filter"
              description="Adjust the start or end date range to inspect available business periods."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard title="Timeline Revenue" value={formatCurrency(timelineReport.summary.totalRevenue, curr)} tag="Calculated Result" />
                <KpiCard title="Timeline Expenses" value={formatCurrency(timelineReport.summary.totalExpenses, curr)} tag="Calculated Result" />
                <KpiCard title="Timeline Net Profit" value={formatCurrency(timelineReport.summary.netProfit, curr)} subtitle={`Margin: ${formatPct(timelineReport.summary.netMarginPct)}`} tag="Calculated Result" />
                <KpiCard title="Periods Covered" value={String(timelineReport.periods.length)} subtitle={`${grouping} grouping`} tag="Actual Data" />
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-base font-semibold">Full Timeline Performance Chart</h2>
                <div
                  role="img"
                  aria-label="Bar chart comparing revenue, expenses, and net profit across the selected timeline"
                  className="h-64 w-full"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timelineReport.periods}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={56} tickFormatter={(v) => formatCompactCurrency(Number(v), curr)} />
                      <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), curr)} />
                      <Bar dataKey="revenue" name="Revenue" fill="#2563eb" isAnimationActive={false} />
                      <Bar dataKey="expenses" name="Expenses" fill="#d97706" isAnimationActive={false} />
                      <Bar dataKey="profit" name="Net Profit" fill="#16a34a" isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Period</th>
                        <th className="px-3 py-2.5 font-medium text-right">Revenue</th>
                        <th className="px-3 py-2.5 font-medium text-right">Expenses</th>
                        <th className="px-3 py-2.5 font-medium text-right">Net Profit</th>
                        <th className="px-3 py-2.5 font-medium text-right">Sales Entries</th>
                        <th className="px-3 py-2.5 font-medium">Top Product</th>
                        <th className="px-3 py-2.5 font-medium text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                      {timelineReport.periods.map((p) => (
                        <tr key={p.key} className={selectedPeriodKey === p.key ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}>
                          <td className="px-3 py-2 font-sans font-medium">{p.label}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(p.revenue, curr)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(p.expenses, curr)}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatCurrency(p.profit, curr)}</td>
                          <td className="px-3 py-2 text-right">{p.salesCount}</td>
                          <td className="px-3 py-2 font-sans">{p.topProduct}</td>
                          <td className="px-3 py-2 text-right font-sans">
                            <button
                              type="button"
                              onClick={() => setSelectedPeriodKey(selectedPeriodKey === p.key ? null : p.key)}
                              className="text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {selectedPeriodKey === p.key ? 'Hide' : 'Details'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedPeriodKey && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs space-y-2">
                  <div className="font-semibold">Period Inspection: {selectedPeriodKey}</div>
                  {(() => {
                    const p = timelineReport.periods.find((x) => x.key === selectedPeriodKey);
                    if (!p) return null;
                    return (
                      <p className="text-slate-600 dark:text-slate-400">
                        Recorded {p.salesCount} sales entries generating {formatCurrency(p.revenue, curr)} against {formatCurrency(p.expenses, curr)} expenses, yielding {formatCurrency(p.profit, curr)} net profit. Top product: {p.topProduct}.
                      </p>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SECTION 2: MONTHLY FOCUS */}
      {activeTab === 'monthly' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs">
              <label htmlFor="mf-month" className="font-medium">Select Month:</label>
              <select
                id="mf-month"
                value={effectiveMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              {monthlyReport?.previousMonthKey && (
                <span className="text-slate-500">Compared against {monthlyReport.previousMonthKey}</span>
              )}
            </div>
            <DataLabel label="Calculated Result" />
          </div>

          {monthlyReport && monthlyReport.hasData ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  title="Monthly Revenue"
                  value={formatCurrency(monthlyReport.snapshot.kpis.totalRevenue, curr)}
                  delta={
                    monthlyReport.comparison.revenueGrowthPct !== null
                      ? {
                          text: `${monthlyReport.comparison.revenueGrowthPct >= 0 ? '+' : ''}${monthlyReport.comparison.revenueGrowthPct.toFixed(1)}% vs prev month`,
                          tone: monthlyReport.comparison.revenueGrowthPct >= 0 ? 'positive' : 'negative',
                        }
                      : undefined
                  }
                  tag="Calculated Result"
                />
                <KpiCard
                  title="Monthly Expenses"
                  value={formatCurrency(monthlyReport.snapshot.kpis.totalExpenses, curr)}
                  delta={
                    monthlyReport.comparison.expenseGrowthPct !== null
                      ? {
                          text: `${monthlyReport.comparison.expenseGrowthPct >= 0 ? '+' : ''}${monthlyReport.comparison.expenseGrowthPct.toFixed(1)}% vs prev month`,
                          tone: monthlyReport.comparison.expenseGrowthPct <= 5 ? 'positive' : 'negative',
                        }
                      : undefined
                  }
                  tag="Calculated Result"
                />
                <KpiCard
                  title="Gross Profit"
                  value={formatCurrency(monthlyReport.snapshot.kpis.grossProfit, curr)}
                  subtitle={`Margin: ${formatPct(monthlyReport.snapshot.kpis.grossMarginPct)}`}
                  tag={monthlyReport.snapshot.kpis.grossProfit !== null ? 'Calculated Result' : 'Insufficient Data'}
                />
                <KpiCard
                  title="Net Profit"
                  value={formatCurrency(monthlyReport.snapshot.kpis.netProfit, curr)}
                  subtitle={`Margin: ${formatPct(monthlyReport.snapshot.kpis.netMarginPct)}`}
                  tag="Calculated Result"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h2 className="text-base font-semibold">Best & Lowest Performing Products ({monthlyReport.monthLabel})</h2>
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">Best Performing</div>
                    {monthlyReport.bestProducts.map((p) => (
                      <div key={p.productId} className="flex justify-between">
                        <span>{p.name} ({p.trendRank})</span>
                        <span className="font-mono font-semibold">{formatCurrency(p.revenue, curr)}</span>
                      </div>
                    ))}
                    <div className="font-semibold text-rose-700 dark:text-rose-400 pt-2">Lowest Performing</div>
                    {monthlyReport.lowestProducts.map((p) => (
                      <div key={p.productId} className="flex justify-between">
                        <span>{p.name} ({p.trendRank})</span>
                        <span className="font-mono font-semibold">{formatCurrency(p.revenue, curr)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h2 className="text-base font-semibold">Monthly Risks, Inventory & Recommended Actions</h2>
                  <div className="space-y-2 text-xs">
                    {monthlyReport.inventoryAlerts.map((a) => (
                      <div key={a.productId} className="text-amber-700 dark:text-amber-400">
                        • Inventory Alert: {a.name} — {a.stockStatus} ({a.stockQty} units)
                      </div>
                    ))}
                    {monthlyReport.snapshot.insights.slice(0, 4).map((ins) => (
                      <div key={ins.key} className="pt-1">
                        <div className="font-semibold">{ins.title}</div>
                        <div className="text-slate-500 dark:text-slate-400">{ins.recommendedAction}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <EmptyStateBlock title="No records for selected month" description="Choose another month with recorded sales or expenses." />
          )}
        </div>
      )}

      {/* SECTION 3: QUARTERLY SUMMARY */}
      {activeTab === 'quarterly' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs">
              <label htmlFor="qs-quarter" className="font-medium">Select Quarter:</label>
              <select
                id="qs-quarter"
                value={effectiveQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono"
              >
                {availableQuarters.map((q) => (
                  <option key={q} value={q}>{q}</option>
                ))}
              </select>
              {quarterlyReport?.previousQuarterKey && (
                <span className="text-slate-500">Compared against {quarterlyReport.previousQuarterKey}</span>
              )}
            </div>
            <DataLabel label="Calculated Result" />
          </div>

          {quarterlyReport && quarterlyReport.hasData ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  title="Quarterly Revenue"
                  value={formatCurrency(quarterlyReport.snapshot.kpis.totalRevenue, curr)}
                  delta={
                    quarterlyReport.comparison.revenueGrowthPct !== null
                      ? {
                          text: `${quarterlyReport.comparison.revenueGrowthPct >= 0 ? '+' : ''}${quarterlyReport.comparison.revenueGrowthPct.toFixed(1)}% QoQ`,
                          tone: quarterlyReport.comparison.revenueGrowthPct >= 0 ? 'positive' : 'negative',
                        }
                      : undefined
                  }
                  tag="Calculated Result"
                />
                <KpiCard
                  title="Quarterly Expenses"
                  value={formatCurrency(quarterlyReport.snapshot.kpis.totalExpenses, curr)}
                  delta={
                    quarterlyReport.comparison.expenseGrowthPct !== null
                      ? {
                          text: `${quarterlyReport.comparison.expenseGrowthPct >= 0 ? '+' : ''}${quarterlyReport.comparison.expenseGrowthPct.toFixed(1)}% QoQ`,
                          tone: quarterlyReport.comparison.expenseGrowthPct <= 5 ? 'positive' : 'negative',
                        }
                      : undefined
                  }
                  tag="Calculated Result"
                />
                <KpiCard title="Quarterly Gross Profit" value={formatCurrency(quarterlyReport.snapshot.kpis.grossProfit, curr)} subtitle={`Margin: ${formatPct(quarterlyReport.snapshot.kpis.grossMarginPct)}`} tag={quarterlyReport.snapshot.kpis.grossProfit !== null ? 'Calculated Result' : 'Insufficient Data'} />
                <KpiCard title="Quarterly Net Profit" value={formatCurrency(quarterlyReport.snapshot.kpis.netProfit, curr)} subtitle={`Margin: ${formatPct(quarterlyReport.snapshot.kpis.netMarginPct)}`} tag="Calculated Result" />
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-base font-semibold">Month-by-Month Breakdown ({quarterlyReport.quarterKey})</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60">
                      <tr>
                        <th className="px-3 py-2 font-medium">Month</th>
                        <th className="px-3 py-2 font-medium text-right">Revenue</th>
                        <th className="px-3 py-2 font-medium text-right">Expenses</th>
                        <th className="px-3 py-2 font-medium text-right">Net Profit</th>
                        <th className="px-3 py-2 font-medium text-right">Net Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                      {quarterlyReport.monthByMonth.map((m) => (
                        <tr key={m.month}>
                          <td className="px-3 py-2 font-sans font-medium">{m.label}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(m.revenue, curr)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(m.expenses, curr)}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatCurrency(m.netProfit, curr)}</td>
                          <td className="px-3 py-2 text-right">{formatPct(m.netMarginPct)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <EmptyStateBlock title="No records for selected quarter" description="Select a quarter with recorded transactions." />
          )}
        </div>
      )}
    </div>
  );
};

export const ActionTrackerView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onDataUpdated: (dataset: BusinessDataset) => void;
}> = ({ dataset, snapshot, onDataUpdated }) => {
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [outcomeDraft, setOutcomeDraft] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Merge persisted action items with live insights so every insight can be tracked immediately
  const combinedItems = useMemo(() => {
    const byKey = new Map<string, ActionItem>();
    for (const act of dataset.actions) {
      byKey.set(act.insightKey, act);
    }
    for (const ins of snapshot.insights) {
      if (!byKey.has(ins.key)) {
        byKey.set(ins.key, {
          id: '',
          businessId: dataset.business.id,
          insightKey: ins.key,
          title: ins.title,
          problem: ins.problem,
          evidence: ins.evidence,
          possibleCause: ins.possibleCause,
          financialImpact: ins.financialImpact,
          solution: ins.recommendedAction,
          priorityScore: ins.priorityScore,
          priority: ins.priority,
          difficulty: ins.difficulty,
          estimatedImprovement: ins.estimatedImprovement,
          timeframe: ins.timeframe,
          successMeasurement: ins.successMeasurement,
          status: 'pending',
          notes: '',
          actualOutcome: '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return Array.from(byKey.values()).sort((a, b) => b.priorityScore - a.priorityScore);
  }, [dataset.actions, dataset.business.id, snapshot.insights]);

  const handleSaveAction = async (item: ActionItem, nextStatus: ActionStatus) => {
    setBusyKey(item.insightKey);
    setActionError(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset }>('/api/actions', {
        method: 'POST',
        body: JSON.stringify({
          ...item,
          status: nextStatus,
          notes: notesDraft[item.insightKey] ?? item.notes,
          actualOutcome: outcomeDraft[item.insightKey] ?? item.actualOutcome,
        }),
      });
      onDataUpdated(res.dataset);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save action update.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Action Tracker</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Track key fixes, assign status, and record outcomes.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200"
        >
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard title="Pending Actions" value={String(combinedItems.filter((a) => a.status === 'pending').length)} tag="Actual Data" />
        <KpiCard title="In Progress" value={String(combinedItems.filter((a) => a.status === 'in_progress').length)} tag="Actual Data" />
        <KpiCard title="Completed" value={String(combinedItems.filter((a) => a.status === 'completed').length)} tag="Actual Data" />
      </div>

      <div className="space-y-4">
        {combinedItems.map((item) => (
          <div key={item.insightKey} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {item.priority} · {item.difficulty} · {item.timeframe}
                </div>
                <h2 className="text-base font-semibold mt-0.5">{item.title}</h2>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg" role="group" aria-label={`Status for ${item.title}`}>
                {(['pending', 'in_progress', 'completed'] as ActionStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={item.status === st}
                    disabled={busyKey === item.insightKey}
                    onClick={() => handleSaveAction(item, st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      item.status === st
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900'
                    }`}
                  >
                    {st === 'pending' ? 'Pending' : st === 'in_progress' ? 'In Progress' : 'Completed'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400">
              <div><strong className="text-slate-800 dark:text-slate-200">Action:</strong> {item.solution}</div>
              <div><strong className="text-slate-800 dark:text-slate-200">Expected Result:</strong> {item.estimatedImprovement}</div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <input
                type="text"
                aria-label={`Notes for ${item.title}`}
                value={notesDraft[item.insightKey] ?? item.notes}
                onChange={(e) => setNotesDraft((prev) => ({ ...prev, [item.insightKey]: e.target.value }))}
                placeholder="Add implementation notes..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label={`Actual outcome for ${item.title}`}
                  value={outcomeDraft[item.insightKey] ?? (item.actualOutcome || '')}
                  onChange={(e) => setOutcomeDraft((prev) => ({ ...prev, [item.insightKey]: e.target.value }))}
                  placeholder="Record actual measured outcome..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busyKey === item.insightKey}
                  onClick={() => handleSaveAction(item, item.status)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
