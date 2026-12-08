import React, { useState, useMemo, useEffect } from 'react';
import { InventorySummary, PurchaseOrderLine } from '../engine/types';
import { buildPurchaseOrder } from '../engine/inventoryEngine';
import { formatINR } from './KpiCards';
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  Download,
  RefreshCw,
  CheckCircle2,
  FileCheck2,
  Building2,
  Info,
  X,
} from 'lucide-react';

interface PurchaseOrdersViewProps {
  summary: InventorySummary;
  isSimulated: boolean;
}

interface GeneratedDocument {
  poNumber: string;
  generatedAt: string;
  lines: PurchaseOrderLine[];
  totalCost: number;
}

export const PurchaseOrdersView: React.FC<PurchaseOrdersViewProps> = ({ summary, isSimulated }) => {
  const recommendedPO = useMemo(() => buildPurchaseOrder(summary.items), [summary.items]);

  const [draftLines, setDraftLines] = useState<PurchaseOrderLine[]>(recommendedPO.itemsToOrder);
  const [groupBySupplier, setGroupBySupplier] = useState(true);
  const [addSkuSelection, setAddSkuSelection] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [generatedDoc, setGeneratedDoc] = useState<GeneratedDocument | null>(null);

  // Sync draft lines automatically when underlying inventory items change
  useEffect(() => {
    setDraftLines(recommendedPO.itemsToOrder);
  }, [recommendedPO.itemsToOrder]);

  useEffect(() => {
    if (!showConfirmModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowConfirmModal(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showConfirmModal]);

  const availableToAdd = useMemo(() => {
    const inDraft = new Set(draftLines.map((l) => l.sku));
    return summary.items.filter((i) => !inDraft.has(i.sku) && !i.is_expired);
  }, [summary.items, draftLines]);

  const groupedDraft = useMemo(() => {
    const map = new Map<string, PurchaseOrderLine[]>();
    for (const line of draftLines) {
      const sup = line.supplier || 'General Distributor';
      const arr = map.get(sup) || [];
      arr.push(line);
      map.set(sup, arr);
    }
    return Array.from(map.entries())
      .map(([supplier, items]) => ({
        supplier,
        items,
        subtotal: items.reduce((s, i) => s + i.totalCost, 0),
      }))
      .sort((a, b) => b.subtotal - a.subtotal);
  }, [draftLines]);

  const totalCost = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.totalCost, 0),
    [draftLines]
  );

  const totalUnits = useMemo(
    () => draftLines.reduce((sum, l) => sum + l.qty, 0),
    [draftLines]
  );

  const updateQty = (sku: string, newQty: number) => {
    const cleanQty = Math.max(1, Math.floor(Number.isFinite(newQty) ? newQty : 1));
    setDraftLines((prev) =>
      prev.map((line) =>
        line.sku === sku
          ? { ...line, qty: cleanQty, totalCost: Number((cleanQty * line.unitCost).toFixed(2)) }
          : line
      )
    );
  };

  const removeLine = (sku: string) => {
    setDraftLines((prev) => prev.filter((l) => l.sku !== sku));
  };

  const handleAddSku = () => {
    if (!addSkuSelection) return;
    const item = summary.items.find((i) => i.sku === addSkuSelection);
    if (!item) return;
    const qty = item.optimal_order_quantity > 0 ? item.optimal_order_quantity : 10;
    const newLine: PurchaseOrderLine = {
      sku: item.sku,
      name: item.name,
      supplier: item.supplier || 'General Distributor',
      category: item.category,
      status: item.status,
      qty,
      unitCost: item.unit_cost,
      totalCost: Number((qty * item.unit_cost).toFixed(2)),
    };
    setDraftLines((prev) => [...prev, newLine]);
    setAddSkuSelection('');
  };

  const downloadCsv = (lines: PurchaseOrderLine[], filenameSuffix: string, poNumber?: string) => {
    const escape = (val: unknown) => {
      const s = String(val ?? '');
      return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = poNumber
      ? `PO Reference,Supplier,SKU,Product Name,Category,Status,Order Qty,Unit Cost (INR),Line Total (INR)\n`
      : `Supplier,SKU,Product Name,Category,Status,Order Qty,Unit Cost (INR),Line Total (INR)\n`;

    const body = lines
      .map((l) =>
        (poNumber
          ? [poNumber, l.supplier, l.sku, l.name, l.category, l.status, l.qty, l.unitCost, l.totalCost]
          : [l.supplier, l.sku, l.name, l.category, l.status, l.qty, l.unitCost, l.totalCost]
        )
          .map(escape)
          .join(',')
      )
      .join('\n');

    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stocksense_po_${filenameSuffix}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmGenerate = () => {
    const now = new Date();
    const dateStamp = now.toISOString().split('T')[0].replace(/-/g, '');
    const seq = String(Math.floor(100 + Math.random() * 900));
    const poNumber = `PO-${dateStamp}-${seq}`;

    const doc: GeneratedDocument = {
      poNumber,
      generatedAt: now.toLocaleString('en-IN'),
      lines: [...draftLines],
      totalCost,
    };
    setGeneratedDoc(doc);
    setShowConfirmModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Bar */}
      <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
              Purchase Order Builder
            </h2>
            {isSimulated && (
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-400/25">
                Using Simulated Demand
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            Auto-populated from Critical and Reorder Now recommendations. Adjust quantities, group by supplier, and generate a PO document CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setGroupBySupplier(!groupBySupplier)}
            aria-pressed={groupBySupplier}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-700/60 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{groupBySupplier ? 'Grouped by Supplier' : 'Flat List View'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDraftLines(recommendedPO.itemsToOrder)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-700/60 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500 dark:text-[#94A3B8]" />
            <span>Reset to Recommended</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            disabled={draftLines.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white shadow-lg shadow-blue-500/25 transition-colors"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Review & Generate PO</span>
          </button>
        </div>
      </div>

      {/* Document Notice */}
      <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#94A3B8]">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>
          StockSense generates downloadable purchase order documents for your internal records and manual sharing. Orders are never sent automatically to suppliers.
        </span>
      </div>

      {/* Generated Finalized Document Card */}
      {generatedDoc && (
        <div className="bg-emerald-50 dark:bg-emerald-500/15 backdrop-blur-md border border-emerald-200 dark:border-emerald-400/25 dark:border-t-emerald-300/30 shadow-sm dark:shadow-xl dark:shadow-black/40 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-emerald-950 dark:text-[#F8FAFC]">
                  Purchase Order Document Ready: <span className="font-mono-tabular text-emerald-700 dark:text-emerald-300">{generatedDoc.poNumber}</span>
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-200/90 mt-0.5">
                  Generated on {generatedDoc.generatedAt} · {generatedDoc.lines.length} SKUs · Total{' '}
                  <strong className="font-mono-tabular text-emerald-950 dark:text-[#F8FAFC]">{formatINR(generatedDoc.totalCost)}</strong> · Document only (not transmitted to suppliers)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadCsv(generatedDoc.lines, generatedDoc.poNumber, generatedDoc.poNumber)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-500/20 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Final PO CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setGeneratedDoc(null)}
                aria-label="Dismiss generated document"
                className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Totals Strip & Add Item */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-4 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Draft Summary</div>
            <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-[#F8FAFC] mt-0.5">
              {draftLines.length} SKUs · {totalUnits.toLocaleString('en-IN')} units
            </div>
          </div>
          <div
            className="text-right"
            title="Calculated as sum of (Order Qty × Unit Cost) across all SKUs in the purchase order draft (defaults to Suggested Order Qty for Critical and Reorder Now items)."
          >
            <div className="text-xs text-slate-600 dark:text-[#94A3B8] inline-flex items-center justify-end gap-1">
              <span>Estimated Total</span>
              <Info className="w-3 h-3 text-slate-500 dark:text-[#94A3B8]" aria-hidden="true" />
            </div>
            <div className="text-xl font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatINR(totalCost)}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-4 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            aria-label="Select product to add to purchase order"
            value={addSkuSelection}
            onChange={(e) => setAddSkuSelection(e.target.value)}
            className="flex-1 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Add another product from catalog...</option>
            {availableToAdd.map((item) => (
              <option key={item.sku} value={item.sku} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">
                {item.name} ({item.sku}) — Stock: {item.stock} · Cost: {formatINR(item.unit_cost)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddSku}
            disabled={!addSkuSelection}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-800/80 hover:bg-slate-800 dark:hover:bg-slate-700/80 border border-slate-900 dark:border-white/15 text-white dark:text-[#F8FAFC] disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add to Draft</span>
          </button>
        </div>
      </div>

      {/* Empty Draft State */}
      {draftLines.length === 0 ? (
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 p-12 text-center">
          <ShoppingCart className="w-10 h-10 text-slate-400 dark:text-[#94A3B8] mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
            No Items in Purchase Order Draft
          </h3>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8] max-w-md mx-auto mb-5">
            Either all stock levels are currently healthy, or all draft lines were removed. You can add SKUs manually above or restore recommended reorder items.
          </p>
          <button
            type="button"
            onClick={() => setDraftLines(recommendedPO.itemsToOrder)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium shadow-lg shadow-blue-500/25 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Load Recommended Items ({recommendedPO.itemsToOrder.length})</span>
          </button>
        </div>
      ) : groupBySupplier ? (
        /* Grouped by Supplier */
        <div className="space-y-4">
          {groupedDraft.map((group) => (
            <div
              key={group.supplier}
              className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">
                    {group.supplier}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    · {group.items.length} item(s)
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">
                    Subtotal: {formatINR(group.subtotal)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(group.items, group.supplier.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Supplier CSV</span>
                  </button>
                </div>
              </div>

              <PoTable
                lines={group.items}
                showSupplier={false}
                onUpdateQty={updateQty}
                onRemove={removeLine}
              />
            </div>
          ))}
        </div>
      ) : (
        /* Flat Line-Item View */
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 overflow-hidden">
          <PoTable
            lines={draftLines}
            showSupplier={true}
            onUpdateQty={updateQty}
            onRemove={removeLine}
          />
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 bg-slate-950/50 dark:bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-confirm-title"
        >
          <div className="bg-white/95 dark:bg-slate-900/80 backdrop-blur-md rounded-xl shadow-2xl dark:shadow-black/60 border border-slate-200 dark:border-white/10 dark:border-t-white/20 max-w-md w-full p-6">
            <h3 id="po-confirm-title" className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] mb-2">
              Confirm Purchase Order Document
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
              Review the summary below before generating your purchase order document.
            </p>

            <div className="bg-slate-50 dark:bg-slate-800/50 backdrop-blur-sm rounded-lg p-4 border border-slate-200 dark:border-white/10 space-y-2 text-sm mb-4">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Suppliers Covered</span>
                <span className="font-semibold font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">{groupedDraft.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Line Items / Total Units</span>
                <span className="font-semibold font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">
                  {draftLines.length} SKUs / {totalUnits} units
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Estimated Order Value</span>
                <span className="font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
                  {formatINR(totalCost)}
                </span>
              </div>
            </div>

            <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/25 rounded-lg p-3 mb-5">
              Note: Confirming creates a downloadable purchase order document (CSV) for your records. StockSense does not send orders directly to suppliers.
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800/50 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-slate-700/60 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmGenerate}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/25 transition-colors"
              >
                Generate Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface PoTableProps {
  lines: PurchaseOrderLine[];
  showSupplier: boolean;
  onUpdateQty: (sku: string, qty: number) => void;
  onRemove: (sku: string) => void;
}

const PoTable: React.FC<PoTableProps> = ({ lines, showSupplier, onUpdateQty, onRemove }) => {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-left border-collapse text-sm">
        <thead>
          <tr className="bg-slate-50/90 dark:bg-slate-800/40 text-xs font-semibold text-slate-600 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
            <th className="py-2.5 px-4 min-w-[200px]">SKU & Product</th>
            {showSupplier && <th className="py-2.5 px-3 min-w-[140px]">Supplier</th>}
            <th className="py-2.5 px-3 min-w-[105px] whitespace-nowrap">Urgency</th>
            <th className="py-2.5 px-3 text-center min-w-[130px] whitespace-nowrap">Order Qty</th>
            <th className="py-2.5 px-3 text-right min-w-[88px] whitespace-nowrap">Unit Cost</th>
            <th className="py-2.5 px-3 text-right min-w-[96px] whitespace-nowrap">Line Total</th>
            <th className="py-2.5 px-4 text-right min-w-[72px] whitespace-nowrap">Remove</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-white/10">
          {lines.map((line) => (
            <tr key={line.sku} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
              <td className="py-3 px-4 min-w-[200px] max-w-[260px]">
                <div className="font-semibold text-slate-900 dark:text-[#F8FAFC] truncate" title={line.name}>
                  {line.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] font-mono-tabular truncate">
                  {line.sku} · {line.category}
                </div>
              </td>
              {showSupplier && (
                <td className="py-3 px-3 text-xs text-slate-600 dark:text-[#94A3B8] min-w-[140px] max-w-[180px]">
                  <div className="truncate" title={line.supplier}>
                    {line.supplier}
                  </div>
                </td>
              )}
              <td className="py-3 px-3 whitespace-nowrap">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                    line.status === 'Critical'
                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/25'
                      : line.status === 'Reorder Now'
                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/25'
                      : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-[#94A3B8] border border-slate-200 dark:border-white/10'
                  }`}
                >
                  {line.status}
                </span>
              </td>
              <td className="py-3 px-3 whitespace-nowrap">
                <div className="flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label={`Decrease quantity for ${line.name}`}
                    onClick={() => onUpdateQty(line.sku, line.qty - 1)}
                    className="p-1 rounded border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800/50 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-slate-700/60"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    aria-label={`Quantity for ${line.name}`}
                    value={line.qty}
                    onChange={(e) => onUpdateQty(line.sku, Number(e.target.value))}
                    className="w-16 text-center py-1 px-1.5 bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-white/10 rounded font-mono-tabular text-sm text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${line.name}`}
                    onClick={() => onUpdateQty(line.sku, line.qty + 1)}
                    className="p-1 rounded border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800/50 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-slate-700/60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
              <td className="py-3 px-3 text-right font-mono-tabular text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                {formatINR(line.unitCost)}
              </td>
              <td className="py-3 px-3 text-right font-mono-tabular font-bold text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                {formatINR(line.totalCost)}
              </td>
              <td className="py-3 px-4 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onRemove(line.sku)}
                  aria-label={`Remove ${line.name} from purchase order`}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
