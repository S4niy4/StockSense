import React, { useRef, useState, useEffect } from 'react';
import { Upload, FileText, Database, X, AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  parseCsv,
  validateCsvFileMeta,
  validateCsvHeaders,
  validateRows,
} from '../engine/inventoryEngine';
import { InventoryItemInput } from '../engine/types';

interface UploadPanelProps {
  onDataLoaded: (
    items: InventoryItemInput[],
    errors: { row?: number; message: string }[],
    replaceFailed: boolean
  ) => void;
  onLoadSample: () => void;
  onClose: () => void;
}

interface PendingImportReview {
  fileName: string;
  validItems: InventoryItemInput[];
  errors: { row?: number; message: string }[];
}

export const UploadPanel: React.FC<UploadPanelProps> = ({ onDataLoaded, onLoadSample, onClose }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<{ row?: number; message: string }[]>([]);
  const [pendingReview, setPendingReview] = useState<PendingImportReview | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    setRowErrors([]);
    setPendingReview(null);

    const metaError = validateCsvFileMeta({ name: file.name, size: file.size });
    if (metaError) {
      setLocalError(metaError);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        if (typeof text !== 'string' || !text.trim()) {
          setLocalError('The selected CSV file is empty. Your existing inventory was preserved.');
          return;
        }

        const parsed = parseCsv(text);
        const headerErrors = validateCsvHeaders(parsed.fields);

        if (headerErrors.length > 0) {
          setLocalError(`${headerErrors[0]} Your existing inventory was preserved.`);
          return;
        }

        const validated = validateRows(parsed.rawRows);
        const allErrors: { row?: number; message: string }[] = [
          ...parsed.errors.map((msg) => ({ message: msg })),
          ...validated.errors,
        ];

        if (validated.validItems.length === 0) {
          setLocalError('No valid inventory rows found in CSV. Your existing inventory was preserved.');
          setRowErrors(allErrors);
          return;
        }

        // If some rows failed validation, require explicit user confirmation before importing valid rows
        if (allErrors.length > 0) {
          setPendingReview({
            fileName: file.name,
            validItems: validated.validItems,
            errors: allErrors,
          });
          return;
        }

        onDataLoaded(validated.validItems, [], false);
      } catch {
        setLocalError('Unable to parse this CSV file safely. Your existing inventory was preserved.');
      }
    };
    reader.onerror = () => {
      setLocalError('Could not read the selected file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/50 dark:bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white/95 dark:bg-slate-900/80 backdrop-blur-md rounded-xl shadow-2xl dark:shadow-black/60 border border-slate-200 dark:border-white/10 dark:border-t-white/20 max-w-lg w-full p-6 relative max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upload dialog"
          className="absolute top-4 right-4 text-slate-500 dark:text-[#94A3B8] hover:text-slate-800 dark:hover:text-[#F8FAFC] p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/25 text-blue-600 dark:text-blue-400 rounded-lg">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h2 id="upload-dialog-title" className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              Import Inventory CSV
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              Accepts .csv files under 1 MB · Validated before replacing stock data.
            </p>
          </div>
        </div>

        {localError && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/25 text-xs text-rose-800 dark:text-rose-200 space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
              <span className="font-medium">{localError}</span>
            </div>
            {rowErrors.length > 0 && (
              <ul className="list-disc list-inside space-y-1 max-h-32 overflow-y-auto pl-1">
                {rowErrors.slice(0, 12).map((err, idx) => (
                  <li key={idx}>
                    {err.row ? `Row ${err.row}: ` : ''}
                    {err.message}
                  </li>
                ))}
                {rowErrors.length > 12 && (
                  <li className="italic">...and {rowErrors.length - 12} more issues.</li>
                )}
              </ul>
            )}
          </div>
        )}

        {pendingReview ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/25 text-xs text-amber-900 dark:text-amber-200 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-amber-950 dark:text-[#F8FAFC]">
                    Partial CSV Validation Summary ({pendingReview.fileName})
                  </div>
                  <p className="mt-0.5">
                    Found <strong>{pendingReview.validItems.length}</strong> valid SKU row(s) and{' '}
                    <strong>{pendingReview.errors.length}</strong> row-level issue(s). Your current inventory has not been changed yet.
                  </p>
                </div>
              </div>
              <ul className="list-disc list-inside space-y-1 max-h-36 overflow-y-auto pl-1">
                {pendingReview.errors.slice(0, 15).map((err, idx) => (
                  <li key={idx}>
                    {err.row ? `Row ${err.row}: ` : ''}
                    {err.message}
                  </li>
                ))}
                {pendingReview.errors.length > 15 && (
                  <li className="italic">...and {pendingReview.errors.length - 15} more issues.</li>
                )}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPendingReview(null);
                  setLocalError(null);
                }}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800/50 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-slate-700/60 transition-colors"
              >
                Cancel (Keep Existing)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDataLoaded(pendingReview.validItems, pendingReview.errors, false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/25 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Import {pendingReview.validItems.length} Valid Row(s)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-blue-500 dark:hover:border-blue-400/50 rounded-xl p-7 text-center cursor-pointer transition-colors bg-slate-50 dark:bg-slate-800/40 backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <FileText className="w-9 h-9 text-blue-600 dark:text-blue-400 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-800 dark:text-[#F8FAFC] mb-1">
                Click to select a CSV file
              </p>
              <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                Required: sku, name, stock, unit_cost, price, lead_time_days
              </p>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              aria-label="Choose CSV inventory file"
              className="hidden"
              onChange={handleFileChange}
            />

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
              <span className="shrink mx-3 text-xs text-slate-500 dark:text-[#94A3B8]">or</span>
              <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
            </div>

            <button
              type="button"
              onClick={() => {
                onLoadSample();
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium shadow-lg shadow-blue-500/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Database className="w-4 h-4" />
              <span>Load 40 Realistic Sample SKUs</span>
            </button>
          </div>
        )}

        <div className="mt-4 text-xs text-slate-600 dark:text-[#94A3B8] bg-slate-50 dark:bg-slate-800/50 backdrop-blur-sm p-3 rounded-lg border border-slate-200 dark:border-white/10">
          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC] mb-1">Supported CSV Columns:</p>
          <code className="text-[11px] block text-slate-600 dark:text-[#94A3B8] overflow-x-auto whitespace-nowrap font-mono-tabular">
            sku,name,stock,unit_cost,price,lead_time_days,expiry_date,daily_sales,category,supplier,batch_no
          </code>
        </div>
      </div>
    </div>
  );
};
