import React, { useState } from 'react';
import { apiRequest } from '../utils/api';
import { AnalyticsSnapshot, BusinessDataset, GstConfig } from '../shared/types';
import { formatCurrency } from '../shared/analyticsEngine';
import { KpiCard } from './KpiCard';
import { DataLabel } from './DataLabel';

interface GstTaxViewProps {
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onDataUpdated: (dataset: BusinessDataset, snapshot: AnalyticsSnapshot) => void;
}

export const GstTaxView: React.FC<GstTaxViewProps> = ({ dataset, snapshot, onDataUpdated }) => {
  const curr = dataset.business.currency;
  const [regStatus, setRegStatus] = useState<GstConfig['registrationStatus']>(
    dataset.gstConfig.registrationStatus
  );
  const [rate, setRate] = useState(String(dataset.gstConfig.defaultRate));
  const [supplyType, setSupplyType] = useState<GstConfig['supplyType']>(dataset.gstConfig.supplyType);
  const [purchaseOverride, setPurchaseOverride] = useState(
    dataset.gstConfig.taxablePurchaseOverride !== null && dataset.gstConfig.taxablePurchaseOverride !== undefined
      ? String(dataset.gstConfig.taxablePurchaseOverride)
      : ''
  );
  const [gstinNote, setGstinNote] = useState(dataset.gstConfig.gstinNote || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/gst/config',
        {
          method: 'PUT',
          body: JSON.stringify({
            registrationStatus: regStatus,
            defaultRate: Number(rate),
            supplyType,
            taxablePurchaseOverride: purchaseOverride === '' ? null : Number(purchaseOverride),
            gstinNote,
          }),
        }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setMsg('GST & taxation parameters updated and recalculated.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to update GST settings.');
    } finally {
      setSaving(false);
    }
  };

  const gst = snapshot.gst;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">GST & Taxes</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Estimated Output GST, Input Credit, and net tax payable.
          </p>
        </div>
        <DataLabel label="Calculated Result" />
      </div>

      <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
        Estimate only — confirm final figures with your tax advisor before filing.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Taxable Sales" value={formatCurrency(gst.taxableSales, curr)} subtitle={`Non-Taxable: ${formatCurrency(gst.nonTaxableSales, curr)}`} tag="Calculated Result" />
        <KpiCard title="Output GST Estimate" value={formatCurrency(gst.outputGstEstimate, curr)} subtitle={`Rate: ${gst.appliedRate}%`} tag="Calculated Result" />
        <KpiCard title="Input GST Credit Estimate" value={formatCurrency(gst.inputGstEstimate, curr)} subtitle={`Taxable Purchases: ${formatCurrency(gst.taxablePurchases, curr)}`} tag="Calculated Result" />
        <KpiCard
          title={gst.netGstPayable >= 0 ? 'Estimated Net GST Payable' : 'Estimated Input Credit Surplus'}
          value={formatCurrency(Math.abs(gst.netGstPayable), curr)}
          subtitle={
            gst.supplyType === 'intra_state'
              ? `CGST ${formatCurrency(gst.cgstEstimate, curr)} · SGST ${formatCurrency(gst.sgstEstimate, curr)}`
              : `IGST ${formatCurrency(gst.igstEstimate, curr)}`
          }
          tag="Calculated Result"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h2 className="text-base font-semibold">Tax Profile & Input Parameters</h2>
          {msg && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-2.5 text-xs text-blue-800 dark:text-blue-200"
            >
              {msg}
            </div>
          )}

          <div>
            <label htmlFor="gst-status" className="block text-xs font-medium mb-1">
              GST Registration Status
            </label>
            <select
              id="gst-status"
              value={regStatus}
              onChange={(e) => setRegStatus(e.target.value as GstConfig['registrationStatus'])}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="regular">Regular GST Taxpayer (Eligible for Input Credit)</option>
              <option value="composition">Composition Scheme (Flat 1% turnover estimate, no ITC)</option>
              <option value="unregistered">Unregistered / Below Threshold</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="gst-rate" className="block text-xs font-medium mb-1">
                Default GST Slab (%)
              </label>
              <select
                id="gst-rate"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              >
                <option value="0">0%</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="28">28%</option>
              </select>
            </div>
            <div>
              <label htmlFor="gst-supply" className="block text-xs font-medium mb-1">
                Primary Supply Type
              </label>
              <select
                id="gst-supply"
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as GstConfig['supplyType'])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="intra_state">Intra-State (CGST + SGST)</option>
                <option value="inter_state">Inter-State (IGST)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="gst-purchase-override" className="block text-xs font-medium mb-1">
              Taxable Purchase Override (Optional — leave blank to compute from expense records)
            </label>
            <input
              id="gst-purchase-override"
              type="number"
              min="0"
              step="0.01"
              value={purchaseOverride}
              onChange={(e) => setPurchaseOverride(e.target.value)}
              placeholder="Auto-calculated from taxable expenses"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label htmlFor="gst-note" className="block text-xs font-medium mb-1">
              Tax Reference / Notes
            </label>
            <input
              id="gst-note"
              type="text"
              value={gstinNote}
              onChange={(e) => setGstinNote(e.target.value)}
              placeholder="Filing frequency or accountant notes"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Recalculating...' : 'Apply GST Settings'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">GST Summary by Reporting Period (Estimated)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Estimated GST summary broken down by reporting period</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Period</th>
                  <th className="px-3 py-2 font-medium text-right">Taxable Sales</th>
                  <th className="px-3 py-2 font-medium text-right">Output GST</th>
                  <th className="px-3 py-2 font-medium text-right">Input Credit</th>
                  <th className="px-3 py-2 font-medium text-right">Net Payable Est.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {gst.periodBreakdown.map((row) => (
                  <tr key={row.period}>
                    <td className="px-3 py-2 font-sans font-medium">{row.period}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(row.taxableSales, curr)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(row.outputGst, curr)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(row.inputGst, curr)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatCurrency(row.netGst, curr)}</td>
                  </tr>
                ))}
                {gst.periodBreakdown.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center font-sans text-slate-500">
                      No taxable transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
