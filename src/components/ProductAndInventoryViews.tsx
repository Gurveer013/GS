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
import { Trash2, Edit3, Plus } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { AnalyticsSnapshot, BusinessDataset, ProductAnalytics, Role } from '../shared/types';
import { buildAnalyticsSnapshot, formatCurrency, formatPct } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel, EmptyStateBlock } from './DataLabel';

export const ProductIntelligenceView: React.FC<{
  role: Role;
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
}> = ({ role, dataset, snapshot }) => {
  const curr = dataset.business.currency;
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Recalculate product ranking dynamically whenever date range changes (Module 5 requirement)
  const periodSnapshot = useMemo(() => {
    if (!startDate && !endDate) return snapshot;
    return buildAnalyticsSnapshot(dataset, { start: startDate || null, end: endDate || null });
  }, [dataset, snapshot, startDate, endDate]);

  const activeProducts = periodSnapshot.products;

  if (activeProducts.length === 0) {
    return (
      <EmptyStateBlock
        title="No product records available"
        description="Add products via Quick Business Ledger Entry, Upload Data, or Inventory Intelligence to generate product-level revenue ranking and profitability insights."
      />
    );
  }

  const trendBadgeColor = (rank: ProductAnalytics['trendRank']) => {
    switch (rank) {
      case 'Very High':
        return 'text-emerald-700 dark:text-emerald-400 font-semibold';
      case 'High':
        return 'text-blue-700 dark:text-blue-400 font-semibold';
      case 'Moderate':
        return 'text-slate-700 dark:text-slate-300 font-medium';
      case 'Low':
        return 'text-amber-700 dark:text-amber-400 font-medium';
      case 'Very Low':
        return 'text-rose-700 dark:text-rose-400 font-semibold';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Product Intelligence</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Top sellers, unit volume, and profit per item.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="sr-only" htmlFor="prod-start">From Date</label>
          <input
            id="prod-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
          <span className="text-slate-400">to</span>
          <label className="sr-only" htmlFor="prod-end">To Date</label>
          <input
            id="prod-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Distinct Products" value={String(activeProducts.length)} tag="Actual Data" />
        <KpiCard
          title="Highest-Revenue Product"
          value={activeProducts[0]?.name || '—'}
          subtitle={formatCurrency(activeProducts[0]?.revenue, curr)}
          tag="Calculated Result"
        />
        <KpiCard
          title="Lowest-Revenue Product"
          value={activeProducts[activeProducts.length - 1]?.name || '—'}
          subtitle={formatCurrency(activeProducts[activeProducts.length - 1]?.revenue, curr)}
          tag="Calculated Result"
        />
        <KpiCard
          title="Top Product Share"
          value={formatPct(activeProducts[0]?.revenueSharePct)}
          subtitle="of selected period revenue"
          tag="Calculated Result"
        />
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Product Sales Ranking</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Trend ranks products from highest to lowest sales inside the selected dates.
            </p>
          </div>
          <DataLabel label="Calculated Result" />
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Product sales ranking and margin metrics</caption>
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-3 py-2.5 font-medium">Product Name</th>
                <th className="px-3 py-2.5 font-medium">Trend Rank</th>
                <th className="px-3 py-2.5 font-medium text-right">Selling Price</th>
                <th className="px-3 py-2.5 font-medium text-right">Units Sold</th>
                <th className="px-3 py-2.5 font-medium text-right">Revenue</th>
                <th className="px-3 py-2.5 font-medium text-right">Share</th>
                {role === 'owner' && <th className="px-3 py-2.5 font-medium text-right">Gross Profit</th>}
                {role === 'owner' && <th className="px-3 py-2.5 font-medium text-right">Gross Margin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeProducts.map((p) => (
                <tr key={p.productId}>
                  <td className="px-3 py-2.5 font-medium">
                    <div>{p.name}</div>
                    {p.isTied && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                        Tied revenue with: {p.tiedWith.join(', ')}
                      </div>
                    )}
                  </td>
                  <td className={`px-3 py-2.5 whitespace-nowrap ${trendBadgeColor(p.trendRank)}`}>
                    {p.trendRank}{p.isTied ? ' (Tied)' : ''}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatCurrency(p.sellingPrice, curr)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.quantitySold}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                    {formatCurrency(p.revenue, curr)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {p.revenueSharePct.toFixed(1)}%
                  </td>
                  {role === 'owner' && (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {p.grossProfit !== null ? formatCurrency(p.grossProfit, curr) : 'No COGS'}
                    </td>
                  )}
                  {role === 'owner' && (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {p.grossMarginPct !== null ? `${p.grossMarginPct.toFixed(1)}%` : '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          role="img"
          aria-label="Bar chart comparing revenue across top products"
          className="h-64 w-full pt-2"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activeProducts.slice(0, 10)} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={50} stroke="#64748b" />
              <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={64} />
              <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), curr)} />
              <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export const InventoryIntelligenceView: React.FC<{
  role: Role;
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onDataUpdated: (dataset: BusinessDataset, snapshot: AnalyticsSnapshot) => void;
}> = ({ role, dataset, snapshot, onDataUpdated }) => {
  const curr = dataset.business.currency;
  const canEdit = role === 'owner' || role === 'manager';
  const canDelete = role === 'owner';

  const [editingId, setEditingId] = useState<string>('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Retail');
  const [stockQty, setStockQty] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectForEdit = (p: ProductAnalytics) => {
    setEditingId(p.productId);
    setName(p.name);
    setCategory(p.category || 'Retail');
    setStockQty(p.stockQty !== null ? String(p.stockQty) : '');
    setSellingPrice(p.sellingPrice !== null ? String(p.sellingPrice) : '');
    setPurchaseCost(p.purchaseCost !== null ? String(p.purchaseCost) : '');
    setReorderLevel(p.reorderLevel !== null ? String(p.reorderLevel) : '');
    setMsg(null);
  };

  const resetForm = () => {
    setEditingId('');
    setName('');
    setCategory('Retail');
    setStockQty('');
    setSellingPrice('');
    setPurchaseCost('');
    setReorderLevel('');
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/inventory',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: editingId || undefined,
            name,
            category,
            stockQty,
            sellingPrice,
            purchaseCost: role === 'owner' || role === 'manager' ? purchaseCost : undefined,
            reorderLevel,
          }),
        }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setMsg({
        type: 'ok',
        text: `Saved inventory for "${name}" and synchronized Price per Product across modules.`,
      });
      resetForm();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save inventory item.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (productId: string, productName: string) => {
    if (!canDelete) return;
    setMsg(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        `/api/inventory/${productId}`,
        { method: 'DELETE' }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setMsg({ type: 'ok', text: `Deleted "${productName}" from inventory.` });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete product.' });
    }
  };

  const lowStockCount = snapshot.products.filter(
    (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
  ).length;
  const overstockCount = snapshot.products.filter((p) => p.stockStatus === 'Overstock').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Inventory Intelligence</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {snapshot.products.length} products tracked · {role === 'employee' ? 'Read-only view.' : 'Synced with Daily Entry.'}
          </p>
        </div>
        <DataLabel label={role === 'employee' ? 'Actual Data' : 'Calculated Result'} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Active Inventory SKUs" value={String(snapshot.products.length)} subtitle="Matches distinct products" tag="Actual Data" />
        <KpiCard title="Low / Out of Stock Alerts" value={String(lowStockCount)} subtitle="At or below reorder level" tag="Calculated Result" />
        <KpiCard title="Overstock / Slow Items" value={String(overstockCount)} subtitle="Capital tie-up risk" tag="Calculated Result" />
        {role !== 'employee' && (
          <KpiCard
            title="Estimated Stock Value"
            value={formatCurrency(snapshot.kpis.totalInventoryValue, curr)}
            subtitle={
              snapshot.kpis.inventoryTurnover !== null
                ? `Turnover: ${snapshot.kpis.inventoryTurnover.toFixed(2)}x`
                : 'Add COGS & stock qty'
            }
            tag="Calculated Result"
          />
        )}
      </div>

      {canEdit && (
        <form
          onSubmit={handleSaveInventory}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              {editingId ? `Update Inventory: ${name}` : 'Add or Update Inventory Product'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                Switch to Add New Product
              </button>
            )}
          </div>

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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2">
              <label htmlFor="inv-name" className="block text-xs font-medium mb-1">
                Product Name
              </label>
              <input
                id="inv-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Product name"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-stock" className="block text-xs font-medium mb-1">
                Available Stock Qty
              </label>
              <input
                id="inv-stock"
                type="number"
                min="0"
                step="1"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="e.g. 50"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="inv-price" className="block text-xs font-medium mb-1">
                Price per Product
              </label>
              <input
                id="inv-price"
                type="number"
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="Selling price"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="inv-cost" className="block text-xs font-medium mb-1">
                Purchase Cost
              </label>
              <input
                id="inv-cost"
                type="number"
                min="0"
                step="0.01"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(e.target.value)}
                placeholder="Unit cost"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="inv-reorder" className="block text-xs font-medium mb-1">
                Reorder Level
              </label>
              <input
                id="inv-reorder"
                type="number"
                min="0"
                step="1"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                placeholder="Min threshold"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{busy ? 'Saving...' : editingId ? 'Save Inventory Update' : 'Add Product to Inventory'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Inventory stock quantities, pricing, reorder levels, and status</caption>
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-3 py-2.5 font-medium">Product Name</th>
                <th className="px-3 py-2.5 font-medium text-right">Stock Qty</th>
                <th className="px-3 py-2.5 font-medium text-right">Price per Product</th>
                {role !== 'employee' && <th className="px-3 py-2.5 font-medium text-right">Purchase Cost</th>}
                {role !== 'employee' && <th className="px-3 py-2.5 font-medium text-right">Qty Sold</th>}
                <th className="px-3 py-2.5 font-medium text-right">Reorder Level</th>
                <th className="px-3 py-2.5 font-medium">Stock Status</th>
                {role !== 'employee' && <th className="px-3 py-2.5 font-medium text-right">Est. Stock Value</th>}
                {canEdit && <th className="px-3 py-2.5 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {snapshot.products.map((p) => (
                <tr key={p.productId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                  <td className="px-3 py-2.5 font-medium">
                    <div>{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.category}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {p.stockQty !== null ? p.stockQty : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatCurrency(p.sellingPrice, curr)}
                  </td>
                  {role !== 'employee' && (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(p.purchaseCost, curr)}
                    </td>
                  )}
                  {role !== 'employee' && (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.quantitySold}</td>
                  )}
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {p.reorderLevel !== null ? p.reorderLevel : '—'}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`font-medium ${
                        p.stockStatus === 'Out of Stock' || p.stockStatus === 'Low Stock'
                          ? 'text-rose-700 dark:text-rose-400'
                          : p.stockStatus === 'Overstock'
                            ? 'text-amber-700 dark:text-amber-400'
                            : p.stockStatus === 'In Stock'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500'
                      }`}
                    >
                      {p.stockStatus}
                    </span>
                    {p.estimatedReorderUnits !== null && (
                      <div className="text-[11px] text-slate-500">
                        Suggest reorder: ~{p.estimatedReorderUnits}
                      </div>
                    )}
                  </td>
                  {role !== 'employee' && (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(p.stockValue, curr)}
                    </td>
                  )}
                  {canEdit && (
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => selectForEdit(p)}
                        className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          aria-label={`Delete ${p.name}`}
                          onClick={() => handleDelete(p.productId, p.name)}
                          className="p-2 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {snapshot.products.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-slate-500">
                    No inventory products yet.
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
