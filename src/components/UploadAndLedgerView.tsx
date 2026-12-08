import React, { useEffect, useMemo, useState } from 'react';
import { UploadCloud, Plus, Trash2, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { AnalyticsSnapshot, BusinessDataset, CurrencyCode, NavSectionId } from '../shared/types';
import { computeQuantityFromRevenue, formatCurrency, formatPct } from '../shared/analyticsEngine';
import { ColumnMapping, ParsedUploadPreview } from '../shared/dataProcessor';
import { DataLabel } from './DataLabel';

interface UploadAndLedgerViewProps {
  dataset: BusinessDataset;
  snapshot: AnalyticsSnapshot;
  onDataUpdated: (dataset: BusinessDataset, snapshot: AnalyticsSnapshot) => void;
  onNavigate?: (id: NavSectionId) => void;
}

interface MonthlyProductRow {
  id: string;
  productName: string;
  revenuePerProduct: string;
  pricePerProduct: string;
  purchaseCost: string;
}

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const YEAR_OPTIONS = Array.from({ length: 11 }, (_, idx) => String(2020 + idx));

function formatAutoQuantity(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, '');
}

export const UploadAndLedgerView: React.FC<UploadAndLedgerViewProps> = ({
  dataset,
  snapshot,
  onDataUpdated,
  onNavigate,
}) => {
  const curr: CurrencyCode = dataset.business.currency;
  const now = new Date();

  // Monthly Sales Entry (Month & Year + Total Revenue + Auto-Generated Quantity)
  const [selectedMonth, setSelectedMonth] = useState(String(now.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState(String(now.getFullYear()));
  const [totalMonthlyRevenue, setTotalMonthlyRevenue] = useState('');
  const [gstRate, setGstRate] = useState(String(dataset.gstConfig.defaultRate || 12));
  const isSampleActive =
    dataset.business.isDemo || /\(Sample\)/i.test(dataset.business.name);
  const [entryMode, setEntryMode] = useState<'replace' | 'append'>(
    isSampleActive ? 'replace' : 'append'
  );
  const [rows, setRows] = useState<MonthlyProductRow[]>([
    { id: 'row-1', productName: '', revenuePerProduct: '', pricePerProduct: '', purchaseCost: '' },
    { id: 'row-2', productName: '', revenuePerProduct: '', pricePerProduct: '', purchaseCost: '' },
  ]);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('Operating Expense');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [ledgerBusy, setLedgerBusy] = useState(false);
  const [ledgerMsg, setLedgerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sync default mode when sample dataset is loaded/cleared externally
  useEffect(() => {
    setEntryMode(isSampleActive ? 'replace' : 'append');
  }, [isSampleActive]);

  const [inputTab, setInputTab] = useState<'monthly' | 'file'>('monthly');

  // File Upload & Smart Data Processing Engine
  const [preview, setPreview] = useState<ParsedUploadPreview | null>(null);
  const [fileMeta, setFileMeta] = useState<{ filename: string; fileType: string } | null>(null);
  const [mappings, setMappings] = useState<ColumnMapping>({});
  const [replaceExisting, setReplaceExisting] = useState<boolean>(dataset.business.isDemo);
  const [deduplicate, setDeduplicate] = useState(true);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setReplaceExisting(dataset.business.isDemo);
  }, [dataset.business.isDemo]);

  const recentTransactions = useMemo(
    () => [...dataset.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30),
    [dataset.transactions]
  );

  const entryMonth = `${selectedYear}-${selectedMonth}`;
  const selectedMonthLabel =
    MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || selectedMonth;

  const addProductRow = () => {
    setRows((prev) => [
      ...prev,
      { id: `row-${Date.now()}-${prev.length + 1}`, productName: '', revenuePerProduct: '', pricePerProduct: '', purchaseCost: '' },
    ]);
  };

  const removeProductRow = (id: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateRow = (id: string, field: keyof MonthlyProductRow, value: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, [field]: value };
        // Auto-fill pricePerProduct & purchaseCost if matching existing product
        if (field === 'productName') {
          const matched = dataset.products.find(
            (p) => p.name.trim().toLowerCase() === value.trim().toLowerCase()
          );
          if (matched && !r.pricePerProduct && matched.sellingPrice !== null) {
            next.pricePerProduct = String(matched.sellingPrice);
          }
          if (matched && !r.purchaseCost && matched.purchaseCost !== null) {
            next.purchaseCost = String(matched.purchaseCost);
          }
        }
        return next;
      })
    );
  };

  const getRowQuantity = (r: MonthlyProductRow): { qty: number | null; error?: string } => {
    const revStr = r.revenuePerProduct.trim();
    const priceStr = r.pricePerProduct.trim();
    if (revStr === '' || priceStr === '') return { qty: null };
    const rev = Number(revStr);
    const price = Number(priceStr);
    if (!Number.isFinite(rev) || rev < 0) return { qty: null, error: 'Invalid revenue' };
    if (!Number.isFinite(price) || price <= 0) {
      return rev > 0 ? { qty: null, error: 'Price must be > 0' } : { qty: null };
    }
    return { qty: computeQuantityFromRevenue(rev, price) };
  };

  const productRevenueSum = rows.reduce((acc, r) => {
    const rev = r.revenuePerProduct.trim() === '' ? 0 : Number(r.revenuePerProduct);
    return acc + (Number.isFinite(rev) && rev > 0 ? rev : 0);
  }, 0);

  const parsedMonthlyTotal =
    totalMonthlyRevenue.trim() === '' ? null : Number(totalMonthlyRevenue);
  const monthlyDifference =
    parsedMonthlyTotal !== null && Number.isFinite(parsedMonthlyTotal)
      ? Math.round((parsedMonthlyTotal - productRevenueSum) * 100) / 100
      : null;

  const handleSubmitQuickLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    setLedgerMsg(null);
    setLedgerBusy(true);
    try {
      const res = await apiRequest<{
        dataset: BusinessDataset;
        snapshot: AnalyticsSnapshot;
        addedCount: number;
      }>('/api/ledger/quick', {
        method: 'POST',
        body: JSON.stringify({
          month: entryMonth,
          year: selectedYear,
          totalMonthlyRevenue: totalMonthlyRevenue.trim() === '' ? null : Number(totalMonthlyRevenue),
          replaceExisting: entryMode === 'replace',
          gstRate: Number(gstRate),
          items: rows.map((r) => ({
            productName: r.productName,
            revenuePerProduct: r.revenuePerProduct === '' ? null : Number(r.revenuePerProduct),
            pricePerProduct: r.pricePerProduct === '' ? null : Number(r.pricePerProduct),
            purchaseCost: r.purchaseCost === '' ? null : Number(r.purchaseCost),
          })),
          expenseAmount,
          expenseCategory,
          expenseDescription: expenseDesc,
        }),
      });
      onDataUpdated(res.dataset, res.snapshot);
      setEntryMode('append');
      setLedgerMsg({
        type: 'ok',
        text: `Updated outputs for ${selectedMonthLabel} ${selectedYear} (${res.addedCount} entry saved). All KPIs, quantities, and product rankings now reflect your input.`,
      });
      setRows([
        { id: `row-${Date.now()}-1`, productName: '', revenuePerProduct: '', pricePerProduct: '', purchaseCost: '' },
      ]);
      setTotalMonthlyRevenue('');
      setExpenseAmount('');
      setExpenseDesc('');
    } catch (err) {
      setLedgerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save monthly entry.',
      });
    } finally {
      setLedgerBusy(false);
    }
  };

  const handleFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setUploadMsg(null);
    setPreview(null);
    if (file.size > 8 * 1024 * 1024) {
      setUploadMsg({ type: 'err', text: 'File exceeds 8 MB upload limit.' });
      return;
    }
    setUploadBusy(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const chunks: string[] = [];
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.byteLength; i += chunkSize) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
      }
      const contentBase64 = btoa(chunks.join(''));

      const res = await apiRequest<{ preview: ParsedUploadPreview }>('/api/upload/parse', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type,
          contentBase64,
        }),
      });
      setPreview(res.preview);
      setMappings(res.preview.suggestedMappings);
      setFileMeta({ filename: file.name, fileType: file.type || file.name.split('.').pop() || 'file' });
    } catch (err) {
      setUploadMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not parse uploaded file.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleCommitUpload = async () => {
    if (!preview || !fileMeta) return;
    setUploadBusy(true);
    setUploadMsg(null);
    try {
      const res = await apiRequest<{
        dataset: BusinessDataset;
        snapshot: AnalyticsSnapshot;
        importSummary: { importedCount: number; skippedRows: number; dataQualityScore: number };
      }>('/api/upload/commit', {
        method: 'POST',
        body: JSON.stringify({
          filename: fileMeta.filename,
          fileType: fileMeta.fileType,
          rawRows: preview.rawRows,
          mappings,
          replaceExisting,
          deduplicate,
        }),
      });
      onDataUpdated(res.dataset, res.snapshot);
      setPreview(null);
      setUploadMsg({
        type: 'ok',
        text: `Processed ${res.importSummary.importedCount} record(s) from ${fileMeta.filename} (Data Quality Score: ${res.importSummary.dataQualityScore}/100, skipped ${res.importSummary.skippedRows}).`,
      });
    } catch (err) {
      setUploadMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to commit uploaded records.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleLoadSampleDataset = async () => {
    setUploadBusy(true);
    setUploadMsg(null);
    setLedgerMsg(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/workspace/load-sample',
        { method: 'POST' }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setUploadMsg({
        type: 'ok',
        text: 'Loaded 14-month Sample Retail Dataset (UrbanCart Retail Mart).',
      });
    } catch (err) {
      setUploadMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load sample dataset.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleClearWorkspace = async () => {
    setUploadBusy(true);
    setUploadMsg(null);
    setLedgerMsg(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/workspace/clear',
        { method: 'POST' }
      );
      onDataUpdated(res.dataset, res.snapshot);
      setLedgerMsg({
        type: 'ok',
        text: 'Workspace cleared. Enter your monthly revenue and product entries below to generate your custom outputs.',
      });
    } catch (err) {
      setLedgerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to clear workspace.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            Add Sales & Upload Data
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Select Month & Year, enter revenue and price per product, or upload a spreadsheet.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={uploadBusy}
            onClick={handleClearWorkspace}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Start Fresh (Clear Data)
          </button>
          <button
            type="button"
            disabled={uploadBusy}
            onClick={handleLoadSampleDataset}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Load Sample Data
          </button>
        </div>
      </div>

      {/* STEP 1: INPUT METHOD SWITCHER (MONTHLY ENTRY OR FILE UPLOAD) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Step 1 · Add Your Data
            </div>
            <h2 className="text-base font-semibold mt-0.5">
              {inputTab === 'monthly' ? 'Monthly Sales Entry' : 'Upload Business File (.CSV, .XLSX, .PDF)'}
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Data Input Method"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-950 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'monthly'}
              onClick={() => setInputTab('monthly')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                inputTab === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Monthly Entry
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'file'}
              onClick={() => setInputTab('file')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                inputTab === 'file'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Upload File
            </button>
          </div>
        </div>

        {inputTab === 'monthly' ? (
          <>
            {ledgerMsg && (
              <div
                role={ledgerMsg.type === 'err' ? 'alert' : 'status'}
                aria-live="polite"
                className={`rounded-lg border p-3 text-xs flex items-center gap-2 ${
                  ledgerMsg.type === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                }`}
              >
                {ledgerMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{ledgerMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmitQuickLedger} className="space-y-5">
              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  1. Month, Year & Monthly Total
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label htmlFor="ql-month" className="block text-xs font-medium mb-1">
                      Month
                    </label>
              <select
                id="ql-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ql-year" className="block text-xs font-medium mb-1">
                Year
              </label>
              <select
                id="ql-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              >
                {YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ql-total-revenue" className="block text-xs font-medium mb-1">
                Total Revenue per Month
              </label>
              <input
                id="ql-total-revenue"
                type="number"
                min="0"
                step="0.01"
                value={totalMonthlyRevenue}
                onChange={(e) => setTotalMonthlyRevenue(e.target.value)}
                placeholder="Optional (or product sum)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="ql-gst" className="block text-xs font-medium mb-1">
                Applicable GST Rate (%)
              </label>
              <select
                id="ql-gst"
                value={gstRate}
                onChange={(e) => setGstRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              >
                <option value="0">0% (Exempt)</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="28">28%</option>
              </select>
            </div>
          </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Products Sold (Quantity Auto-Calculated)
            </div>

          <datalist id="existing-products-datalist">
            {dataset.products.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Monthly product revenue and unit price entry rows</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Product Name</th>
                  <th className="px-3 py-2.5 font-medium">Revenue per Product</th>
                  <th className="px-3 py-2.5 font-medium">Price per Product</th>
                  <th className="px-3 py-2.5 font-medium">Purchase Cost (Opt.)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Quantity (Auto)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r, idx) => {
                  const qtyState = getRowQuantity(r);
                  return (
                    <tr key={r.id}>
                      <td className="p-2 min-w-[190px]">
                        <input
                          type="text"
                          list="existing-products-datalist"
                          aria-label={`Product ${idx + 1} Name`}
                          value={r.productName}
                          onChange={(e) => updateRow(r.id, 'productName', e.target.value)}
                          placeholder={`Product ${idx + 1}`}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="p-2 min-w-[140px]">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Product ${idx + 1} Revenue per Product`}
                          value={r.revenuePerProduct}
                          onChange={(e) => updateRow(r.id, 'revenuePerProduct', e.target.value)}
                          placeholder="Monthly Revenue"
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </td>
                      <td className="p-2 min-w-[125px]">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Product ${idx + 1} Price per Product`}
                          value={r.pricePerProduct}
                          onChange={(e) => updateRow(r.id, 'pricePerProduct', e.target.value)}
                          placeholder="Unit Price"
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </td>
                      <td className="p-2 min-w-[125px]">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Product ${idx + 1} Purchase Cost`}
                          value={r.purchaseCost}
                          onChange={(e) => updateRow(r.id, 'purchaseCost', e.target.value)}
                          placeholder="Unit Cost"
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </td>
                      <td
                        aria-label={`Product ${idx + 1} Auto Quantity`}
                        className="p-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap"
                      >
                        {qtyState.error ? (
                          <span className="text-amber-600 dark:text-amber-400 font-normal">
                            {qtyState.error}
                          </span>
                        ) : qtyState.qty !== null ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {formatAutoQuantity(qtyState.qty)} units
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal">—</span>
                        )}
                      </td>
                      <td className="p-2 text-right">
                        <button
                          type="button"
                          aria-label={`Remove product row ${idx + 1}`}
                          disabled={rows.length <= 1}
                          onClick={() => removeProductRow(r.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={addProductRow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product Row</span>
            </button>
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span>
                Products Revenue Sum:{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatCurrency(productRevenueSum, curr)}
                </span>
              </span>
              {monthlyDifference !== null && (
                <span
                  className={
                    monthlyDifference < 0
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300'
                  }
                >
                  {monthlyDifference < 0
                    ? `Exceeds Monthly Total by ${formatCurrency(Math.abs(monthlyDifference), curr)}`
                    : `Unallocated Monthly Balance: ${formatCurrency(monthlyDifference, curr)}`}
                </span>
              )}
            </div>
          </div>
          </div>

          {/* Optional Expense Row */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              3. Monthly Expense (Optional)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ql-exp-amt" className="block text-xs font-medium mb-1">
                Monthly Expense (Optional)
              </label>
              <input
                id="ql-exp-amt"
                type="number"
                min="0"
                step="0.01"
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="ql-exp-cat" className="block text-xs font-medium mb-1">
                Expense Category
              </label>
              <input
                id="ql-exp-cat"
                type="text"
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ql-exp-desc" className="block text-xs font-medium mb-1">
                Expense Note
              </label>
              <input
                id="ql-exp-desc"
                type="text"
                value={expenseDesc}
                onChange={(e) => setExpenseDesc(e.target.value)}
                placeholder="Rent, logistics, packaging, utilities..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div
              role="tablist"
              aria-label="Entry Save Mode"
              className="inline-flex flex-wrap rounded-lg border border-slate-300 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950 text-xs max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={entryMode === 'replace'}
                onClick={() => setEntryMode('replace')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  entryMode === 'replace'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Use Only My Input (Replace Data)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={entryMode === 'append'}
                onClick={() => setEntryMode('append')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  entryMode === 'append'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Add to Existing Data
              </button>
            </div>
            <button
              type="submit"
              disabled={ledgerBusy}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              {ledgerBusy ? 'Updating Outputs...' : `Save ${selectedMonthLabel} ${selectedYear}`}
            </button>
          </div>
        </form>
          </>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload a CSV, Excel, or PDF report — columns are auto-detected so you can confirm before saving.
            </p>

            {uploadMsg && (
              <div
                role={uploadMsg.type === 'err' ? 'alert' : 'status'}
                aria-live="polite"
                className={`rounded-lg border p-3 text-xs ${
                  uploadMsg.type === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                }`}
              >
                {uploadMsg.text}
              </div>
            )}

            <label className="block border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 focus-within:ring-2 focus-within:ring-blue-600 transition-colors">
              <UploadCloud className="w-7 h-7 mx-auto text-blue-600 dark:text-blue-400 mb-2" />
              <div className="text-sm font-medium">
                {uploadBusy ? 'Reading file...' : 'Choose a CSV, Excel, or PDF file'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Date, Sales/Expense, Product, Quantity, and Price columns
              </div>
              <input
                type="file"
                accept=".csv,.xlsx,.pdf"
                aria-label="Choose a CSV, Excel, or PDF file"
                className="sr-only"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
            </label>

            {preview && (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-slate-500">Data Quality Score</div>
                    <div className="text-lg font-mono font-bold mt-0.5">{preview.dataQualityScore}/100</div>
                  </div>
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-slate-500">Rows Detected</div>
                    <div className="text-lg font-mono font-bold mt-0.5">{preview.rawRows.length}</div>
                  </div>
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-slate-500">Duplicates Flagged</div>
                    <div className="text-lg font-mono font-bold mt-0.5">{preview.duplicateCount}</div>
                  </div>
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-slate-500">Missing Cells</div>
                    <div className="text-lg font-mono font-bold mt-0.5">{preview.missingValueCount}</div>
                  </div>
                </div>

                {preview.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    {preview.warnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-semibold mb-2">Confirm Column Mappings</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {(
                      [
                        ['date', 'Date'],
                        ['type', 'Type (Sale/Expense)'],
                        ['revenue', 'Revenue / Sales'],
                        ['expense', 'Expense'],
                        ['amount', 'Amount (Unified)'],
                        ['productName', 'Product Name'],
                        ['quantity', 'Quantity'],
                        ['pricePerProduct', 'Price per Product'],
                        ['purchaseCost', 'Purchase Cost'],
                        ['stockQty', 'Stock Quantity'],
                        ['category', 'Category'],
                        ['customerName', 'Customer Name'],
                      ] as Array<[keyof ColumnMapping, string]>
                    ).map(([fieldKey, label]) => (
                      <div key={fieldKey}>
                        <label
                          htmlFor={`map-${String(fieldKey)}`}
                          className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                        >
                          {label}
                        </label>
                        <select
                          id={`map-${String(fieldKey)}`}
                          value={mappings[fieldKey] || ''}
                          onChange={(e) =>
                            setMappings((prev) => ({
                              ...prev,
                              [fieldKey]: e.target.value || undefined,
                            }))
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          <option value="">— Not Mapped —</option>
                          {preview.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60">
                      <tr>
                        {preview.headers.slice(0, 8).map((h) => (
                          <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {preview.rawRows.slice(0, 5).map((row, rIdx) => (
                        <tr key={rIdx}>
                          {preview.headers.slice(0, 8).map((h) => (
                            <td key={h} className="px-3 py-1.5 font-mono whitespace-nowrap">
                              {row[h] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deduplicate}
                        onChange={(e) => setDeduplicate(e.target.checked)}
                      />
                      <span>Skip exact duplicate rows</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replaceExisting}
                        onChange={(e) => setReplaceExisting(e.target.checked)}
                      />
                      <span>Replace existing business dataset</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={uploadBusy}
                    onClick={handleCommitUpload}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {uploadBusy ? 'Processing...' : 'Process & Import Dataset'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* STEP 2: LIVE OUTPUT SUMMARY */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Step 2 · Live Output Summary
            </div>
            <h2 className="text-base font-semibold mt-0.5">Calculated Results</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSampleActive
                ? 'Showing sample dataset — save with "Use Only My Input" to see only your business data.'
                : `Calculated from your ${snapshot.dataAvailability.monthsCount} entered month(s).`}
            </p>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <span>Product Intelligence</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
              >
                <span>Open Overview</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Sales</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
              {formatCurrency(snapshot.kpis.totalRevenue, curr)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">Net Profit</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
              {formatCurrency(snapshot.kpis.netProfit, curr)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Units Sold</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
              {formatAutoQuantity(
                Math.round(snapshot.products.reduce((acc, p) => acc + p.quantitySold, 0) * 100) / 100
              )}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">Net GST Payable</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
              {formatCurrency(snapshot.gst.netGstPayable, curr)}
            </div>
          </div>
        </div>

        {snapshot.products.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium text-right">Unit Price</th>
                  <th className="px-3 py-2 font-medium text-right">Qty Sold</th>
                  <th className="px-3 py-2 font-medium text-right">Revenue</th>
                  <th className="px-3 py-2 font-medium text-right">Share</th>
                  <th className="px-3 py-2 font-medium text-right">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshot.products.slice(0, 8).map((p) => (
                  <tr key={p.productId}>
                    <td className="px-3 py-2 font-medium">{p.name}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatCurrency(p.sellingPrice, curr)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatAutoQuantity(Math.round(p.quantitySold * 100) / 100)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(p.revenue, curr)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatPct(p.revenueSharePct)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-slate-700 dark:text-slate-300">
                      {p.trendRank}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-500">
            No products recorded yet. Enter Product Name, Revenue, and Price above to generate outputs.
          </div>
        )}
      </section>

      {/* STEP 3: SAVED MONTHLY ENTRIES (PERSISTED RECORDS) */}
      {!isSampleActive && dataset.transactions.length > 0 && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Step 3 · Saved History
              </div>
              <h2 className="text-base font-semibold mt-0.5">Saved Monthly Entries</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Persisted across pages and reloads ({dataset.transactions.length} record{dataset.transactions.length === 1 ? '' : 's'}).
              </p>
            </div>
            <DataLabel label="Actual Data" />
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Saved monthly transaction records</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-medium">Month</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Product / Note</th>
                  <th className="px-3 py-2 font-medium text-right">Unit Price</th>
                  <th className="px-3 py-2 font-medium text-right">Qty</th>
                  <th className="px-3 py-2 font-medium text-right">Amount</th>
                  <th className="px-3 py-2 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentTransactions.map((tx) => {
                    const [yr, mo] = tx.date.slice(0, 7).split('-');
                    const moLabel = MONTH_OPTIONS.find((m) => m.value === mo)?.label || mo;
                    return (
                      <tr key={tx.id}>
                        <td className="px-3 py-2 whitespace-nowrap font-medium">
                          {moLabel} {yr}
                        </td>
                        <td className="px-3 py-2 capitalize">
                          <span
                            className={
                              tx.type === 'sale'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-rose-700 dark:text-rose-400 font-medium'
                            }
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="px-3 py-2">{tx.productName || tx.description}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {tx.unitPrice ? formatCurrency(tx.unitPrice, curr) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {tx.quantity !== null && tx.quantity !== undefined
                            ? formatAutoQuantity(tx.quantity)
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-medium">
                          {formatCurrency(tx.amount, curr)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            aria-label={`Delete entry ${tx.productName || tx.description}`}
                            disabled={ledgerBusy}
                            onClick={async () => {
                              setLedgerBusy(true);
                              setLedgerMsg(null);
                              try {
                                const res = await apiRequest<{
                                  dataset: BusinessDataset;
                                  snapshot: AnalyticsSnapshot;
                                }>(`/api/transactions/${tx.id}`, { method: 'DELETE' });
                                onDataUpdated(res.dataset, res.snapshot);
                                setLedgerMsg({ type: 'ok', text: 'Entry removed and outputs updated.' });
                              } catch (err) {
                                setLedgerMsg({
                                  type: 'err',
                                  text: err instanceof Error ? err.message : 'Failed to delete entry.',
                                });
                              } finally {
                                setLedgerBusy(false);
                              }
                            }}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-600 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
