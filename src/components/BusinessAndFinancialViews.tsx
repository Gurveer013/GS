import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AnalyticsSnapshot, BusinessDataset, CurrencyCode } from '../shared/types';
import { formatCompactCurrency, formatCurrency, formatPct } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

export const BusinessIntelligenceView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const [tab, setTab] = useState<'health' | 'trust'>('health');
  const curr = dataset.business.currency;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Business Health</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Overall performance score, strengths, and formula checks.
          </p>
        </div>
        <div role="tablist" aria-label="Business Intelligence Views" className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'health'}
            onClick={() => setTab('health')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'health'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Health Score
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trust'}
            onClick={() => setTab('trust')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'trust'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Data Trust & Formulas
          </button>
        </div>
      </div>

      {tab === 'health' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard title="Overall Health Score" value={`${snapshot.healthScore.overall}/100`} tag="Calculated Result" subtitle={`Risk: ${snapshot.healthScore.riskIndicator}`} />
            <KpiCard title="Financial Health" value={`${snapshot.healthScore.financialHealth}/100`} tag="Calculated Result" />
            <KpiCard title="Revenue Performance" value={`${snapshot.healthScore.revenuePerformance}/100`} tag="Calculated Result" />
            <KpiCard title="Profitability Score" value={`${snapshot.healthScore.profitability}/100`} tag="Calculated Result" />
            <KpiCard title="Cost Efficiency" value={`${snapshot.healthScore.costEfficiency}/100`} tag="Calculated Result" />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Executive Assessment</h2>
              <DataLabel label="Calculated Result" />
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300">{snapshot.healthScore.summary}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{snapshot.healthScore.methodologyNote}</p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
              <div>
                <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">Business Strengths</h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {snapshot.healthScore.strengths.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                  {snapshot.healthScore.strengths.length === 0 && <li>Insufficient positive signals yet.</li>}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-2">Identified Weaknesses</h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {snapshot.healthScore.weaknesses.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                  {snapshot.healthScore.weaknesses.length === 0 && <li>No major structural weaknesses flagged.</li>}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-blue-700 dark:text-blue-400 mb-2">Priority Improvement Areas</h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {snapshot.healthScore.priorityAreas.map((p, i) => (
                    <li key={i}>• {p}</li>
                  ))}
                  {snapshot.healthScore.priorityAreas.length === 0 && <li>Maintain current operational cadence.</li>}
                </ul>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Cross-Module Statistical Correlations</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.correlations.map((c, idx) => (
                <div key={idx} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.pair}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">{c.interpretation}</div>
                  </div>
                  <div className="font-mono font-semibold">
                    {c.coefficient !== null ? `r = ${c.coefficient.toFixed(2)}` : 'Insufficient Data'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* DATA INTELLIGENCE & TRUST CENTRE (PART 17) */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Data Quality Score" value={`${snapshot.dataQualityScore}/100`} tag="Calculated Result" />
            <KpiCard title="Total Ledger Records" value={String(dataset.transactions.length)} tag="Actual Data" />
            <KpiCard title="Centralized Products" value={String(dataset.products.length)} tag="Actual Data" />
            <KpiCard title="Last Analysis" value={new Date(snapshot.generatedAt).toLocaleDateString()} subtitle={`Currency: ${curr}`} />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Data Transparency & Classification Guide</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="Actual Data" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">Direct figures entered via Quick Ledger, inventory updates, or uploaded files.</p>
              </div>
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="Calculated Result" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">Deterministic arithmetic outputs verified against Part 8 formulas.</p>
              </div>
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="Prediction" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">Statistical trend forecasts with Lowest/Average/Highest uncertainty intervals.</p>
              </div>
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="AI Interpretation" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">Natural-language synthesis grounded strictly in authorized metrics.</p>
              </div>
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="Estimated Opportunity" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">Potential upside hypotheses requiring execution; never guaranteed savings.</p>
              </div>
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800">
                <DataLabel label="Hypothetical Simulation" />
                <p className="text-slate-600 dark:text-slate-400 mt-1">What-If slider projections under user-chosen assumptions.</p>
              </div>
            </div>
          </div>

          {snapshot.dataAvailability.missingCapabilities.length > 0 && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-semibold">Missing Data & Analytical Limitations</div>
              {snapshot.dataAvailability.missingCapabilities.map((m, i) => (
                <div key={i}>• {m}</div>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Upload History & Original vs Cleaned Records</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Upload history comparing raw and cleaned records</caption>
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2 font-medium">Source File</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium text-right">Raw Rows</th>
                    <th className="px-3 py-2 font-medium text-right">Clean Rows</th>
                    <th className="px-3 py-2 font-medium text-right">Duplicates</th>
                    <th className="px-3 py-2 font-medium text-right">Quality Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                  {dataset.uploadBatches.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2 font-sans font-medium">{b.filename}</td>
                      <td className="px-3 py-2 font-sans">{b.fileType}</td>
                      <td className="px-3 py-2 text-right">{b.rawRowCount}</td>
                      <td className="px-3 py-2 text-right">{b.cleanRowCount}</td>
                      <td className="px-3 py-2 text-right">{b.duplicateCount}</td>
                      <td className="px-3 py-2 text-right">{b.dataQualityScore}/100</td>
                    </tr>
                  ))}
                  {dataset.uploadBatches.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center font-sans text-slate-500">
                        No batch file uploads logged yet (entries created via manual Quick Ledger).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Auditable Formula Calculations</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Auditable financial formula definitions and computed outputs</caption>
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2 font-medium">Metric</th>
                    <th className="px-3 py-2 font-medium">Formula</th>
                    <th className="px-3 py-2 font-medium">Inputs</th>
                    <th className="px-3 py-2 font-medium text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {snapshot.formulas.map((f) => (
                    <tr key={f.metric}>
                      <td className="px-3 py-2 font-medium">{f.metric}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{f.formula}</td>
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{f.inputsUsed}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">{f.valueDisplay}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const SalesIntelligenceView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const curr: CurrencyCode = dataset.business.currency;
  const revForecast = snapshot.forecasts.revenue;

  if (!snapshot.dataAvailability.hasSales) {
    return (
      <EmptyStateBlock
        title="No sales records available"
        description="Upload sales records or log a Quick Business Ledger Entry to inspect revenue trends and statistical predictions."
      />
    );
  }

  const sortedByRev = [...snapshot.monthlySeries].sort((a, b) => b.revenue - a.revenue);
  const highestPeriod = sortedByRev[0];
  const lowestPeriod = sortedByRev[sortedByRev.length - 1];
  const avgMonthlyRev =
    snapshot.monthlySeries.reduce((a, b) => a + b.revenue, 0) / Math.max(1, snapshot.monthlySeries.length);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Sales & Forecast</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Monthly sales performance and next 3-month projections.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Sales Revenue" value={formatCurrency(snapshot.kpis.totalRevenue, curr)} tag="Calculated Result" />
        <KpiCard title="Average Monthly Revenue" value={formatCurrency(avgMonthlyRev, curr)} tag="Calculated Result" />
        <KpiCard title="Peak Period" value={highestPeriod?.label || '—'} subtitle={formatCurrency(highestPeriod?.revenue, curr)} tag="Actual Data" />
        <KpiCard title="Lowest Period" value={lowestPeriod?.label || '—'} subtitle={formatCurrency(lowestPeriod?.revenue, curr)} tag="Actual Data" />
      </div>

      {/* PART 9: REVENUE FORECAST & PREDICTION INTERVALS (LOWEST, AVERAGE, HIGHEST) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Revenue Forecast & Prediction Intervals</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {revForecast.monthsAvailable} months history · Status: {revForecast.dataSufficiencyStatus}
            </p>
          </div>
          <DataLabel label="Prediction" />
        </div>

        {revForecast.limitationReason && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
            {revForecast.limitationReason}
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Three-month revenue forecast with lowest, average, and highest intervals</caption>
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-2.5 font-medium">Forecast Period</th>
                <th className="px-4 py-2.5 font-medium text-right">Lowest Prediction</th>
                <th className="px-4 py-2.5 font-medium text-right">Average Prediction</th>
                <th className="px-4 py-2.5 font-medium text-right">Highest Prediction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {revForecast.horizons.map((h) => (
                <tr key={h.periodLabel}>
                  <td className="px-4 py-2.5 font-sans font-medium">{h.periodLabel}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">
                    {h.lowestPrediction !== null ? formatCurrency(h.lowestPrediction, curr) : 'Insufficient Data'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold text-blue-700 dark:text-blue-400">
                    {h.averagePrediction !== null ? formatCurrency(h.averagePrediction, curr) : 'Insufficient Data'}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">
                    {h.highestPrediction !== null ? formatCurrency(h.highestPrediction, curr) : 'Insufficient Data'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          role="img"
          aria-label="Chart of historical revenue alongside lowest, average, and highest revenue predictions"
          className="h-72 w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={revForecast.chartSeries} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={56} tickFormatter={(v) => formatCompactCurrency(Number(v), curr)} />
              <Tooltip
                formatter={(val: unknown) => formatCurrency(Number(val), curr)}
                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc', fontSize: '12px' }}
              />
              <Area type="monotone" dataKey="highest" name="Highest Prediction" stroke="#93c5fd" fill="#3b82f6" fillOpacity={0.12} strokeDasharray="4 4" isAnimationActive={false} />
              <Area type="monotone" dataKey="lowest" name="Lowest Prediction" stroke="#93c5fd" fill="#ffffff" fillOpacity={0} strokeDasharray="4 4" isAnimationActive={false} />
              <Line type="monotone" dataKey="actual" name="Historical Revenue" stroke="#0f172a" strokeWidth={2.2} dot={{ r: 2.5 }} isAnimationActive={false} />
              <Line type="monotone" dataKey="average" name="Average Prediction" stroke="#2563eb" strokeWidth={2.2} strokeDasharray="5 5" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {revForecast.uncertaintyExplanation}
        </p>
      </section>
    </div>
  );
};

export const FinancialIntelligenceView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const curr = dataset.business.currency;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Financial Health</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Margins, operating costs, and where money leaks.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Gross Profit" value={formatCurrency(snapshot.kpis.grossProfit, curr)} subtitle={`Margin: ${formatPct(snapshot.kpis.grossMarginPct)}`} tag={snapshot.kpis.grossProfit !== null ? 'Calculated Result' : 'Insufficient Data'} />
        <KpiCard title="Net Profit" value={formatCurrency(snapshot.kpis.netProfit, curr)} subtitle={`Margin: ${formatPct(snapshot.kpis.netMarginPct)}`} tag="Calculated Result" />
        <KpiCard title="Operating Expenses" value={formatCurrency(snapshot.kpis.totalExpenses, curr)} subtitle={`Expense Ratio: ${formatPct(snapshot.kpis.expenseRatioPct)}`} tag="Calculated Result" />
        <KpiCard
          title="Next-Month Profit Forecast"
          value={
            snapshot.forecasts.profit.horizons[0].averagePrediction !== null
              ? formatCurrency(snapshot.forecasts.profit.horizons[0].averagePrediction, curr)
              : 'Insufficient History'
          }
          subtitle={
            snapshot.forecasts.profit.horizons[0].lowestPrediction !== null
              ? `Range ${formatCurrency(snapshot.forecasts.profit.horizons[0].lowestPrediction, curr)} – ${formatCurrency(snapshot.forecasts.profit.horizons[0].highestPrediction, curr)}`
              : undefined
          }
          tag="Prediction"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-semibold">Expense Category Breakdown</h2>
          <div
            role="img"
            aria-label="Horizontal bar chart comparing operating expenses by category"
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={snapshot.expenseBreakdown.slice(0, 7)} layout="vertical" margin={{ left: 20, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={(v) => formatCompactCurrency(Number(v), curr)} />
                <YAxis type="category" dataKey="category" width={130} tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), curr)} />
                <Bar dataKey="amount" name="Expense" fill="#d97706" radius={[0, 4, 4, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Cost & Profit Leakage Findings</h2>
          <div className="space-y-3">
            {snapshot.insights
              .filter((i) => i.category === 'profit_leakage' || i.category === 'cross_module')
              .map((ins) => (
                <div key={ins.key} className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{ins.title}</span>
                    <span className="text-[11px] font-mono text-rose-700 dark:text-rose-400">{ins.priority}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{ins.evidence}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{ins.possibleCause}</p>
                  <p className="text-xs font-medium text-blue-700 dark:text-blue-400">Action: {ins.recommendedAction}</p>
                </div>
              ))}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-base font-semibold">Verified Financial Calculation Formulas</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Verified financial calculation formulas and results</caption>
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-3 py-2 font-medium">Metric</th>
                <th className="px-3 py-2 font-medium">Formula</th>
                <th className="px-3 py-2 font-medium">Underlying Values</th>
                <th className="px-3 py-2 font-medium text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {snapshot.formulas.slice(0, 7).map((f) => (
                <tr key={f.metric}>
                  <td className="px-3 py-2 font-medium">{f.metric}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{f.formula}</td>
                  <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{f.inputsUsed}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{f.valueDisplay}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
