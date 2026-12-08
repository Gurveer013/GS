import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import { AnalyticsSnapshot, BusinessDataset, NavSectionId, Role } from '../shared/types';
import { formatCompactCurrency, formatCurrency, formatPct } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

interface OverviewViewProps {
  role: Role;
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onNavigate: (id: NavSectionId) => void;
  onLoadSample?: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  role,
  dataset,
  snapshot,
  onNavigate,
  onLoadSample,
}) => {
  const curr = dataset.business.currency;
  const isOwner = role === 'owner';

  if (!snapshot.dataAvailability.hasSales && !snapshot.dataAvailability.hasExpenses) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">Business Overview</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {dataset.business.name} · Minimum Data Input → Maximum Business Intelligence
            </p>
          </div>
        </div>
        <EmptyStateBlock
          title="No business records loaded yet"
          description="Enter your monthly sales or upload a CSV, Excel, or PDF report to view live insights across all modules."
          actionLabel={isOwner ? 'Add Monthly Sales or Upload File' : undefined}
          onAction={isOwner ? () => onNavigate('upload') : undefined}
        />
        {isOwner && onLoadSample && (
          <div className="text-center">
            <button
              type="button"
              onClick={onLoadSample}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Or load the Sample Retail Dataset
            </button>
          </div>
        )}
      </div>
    );
  }

  const nextMonthForecast = snapshot.forecasts.revenue.horizons[0];
  const leakageAlerts = snapshot.insights.filter(
    (i) => i.category === 'profit_leakage' || i.category === 'cross_module'
  );
  const riskAlerts = snapshot.insights.filter((i) => i.category === 'risk');
  const growthOpps = snapshot.insights.filter((i) => i.category === 'growth');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{dataset.business.category}</span>
            <span aria-hidden="true">·</span>
            <span>{snapshot.dataAvailability.monthsCount} months</span>
            {dataset.business.isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <DataLabel label="Sample Dataset" />
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-0.5">
            Business Overview
          </h1>
        </div>

        {isOwner && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Add Data
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap"
            >
              View Reports
            </button>
          </div>
        )}
      </div>

      {/* Division 1: Key Numbers */}
      <section aria-labelledby="division-key-numbers" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="division-key-numbers"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Key Numbers
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard
          title="Total Sales"
          value={formatCurrency(snapshot.kpis.totalRevenue, curr)}
          tag="Calculated Result"
          delta={
            snapshot.kpis.revenueGrowthPct !== null
              ? {
                  text: `${snapshot.kpis.revenueGrowthPct >= 0 ? '+' : ''}${snapshot.kpis.revenueGrowthPct.toFixed(1)}% MoM`,
                  tone: snapshot.kpis.revenueGrowthPct >= 0 ? 'positive' : 'negative',
                }
              : undefined
          }
          subtitle={`${snapshot.kpis.orderCount} orders`}
        />

        {isOwner && (
          <>
            <KpiCard
              title="Total Expenses"
              value={formatCurrency(snapshot.kpis.totalExpenses, curr)}
              tag="Calculated Result"
              delta={
                snapshot.kpis.expenseGrowthPct !== null
                  ? {
                      text: `${snapshot.kpis.expenseGrowthPct >= 0 ? '+' : ''}${snapshot.kpis.expenseGrowthPct.toFixed(1)}% MoM`,
                      tone: snapshot.kpis.expenseGrowthPct <= 5 ? 'positive' : 'negative',
                    }
                  : undefined
              }
              subtitle={`Ratio: ${formatPct(snapshot.kpis.expenseRatioPct)}`}
            />
            <KpiCard
              title="Net Profit"
              value={formatCurrency(snapshot.kpis.netProfit, curr)}
              tag="Calculated Result"
              delta={{
                text: `Margin ${formatPct(snapshot.kpis.netMarginPct)}`,
                tone: snapshot.kpis.netProfit >= 0 ? 'positive' : 'negative',
              }}
              subtitle="Sales − Costs"
            />
            <KpiCard
              title="Health Score"
              value={`${snapshot.healthScore.overall}/100`}
              tag="Calculated Result"
              delta={{
                text: `Risk: ${snapshot.healthScore.riskIndicator}`,
                tone:
                  snapshot.healthScore.riskIndicator === 'Low'
                    ? 'positive'
                    : snapshot.healthScore.riskIndicator === 'Moderate'
                      ? 'neutral'
                      : 'negative',
              }}
              subtitle={`Growth: ${snapshot.healthScore.growthIndicator}`}
            />
          </>
        )}

        <KpiCard
          title="Next Month Forecast"
          value={
            nextMonthForecast.averagePrediction !== null
              ? formatCurrency(nextMonthForecast.averagePrediction, curr)
              : 'Needs More Data'
          }
          tag="Prediction"
          subtitle={
            nextMonthForecast.lowestPrediction !== null
              ? `${formatCurrency(nextMonthForecast.lowestPrediction, curr)} – ${formatCurrency(nextMonthForecast.highestPrediction, curr)}`
              : 'Needs >= 3 months'
          }
        />
        </div>
      </section>

      {/* Division 2: Sales & Top Products */}
      <section aria-labelledby="division-sales-products" className="space-y-3">
        <h2
          id="division-sales-products"
          className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Sales & Top Products
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isOwner ? 'Sales, Expenses & Profit' : 'Monthly Sales Trend'}
            </h3>
            <DataLabel label="Calculated Result" />
          </div>

          <div
            role="img"
            aria-label={
              isOwner
                ? 'Area chart showing monthly revenue, expenses, and net profit trends'
                : 'Area chart showing monthly sales revenue trend'
            }
            className="h-72 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={snapshot.monthlySeries} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                  width={56}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), curr)}
                />
                <Tooltip
                  formatter={(value: unknown) => formatCurrency(Number(value), curr)}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.14}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                {isOwner && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      name="Expenses"
                      stroke="#d97706"
                      fill="#d97706"
                      fillOpacity={0.08}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="netProfit"
                      name="Net Profit"
                      stroke="#16a34a"
                      fill="#16a34a"
                      fillOpacity={0.1}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Product Performance Snapshot */}
        <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Top Products by Revenue</h3>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>View all</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.products.slice(0, 5).map((p) => (
                <div key={p.productId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Rank: {p.trendRank} ·{' '}
                      {Number.isInteger(p.quantitySold)
                        ? p.quantitySold
                        : Number(p.quantitySold.toFixed(2))}{' '}
                      units sold
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-semibold tabular-nums">
                      {formatCurrency(p.revenue, curr)}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {p.revenueSharePct.toFixed(1)}% share
                    </div>
                  </div>
                </div>
              ))}
              {snapshot.products.length === 0 && (
                <p className="text-xs text-slate-500 py-4">No product-level records entered yet.</p>
              )}
            </div>
          </div>

          {isOwner && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Data Quality</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">{snapshot.dataQualityScore}/100</span>
            </div>
          )}
        </div>
      </div>
      </section>

      {/* Division 3: Insights & Next Steps */}
      {isOwner && (
        <section aria-labelledby="division-insights-steps" className="space-y-3">
          <h2
            id="division-insights-steps"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Insights & Next Steps
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Where Money Leaks</h3>
              <button
                type="button"
                onClick={() => onNavigate('financial')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                See details
              </button>
            </div>
            <div className="space-y-3">
              {leakageAlerts.slice(0, 2).map((ins) => (
                <div key={ins.key} className="pt-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0 first:pt-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{ins.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{ins.recommendedAction}</p>
                </div>
              ))}
              {leakageAlerts.length === 0 && (
                <p className="text-xs text-slate-500">No profit leakage alerts right now.</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Risks to Watch</h3>
              <button
                type="button"
                onClick={() => onNavigate('risks')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                View all
              </button>
            </div>
            <div className="space-y-3">
              {riskAlerts.slice(0, 2).map((ins) => (
                <div key={ins.key} className="pt-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{ins.title}</span>
                    <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400 shrink-0">{ins.priority}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{ins.recommendedAction}</p>
                </div>
              ))}
              {riskAlerts.length === 0 && (
                <p className="text-xs text-slate-500">No high-priority risks right now.</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Ways to Grow</h3>
              <button
                type="button"
                onClick={() => onNavigate('growth')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                See ideas
              </button>
            </div>
            <div className="space-y-3">
              {growthOpps.slice(0, 2).map((ins) => (
                <div key={ins.key} className="pt-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0 first:pt-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{ins.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{ins.estimatedImprovement}</p>
                </div>
              ))}
              {growthOpps.length === 0 && (
                <p className="text-xs text-slate-500">Add monthly sales data to unlock growth ideas.</p>
              )}
            </div>
          </div>
        </div>
        </section>
      )}
    </div>
  );
};
