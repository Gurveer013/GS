import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { AnalyticsSnapshot, BusinessDataset, Role } from '../shared/types';
import { formatCurrency, formatPct } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

export const CustomerIntelligenceView: React.FC<{
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ dataset, snapshot }) => {
  const curr = dataset.business.currency;
  const cust = snapshot.customers;

  if (!cust.hasData) {
    return (
      <EmptyStateBlock
        title="No customer-level records found"
        description="Include customer names or IDs in uploaded sales data or Quick Business Ledger entries to analyze repeat buyers, retention rate, and estimated CLV."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Customer Intelligence</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Repeat buyers, retention, and top customer spend.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Identified Customers" value={String(cust.totalCustomers)} subtitle={`${cust.repeatCustomers} repeat buyers`} tag="Actual Data" />
        <KpiCard title="Repeat Buyer Rate" value={formatPct(cust.repeatRatePct)} subtitle={`Avg freq: ${cust.averagePurchaseFrequency?.toFixed(1) ?? '—'} orders`} tag="Calculated Result" />
        <KpiCard title="Period Retention Rate" value={formatPct(cust.retentionRatePct)} subtitle="Half-over-half cohort" tag="Calculated Result" />
        <KpiCard title="Estimated Customer CLV" value={formatCurrency(cust.estimatedClv, curr)} subtitle="18-month lifespan assumption" tag="Estimated Opportunity" />
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">{cust.clvAssumptions}</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Customer Segmentation</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Customer segments ordered by revenue share</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Segment</th>
                  <th className="px-3 py-2 font-medium text-right">Customers</th>
                  <th className="px-3 py-2 font-medium text-right">Revenue</th>
                  <th className="px-3 py-2 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {cust.segments.map((s) => (
                  <tr key={s.segment}>
                    <td className="px-3 py-2 font-sans font-medium">{s.segment}</td>
                    <td className="px-3 py-2 text-right">{s.count}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(s.revenue, curr)}</td>
                    <td className="px-3 py-2 text-right">{s.sharePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Top Recorded Buyers</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Top recorded buyers and order totals</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium text-right">Orders</th>
                  <th className="px-3 py-2 font-medium text-right">Total Spent</th>
                  <th className="px-3 py-2 font-medium text-right">Last Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {cust.topCustomers.map((c) => (
                  <tr key={c.customerId}>
                    <td className="px-3 py-2 font-sans font-medium">{c.name}</td>
                    <td className="px-3 py-2 text-right">{c.orders}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatCurrency(c.totalSpent, curr)}</td>
                    <td className="px-3 py-2 text-right">{c.lastDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export const MarketingIntelligenceView: React.FC<{
  role: Role;
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onDataUpdated: (dataset: BusinessDataset, snapshot: AnalyticsSnapshot) => void;
}> = ({ role, dataset, snapshot, onDataUpdated }) => {
  const curr = dataset.business.currency;
  const canEdit = role === 'owner';
  const mkt = snapshot.marketing;

  const [name, setName] = useState('');
  const [channel, setChannel] = useState('Instagram Ads');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [budget, setBudget] = useState('');
  const [expenditure, setExpenditure] = useState('');
  const [leadsGenerated, setLeadsGenerated] = useState('');
  const [newCustomers, setNewCustomers] = useState('');
  const [ordersGenerated, setOrdersGenerated] = useState('');
  const [attributedRevenue, setAttributedRevenue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleAddCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/marketing/campaigns',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            channel,
            startDate,
            endDate,
            budget,
            expenditure,
            leadsGenerated,
            newCustomers,
            ordersGenerated,
            attributedRevenue,
          }),
        }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setMsg({ type: 'ok', text: `Added campaign "${name}" and updated marketing ROI analytics.` });
      setName('');
      setBudget('');
      setExpenditure('');
      setLeadsGenerated('');
      setNewCustomers('');
      setOrdersGenerated('');
      setAttributedRevenue('');
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save campaign.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Marketing Intelligence</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ad spend, tracked sales return, and acquisition cost.
          </p>
        </div>
        <DataLabel label="Calculated Result" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Marketing Spend" value={formatCurrency(mkt.totalSpend, curr)} subtitle={`Utilization: ${formatPct(mkt.budgetUtilizationPct)}`} tag="Actual Data" />
        <KpiCard title="Attributed Revenue" value={formatCurrency(mkt.totalAttributedRevenue, curr)} subtitle={`${mkt.attributedCampaignCount} attributed campaigns`} tag="Actual Data" />
        <KpiCard title="Verified Campaign ROI" value={formatPct(mkt.verifiedRoiPct)} subtitle="From tracked campaigns" tag="Calculated Result" />
        <KpiCard title="Customer Acquisition Cost" value={formatCurrency(mkt.cac, curr)} subtitle={`${mkt.totalNewCustomers} new customers`} tag="Calculated Result" />
      </div>

      {mkt.unattributedCampaignCount > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
          {mkt.unattributedCampaignCount} campaign(s) do not track sales revenue yet and are excluded from ROI.
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={handleAddCampaign}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h2 className="text-base font-semibold">Add Campaign</h2>
          {msg && (
            <div
              role={msg.type === 'err' ? 'alert' : 'status'}
              aria-live="polite"
              className={`rounded-lg border p-3 text-xs ${
                msg.type === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {msg.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="mkt-name" className="block text-xs font-medium mb-1">Campaign Name</label>
              <input id="mkt-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer Loyalty Drive" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="mkt-channel" className="block text-xs font-medium mb-1">Marketing Channel</label>
              <select id="mkt-channel" value={channel} onChange={(e) => setChannel(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="Instagram Ads">Instagram Ads</option>
                <option value="Google Search">Google Search</option>
                <option value="WhatsApp & Email">WhatsApp & Email</option>
                <option value="Local Print">Local Print</option>
                <option value="In-Store Promotion">In-Store Promotion</option>
              </select>
            </div>
            <div>
              <label htmlFor="mkt-start" className="block text-xs font-medium mb-1">Start Date</label>
              <input id="mkt-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-end" className="block text-xs font-medium mb-1">End Date</label>
              <input id="mkt-end" type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-budget" className="block text-xs font-medium mb-1">Campaign Budget</label>
              <input id="mkt-budget" type="number" min="0" required value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="20000" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-spend" className="block text-xs font-medium mb-1">Marketing Expenditure</label>
              <input id="mkt-spend" type="number" min="0" required value={expenditure} onChange={(e) => setExpenditure(e.target.value)} placeholder="18500" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-rev" className="block text-xs font-medium mb-1">Attributed Revenue (Opt.)</label>
              <input id="mkt-rev" type="number" min="0" value={attributedRevenue} onChange={(e) => setAttributedRevenue(e.target.value)} placeholder="Leave blank if untracked" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-cust" className="block text-xs font-medium mb-1">New Customers (Opt.)</label>
              <input id="mkt-cust" type="number" min="0" value={newCustomers} onChange={(e) => setNewCustomers(e.target.value)} placeholder="e.g. 40" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-leads" className="block text-xs font-medium mb-1">Leads Generated (Opt.)</label>
              <input id="mkt-leads" type="number" min="0" value={leadsGenerated} onChange={(e) => setLeadsGenerated(e.target.value)} placeholder="Optional" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label htmlFor="mkt-orders" className="block text-xs font-medium mb-1">Orders Generated (Opt.)</label>
              <input id="mkt-orders" type="number" min="0" value={ordersGenerated} onChange={(e) => setOrdersGenerated(e.target.value)} placeholder="Optional" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{busy ? 'Saving Campaign...' : 'Add Marketing Campaign'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Marketing campaigns with spend, attributed revenue, ROI, and CAC</caption>
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-3 py-2.5 font-medium">Campaign</th>
                <th className="px-3 py-2.5 font-medium">Channel</th>
                <th className="px-3 py-2.5 font-medium text-right">Budget</th>
                <th className="px-3 py-2.5 font-medium text-right">Spend</th>
                <th className="px-3 py-2.5 font-medium text-right">Attributed Rev</th>
                <th className="px-3 py-2.5 font-medium text-right">Verified ROI</th>
                <th className="px-3 py-2.5 font-medium text-right">CAC</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {mkt.campaigns.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2.5 font-medium">
                    <div>{c.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{c.startDate} → {c.endDate}</div>
                  </td>
                  <td className="px-3 py-2.5">{c.channel}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatCurrency(c.budget, curr)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatCurrency(c.expenditure, curr)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {c.attributedRevenue !== null ? formatCurrency(c.attributedRevenue, curr) : 'Not Tracked'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                    {c.roiPct !== null ? `${c.roiPct.toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatCurrency(c.cac, curr)}</td>
                  <td className="px-3 py-2.5">
                    <div className={`font-medium ${c.attributionStatus === 'Verified Attribution' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {c.attributionStatus}
                    </div>
                    <div className="text-[11px] text-slate-500">{c.efficiencyNote}</div>
                  </td>
                </tr>
              ))}
              {mkt.campaigns.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                    No marketing campaigns logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
