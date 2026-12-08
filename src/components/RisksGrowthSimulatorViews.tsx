import React, { useMemo, useState } from 'react';
import { AnalyticsSnapshot, BusinessDataset } from '../shared/types';
import { formatCurrency, formatPct, runWhatIfSimulation, SimulationInput } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

export const RiskMonitoringView: React.FC<{
  snapshot: AnalyticsSnapshot;
}> = ({ snapshot }) => {
  const riskInsights = snapshot.insights.filter(
    (i) => i.category === 'risk' || i.category === 'profit_leakage' || i.category === 'cross_module'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Risks to Watch</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sales dips, cost spikes, thin margins, and low-stock warnings.
          </p>
        </div>
        <DataLabel label="Calculated Result" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard title="Overall Risk Level" value={snapshot.healthScore.riskIndicator} tag="Calculated Result" />
        <KpiCard title="Active Alerts" value={String(riskInsights.length)} tag="Calculated Result" />
        <KpiCard title="Data Quality" value={`${snapshot.dataQualityScore}/100`} tag="Calculated Result" />
      </div>

      {riskInsights.length === 0 ? (
        <EmptyStateBlock
          title="No critical risk alerts"
          description="Your current numbers look steady with no sudden cost spikes or stock shortages."
        />
      ) : (
        <div className="space-y-4">
          {riskInsights.map((ins) => (
            <div
              key={ins.key}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ins.title}</h2>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">{ins.priority}</span>
                  <span className="text-slate-500">Score: {ins.priorityScore}/100</span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Why it matters: </span>
                  <span className="text-slate-600 dark:text-slate-400">{ins.evidence}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Impact: </span>
                  <span className="text-slate-600 dark:text-slate-400">{ins.financialImpact}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="font-semibold text-blue-700 dark:text-blue-400">Next step: </span>
                <span>{ins.recommendedAction}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GrowthOpportunitiesView: React.FC<{
  snapshot: AnalyticsSnapshot;
}> = ({ snapshot }) => {
  const growthInsights = snapshot.insights.filter((i) => i.category === 'growth');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Ways to Grow</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Practical ideas based on your products, margins, and customers.
          </p>
        </div>
        <DataLabel label="Estimated Opportunity" />
      </div>

      {growthInsights.length === 0 ? (
        <EmptyStateBlock
          title="No growth ideas yet"
          description="Add customer, product cost, or stock records to uncover bundle and repeat-buyer opportunities."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {growthInsights.map((ins) => (
            <div
              key={ins.key}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{ins.title}</h2>
                <DataLabel label={ins.isHypothesis ? 'Estimated Opportunity' : 'Calculated Result'} />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{ins.evidence}</p>
              <div className="text-xs space-y-1">
                <div>
                  <span className="font-medium">Potential Upside: </span>
                  <span>{ins.estimatedImprovement}</span>
                </div>
                <div>
                  <span className="font-medium">Effort & Timeline: </span>
                  <span>{ins.difficulty} · {ins.timeframe}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-blue-700 dark:text-blue-400 font-medium">
                Next step: {ins.recommendedAction}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const WhatIfSimulatorView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const curr = dataset.business.currency;
  const [input, setInput] = useState<SimulationInput>({
    priceDeltaPct: 0,
    volumeDeltaPct: 0,
    productCostDeltaPct: 0,
    opexDeltaPct: -10,
    marketingDeltaPct: 0,
    conversionDeltaPct: 0,
  });

  const customResult = useMemo(() => runWhatIfSimulation(snapshot, input, 'Interactive Simulation'), [snapshot, input]);
  const conservative = useMemo(
    () =>
      runWhatIfSimulation(
        snapshot,
        { priceDeltaPct: 2, volumeDeltaPct: 3, productCostDeltaPct: 0, opexDeltaPct: -4, marketingDeltaPct: 0, conversionDeltaPct: 1 },
        'Conservative'
      ),
    [snapshot]
  );
  const realistic = useMemo(
    () =>
      runWhatIfSimulation(
        snapshot,
        { priceDeltaPct: 4, volumeDeltaPct: 8, productCostDeltaPct: -2, opexDeltaPct: -8, marketingDeltaPct: 5, conversionDeltaPct: 2 },
        'Realistic'
      ),
    [snapshot]
  );
  const optimistic = useMemo(
    () =>
      runWhatIfSimulation(
        snapshot,
        { priceDeltaPct: 6, volumeDeltaPct: 15, productCostDeltaPct: -5, opexDeltaPct: -12, marketingDeltaPct: 10, conversionDeltaPct: 5 },
        'Optimistic'
      ),
    [snapshot]
  );

  const sliderConfigs: Array<{ key: keyof SimulationInput; label: string; min: number; max: number }> = [
    { key: 'priceDeltaPct', label: 'Selling Price (%)', min: -25, max: 35 },
    { key: 'volumeDeltaPct', label: 'Units Sold (%)', min: -40, max: 60 },
    { key: 'productCostDeltaPct', label: 'Product Cost (%)', min: -30, max: 30 },
    { key: 'opexDeltaPct', label: 'Shop Expenses (%)', min: -35, max: 30 },
    { key: 'marketingDeltaPct', label: 'Marketing Spend (%)', min: -50, max: 80 },
    { key: 'conversionDeltaPct', label: 'Conversion Lift (%)', min: -20, max: 30 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">What-If Simulator</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Slide numbers below to preview how price or cost changes affect profit.
          </p>
        </div>
        <DataLabel label="Hypothetical Simulation" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Simulation Controls</h2>
            <button
              type="button"
              onClick={() =>
                setInput({
                  priceDeltaPct: 0,
                  volumeDeltaPct: 0,
                  productCostDeltaPct: 0,
                  opexDeltaPct: 0,
                  marketingDeltaPct: 0,
                  conversionDeltaPct: 0,
                })
              }
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              Reset to Baseline
            </button>
          </div>

          {sliderConfigs.map((cfg) => (
            <div key={cfg.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={`sim-${cfg.key}`} className="font-medium">
                  {cfg.label}
                </label>
                <span className="font-mono font-semibold tabular-nums">
                  {input[cfg.key] >= 0 ? `+${input[cfg.key]}%` : `${input[cfg.key]}%`}
                </span>
              </div>
              <input
                id={`sim-${cfg.key}`}
                type="range"
                min={cfg.min}
                max={cfg.max}
                step={1}
                value={input[cfg.key]}
                onChange={(e) =>
                  setInput((prev) => ({ ...prev, [cfg.key]: Number(e.target.value) }))
                }
                className="w-full accent-blue-600"
              />
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <KpiCard
              title="Simulated Revenue"
              value={formatCurrency(customResult.projectedRevenue, curr)}
              subtitle={`Actual: ${formatCurrency(snapshot.kpis.totalRevenue, curr)}`}
              tag="Hypothetical Simulation"
            />
            <KpiCard
              title="Simulated Net Profit"
              value={formatCurrency(customResult.projectedNetProfit, curr)}
              delta={{
                text: `${customResult.netProfitDelta >= 0 ? '+' : ''}${formatCurrency(customResult.netProfitDelta, curr)} vs actual`,
                tone: customResult.netProfitDelta >= 0 ? 'positive' : 'negative',
              }}
              subtitle={`Margin: ${formatPct(customResult.projectedNetMarginPct)}`}
              tag="Hypothetical Simulation"
            />
            <KpiCard
              title="Simulated Total Costs"
              value={formatCurrency(customResult.projectedTotalCosts, curr)}
              subtitle={`Potential savings: ${formatCurrency(customResult.potentialSavings, curr)}`}
              tag="Hypothetical Simulation"
            />
            <KpiCard
              title="Simulated Break-Even Revenue"
              value={formatCurrency(customResult.breakEvenRevenue, curr)}
              subtitle="Operating overhead / contribution ratio"
              tag="Hypothetical Simulation"
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Scenario Comparison vs Actual Baseline (Hypothetical)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2 font-medium">Scenario</th>
                    <th className="px-3 py-2 font-medium text-right">Revenue</th>
                    <th className="px-3 py-2 font-medium text-right">Total Costs</th>
                    <th className="px-3 py-2 font-medium text-right">Net Profit</th>
                    <th className="px-3 py-2 font-medium text-right">Net Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">Actual Baseline</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(snapshot.kpis.totalRevenue, curr)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(snapshot.kpis.totalExpenses, curr)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(snapshot.kpis.netProfit, curr)}</td>
                    <td className="px-3 py-2 text-right">{formatPct(snapshot.kpis.netMarginPct)}</td>
                  </tr>
                  {[conservative, realistic, optimistic, customResult].map((sc) => (
                    <tr key={sc.label}>
                      <td className="px-3 py-2 font-sans font-medium">{sc.label}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(sc.projectedRevenue, curr)}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(sc.projectedTotalCosts, curr)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatCurrency(sc.projectedNetProfit, curr)}</td>
                      <td className="px-3 py-2 text-right">{formatPct(sc.projectedNetMarginPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
