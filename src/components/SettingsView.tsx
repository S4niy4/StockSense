import React, { useRef, useState } from 'react';
import { BusinessType, InventoryItemInput } from '../engine/types';
import {
  parseCsv,
  validateCsvFileMeta,
  validateCsvHeaders,
  validateRows,
  exportInventoryToCsv,
} from '../engine/inventoryEngine';
import {
  Store,
  Stethoscope,
  Upload,
  Download,
  RefreshCw,
  Trash2,
  Sun,
  Moon,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';

interface SettingsViewProps {
  businessType: BusinessType;
  onBusinessTypeChange: (type: BusinessType) => void;
  pharmacyExpiryWindowDays: number;
  onPharmacyExpiryWindowChange: (days: number) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  itemsInput: InventoryItemInput[];
  totalSkus: number;
  dataSourceLabel: string;
  lastUpdatedAt: string;
  onDataLoaded: (
    items: InventoryItemInput[],
    errors: { row?: number; message: string }[],
    replaceFailed: boolean
  ) => void;
  onLoadSample: () => void;
  onClearInventory: () => void;
}

interface PendingSettingsImport {
  fileName: string;
  validItems: InventoryItemInput[];
  errors: { row?: number; message: string }[];
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  businessType,
  onBusinessTypeChange,
  pharmacyExpiryWindowDays,
  onPharmacyExpiryWindowChange,
  darkMode,
  onToggleDarkMode,
  itemsInput,
  totalSkus,
  dataSourceLabel,
  lastUpdatedAt,
  onDataLoaded,
  onLoadSample,
  onClearInventory,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingSettingsImport | null>(null);

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setPendingImport(null);

    const metaError = validateCsvFileMeta({ name: file.name, size: file.size });
    if (metaError) {
      setStatusMessage({ type: 'error', text: metaError });
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result;
        if (typeof text !== 'string' || !text.trim()) {
          setStatusMessage({
            type: 'error',
            text: 'Uploaded CSV file is empty. Existing inventory has been preserved.',
          });
          return;
        }

        const parsed = parseCsv(text);
        const headerErrors = validateCsvHeaders(parsed.fields);
        if (headerErrors.length > 0) {
          onDataLoaded([], headerErrors.map((m) => ({ message: m })), true);
          setStatusMessage({
            type: 'error',
            text: `${headerErrors[0]} Previous valid dataset was preserved.`,
          });
          return;
        }

        const validated = validateRows(parsed.rawRows);
        const allErrors: { row?: number; message: string }[] = [
          ...parsed.errors.map((m) => ({ message: m })),
          ...validated.errors,
        ];

        if (validated.validItems.length === 0) {
          onDataLoaded([], allErrors, true);
          setStatusMessage({
            type: 'error',
            text: 'Validation failed: 0 valid rows found. Previous valid dataset was preserved.',
          });
          return;
        }

        if (allErrors.length > 0) {
          setPendingImport({
            fileName: file.name,
            validItems: validated.validItems,
            errors: allErrors,
          });
          return;
        }

        onDataLoaded(validated.validItems, [], false);
        setStatusMessage({
          type: 'success',
          text: `Loaded ${validated.validItems.length} valid SKUs from "${file.name}".`,
        });
      } catch {
        setStatusMessage({
          type: 'error',
          text: 'Unable to parse this CSV file safely. Previous valid dataset was preserved.',
        });
      }
    };
    reader.onerror = () => {
      setStatusMessage({ type: 'error', text: 'Could not read the selected file.' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadCurrentCsv = () => {
    if (itemsInput.length === 0) {
      setStatusMessage({ type: 'error', text: 'Cannot export CSV because current inventory is empty.' });
      return;
    }
    const csvText = exportInventoryToCsv(itemsInput);
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stocksense_inventory_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage({ type: 'success', text: `Downloaded ${totalSkus} SKUs as CSV.` });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Store Profile & Business Type */}
      <section className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-6 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
            Store Profile & Operational Rules
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#94A3B8] mt-0.5">
            Configure your store format to tailor expiry alerts, FEFO recommendations, and visual highlights.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onBusinessTypeChange('kirana')}
            aria-pressed={businessType === 'kirana'}
            className={`text-left p-4 rounded-xl border transition-colors ${
              businessType === 'kirana'
                ? 'border-blue-500 dark:border-blue-400/50 bg-blue-50/70 dark:bg-blue-500/15 ring-1 ring-blue-500/40 dark:ring-blue-400/40'
                : 'border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-2.5 mb-1.5">
              <Store className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Kirana Store</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              Standard 30-day expiry warnings for packaged food & FMCG; non-perishables stay unaffected.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onBusinessTypeChange('pharmacy')}
            aria-pressed={businessType === 'pharmacy'}
            className={`text-left p-4 rounded-xl border transition-colors ${
              businessType === 'pharmacy'
                ? 'border-blue-500 dark:border-blue-400/50 bg-blue-50/70 dark:bg-blue-500/15 ring-1 ring-blue-500/40 dark:ring-blue-400/40'
                : 'border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-2.5 mb-1.5">
              <Stethoscope className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Pharmacy / Chemist</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              Highlights expiring medicines, tracks expiry-at-risk value, displays batch info, and prioritizes FEFO & distributor returns.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-white/10">
          <div>
            <label
              htmlFor="pharmacy-expiry-window"
              className="block text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] mb-1.5"
            >
              Pharmacy Expiry Alert Window
            </label>
            <select
              id="pharmacy-expiry-window"
              value={pharmacyExpiryWindowDays}
              onChange={(e) => onPharmacyExpiryWindowChange(Number(e.target.value))}
              className="w-full bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value={30} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">30 days before expiry</option>
              <option value={45} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">45 days before expiry</option>
              <option value={60} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">60 days before expiry (Recommended)</option>
              <option value={90} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">90 days before expiry</option>
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] mb-1.5">
              Appearance Theme
            </span>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-pressed={darkMode}
              aria-label="Toggle dark or light appearance theme"
              className="w-full flex items-center justify-between px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm text-sm text-slate-900 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-700/60 transition-colors"
            >
              <span>{darkMode ? 'Dark Mode Active' : 'Light Mode Active'}</span>
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-600" />}
            </button>
          </div>
        </div>
      </section>

      {/* Data Management */}
      <section className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-6 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              Inventory Data Management
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8] mt-0.5">
              Upload (.csv under 1 MB), export, or reset your store inventory dataset. Invalid uploads automatically preserve your last valid dataset.
            </p>
          </div>
          <div className="text-xs text-slate-600 dark:text-[#94A3B8] flex items-center gap-1.5 font-mono-tabular">
            <Clock className="w-3.5 h-3.5" />
            <span>Last updated: {lastUpdatedAt}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-xs">
          <div>
            <div className="text-slate-600 dark:text-[#94A3B8]">Active SKUs</div>
            <div className="text-base font-bold font-mono-tabular text-slate-900 dark:text-[#F8FAFC] mt-0.5">
              {totalSkus}
            </div>
          </div>
          <div>
            <div className="text-slate-600 dark:text-[#94A3B8]">Dataset Source</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] mt-0.5">
              {dataSourceLabel}
            </div>
          </div>
          <div>
            <div className="text-slate-600 dark:text-[#94A3B8]">Required CSV Headers</div>
            <div className="font-mono-tabular text-[11px] text-slate-800 dark:text-[#F8FAFC] mt-0.5">
              sku, name, stock, unit_cost, price, lead_time_days
            </div>
          </div>
        </div>

        {pendingImport && (
          <div
            role="alert"
            className="p-4 rounded-lg border bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/25 text-xs text-amber-900 dark:text-amber-200 space-y-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-950 dark:text-[#F8FAFC]">
                  Confirm Partial Import ({pendingImport.fileName})
                </div>
                <p className="mt-0.5">
                  Found <strong>{pendingImport.validItems.length}</strong> valid row(s) and{' '}
                  <strong>{pendingImport.errors.length}</strong> row-level issue(s).
                </p>
              </div>
            </div>
            <ul className="list-disc list-inside space-y-1 max-h-32 overflow-y-auto pl-1">
              {pendingImport.errors.slice(0, 12).map((err, idx) => (
                <li key={idx}>
                  {err.row ? `Row ${err.row}: ` : ''}
                  {err.message}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onDataLoaded(pendingImport.validItems, pendingImport.errors, false);
                  setStatusMessage({
                    type: 'success',
                    text: `Loaded ${pendingImport.validItems.length} valid SKUs from "${pendingImport.fileName}" (${pendingImport.errors.length} invalid rows skipped).`,
                  });
                  setPendingImport(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-sm"
              >
                Import {pendingImport.validItems.length} Valid Row(s)
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800/60 text-slate-800 dark:text-[#F8FAFC]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/25 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-400/25 text-rose-800 dark:text-rose-200'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/25 transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>Upload New CSV (Replace Inventory)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Choose CSV inventory file"
            className="hidden"
            onChange={handleCsvUpload}
          />

          <button
            type="button"
            onClick={handleDownloadCurrentCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm hover:bg-slate-200/80 dark:hover:bg-slate-700/60 text-slate-800 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download Current Inventory CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onLoadSample();
              setPendingImport(null);
              setStatusMessage({ type: 'success', text: 'Demo sample data (40 SKUs) restored.' });
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm hover:bg-slate-200/80 dark:hover:bg-slate-700/60 text-slate-800 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reset Demo Data</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearInventory();
              setPendingImport(null);
              setStatusMessage({ type: 'success', text: 'Inventory cleared. Upload a CSV or reset demo data to populate.' });
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-white/10 hover:border-rose-300 dark:hover:border-rose-400/30 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear Inventory</span>
          </button>
        </div>
      </section>
    </div>
  );
};
