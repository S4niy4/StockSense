import React, { useState, useMemo, useEffect } from 'react';
import { BusinessType, ItemStatus, ProcessedInventoryItem } from '../engine/types';
import { formatINR } from './KpiCards';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Clock,
  TrendingUp,
  PackageX,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
  Upload,
  Database,
  ShoppingCart,
} from 'lucide-react';

interface InventoryTableProps {
  items: ProcessedInventoryItem[];
  totalUnfilteredCount: number;
  businessType: BusinessType;
  pharmacyExpiryWindowDays: number;
  isSimulated: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedStatuses: ItemStatus[];
  onSelectedStatusesChange: (statuses: ItemStatus[]) => void;
  lowStockOnly: boolean;
  onLowStockOnlyChange: (val: boolean) => void;
  expiringOnly: boolean;
  onExpiringOnlyChange: (val: boolean) => void;
  onClearFilters: () => void;
  onOpenPurchaseOrders: () => void;
  onOpenUpload: () => void;
  onLoadSample: () => void;
}

const ALL_STATUSES: ItemStatus[] = [
  'Critical',
  'Reorder Now',
  'Expiring Soon',
  'Overstock',
  'Dead Stock',
  'Healthy',
];

type SortField =
  | 'name'
  | 'stock'
  | 'avg_daily_demand'
  | 'days_of_stock_left'
  | 'reorder_point'
  | 'suggested_order_qty'
  | 'unit_cost'
  | 'inventory_value'
  | 'expiry_days_left'
  | 'status';

export const InventoryTable: React.FC<InventoryTableProps> = ({
  items,
  totalUnfilteredCount,
  businessType,
  pharmacyExpiryWindowDays,
  isSimulated,
  searchQuery,
  onSearchChange,
  selectedStatuses,
  onSelectedStatusesChange,
  lowStockOnly,
  onLowStockOnlyChange,
  expiringOnly,
  onExpiringOnlyChange,
  onClearFilters,
  onOpenPurchaseOrders,
  onOpenUpload,
  onLoadSample,
}) => {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortField, setSortField] = useState<SortField>(
    businessType === 'pharmacy' ? 'expiry_days_left' : 'name'
  );
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // When switching to Pharmacy mode, prioritize expiring inventory automatically
  useEffect(() => {
    if (businessType === 'pharmacy') {
      setSortField('expiry_days_left');
      setSortDirection('asc');
    }
  }, [businessType]);

  const categories = useMemo(() => {
    const cats = new Set(items.map((i) => i.category));
    return ['All', ...Array.from(cats).sort()];
  }, [items]);

  const toggleStatus = (status: ItemStatus) => {
    if (selectedStatuses.includes(status)) {
      onSelectedStatusesChange(selectedStatuses.filter((s) => s !== status));
    } else {
      onSelectedStatusesChange([...selectedStatuses, status]);
    }
    setPage(1);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const expiryThreshold = businessType === 'pharmacy' ? pharmacyExpiryWindowDays : 30;

    return items.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        (item.batch_no && item.batch_no.toLowerCase().includes(q));

      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;

      const matchesStatuses =
        selectedStatuses.length === 0 || selectedStatuses.includes(item.status);

      const matchesLowStock =
        !lowStockOnly || item.status === 'Critical' || item.status === 'Reorder Now';

      const matchesExpiring =
        !expiringOnly ||
        (item.expiry_days_left !== null && item.expiry_days_left <= expiryThreshold);

      return (
        matchesSearch &&
        matchesCategory &&
        matchesStatuses &&
        matchesLowStock &&
        matchesExpiring
      );
    });
  }, [
    items,
    searchQuery,
    selectedCategory,
    selectedStatuses,
    lowStockOnly,
    expiringOnly,
    businessType,
    pharmacyExpiryWindowDays,
  ]);

  const sortedItems = useMemo(() => {
    return [...filteredItems].sort((a, b) => {
      let aVal: string | number;
      let bVal: string | number;

      if (sortField === 'expiry_days_left') {
        aVal = a.expiry_days_left ?? 999999;
        bVal = b.expiry_days_left ?? 999999;
      } else {
        aVal = a[sortField];
        bVal = b[sortField];
      }

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        const cmp = aVal.toLowerCase().localeCompare(bVal.toLowerCase());
        return sortDirection === 'asc' ? cmp : -cmp;
      }

      const numA = Number(aVal);
      const numB = Number(bVal);
      if (numA < numB) return sortDirection === 'asc' ? -1 : 1;
      if (numA > numB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredItems, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedItems.slice(start, start + pageSize);
  }, [sortedItems, currentPage, pageSize]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'All' ||
    selectedStatuses.length > 0 ||
    lowStockOnly ||
    expiringOnly;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const SortIndicator = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
    );
  };

  const getStatusBadge = (item: ProcessedInventoryItem) => {
    if (item.is_expired) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/25 whitespace-nowrap">
          <AlertTriangle className="w-3 h-3" /> Expired
        </span>
      );
    }
    switch (item.status) {
      case 'Critical':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/25 whitespace-nowrap">
            <AlertTriangle className="w-3 h-3" /> Critical
          </span>
        );
      case 'Reorder Now':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/25 whitespace-nowrap">
            <TrendingUp className="w-3 h-3" /> Reorder Now
          </span>
        );
      case 'Expiring Soon':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/25 whitespace-nowrap">
            <Clock className="w-3 h-3" /> Expiring Soon
          </span>
        );
      case 'Dead Stock':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-400/25 whitespace-nowrap">
            <PackageX className="w-3 h-3" /> Dead Stock
          </span>
        );
      case 'Overstock':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-400/25 whitespace-nowrap">
            Overstock
          </span>
        );
      case 'Healthy':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/25 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3" /> Healthy
          </span>
        );
    }
  };

  if (totalUnfilteredCount === 0) {
    return (
      <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 p-12 text-center">
        <PackageX className="w-10 h-10 text-slate-400 dark:text-[#94A3B8] mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
          No Inventory Data Loaded
        </h3>
        <p className="text-sm text-slate-500 dark:text-[#94A3B8] max-w-md mx-auto mb-6">
          Upload your store CSV file or load the 40-item Indian kirana and pharmacy sample catalog to start generating reorder decisions.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition-colors shadow-lg shadow-blue-500/25"
          >
            <Upload className="w-4 h-4" />
            <span>Upload CSV</span>
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800/50 backdrop-blur-sm hover:bg-slate-200/80 dark:hover:bg-slate-800/80 text-slate-800 dark:text-[#F8FAFC] rounded-lg text-sm font-medium border border-slate-200 dark:border-white/10 transition-colors"
          >
            <Database className="w-4 h-4" />
            <span>Load Sample Data</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 overflow-hidden">
      {/* Toolbar Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400 dark:text-[#94A3B8]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter table by SKU or product name"
                placeholder="Search SKU, product, supplier, or batch..."
                className="w-full pl-9 pr-4 py-2 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg text-sm text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                onLowStockOnlyChange(!lowStockOnly);
                setPage(1);
              }}
              aria-pressed={lowStockOnly}
              className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                lowStockOnly
                  ? 'bg-rose-50 dark:bg-rose-500/20 backdrop-blur-sm border-rose-300 dark:border-rose-400/40 text-rose-700 dark:text-rose-200'
                  : 'bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
              }`}
            >
              Low Stock Only
            </button>

            <button
              type="button"
              onClick={() => {
                onExpiringOnlyChange(!expiringOnly);
                setPage(1);
              }}
              aria-pressed={expiringOnly}
              className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                expiringOnly
                  ? 'bg-amber-50 dark:bg-amber-500/20 backdrop-blur-sm border-amber-300 dark:border-amber-400/40 text-amber-700 dark:text-amber-200'
                  : 'bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
              }`}
            >
              Expiring Products
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  onClearFilters();
                  setPage(1);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-[#F8FAFC] bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm hover:bg-slate-200/80 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPurchaseOrders}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 shadow-lg shadow-blue-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Generate Purchase Order</span>
            </button>
          </div>
        </div>

        {/* Multi-status filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by multiple statuses">
            <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8] mr-1">
              Status Filter:
            </span>
            {ALL_STATUSES.map((st) => {
              const active = selectedStatuses.includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleStatus(st)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-500 dark:border-blue-400/50 shadow-sm shadow-blue-500/25'
                      : 'bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm text-slate-600 dark:text-[#94A3B8] border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
          {isSimulated && (
            <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 px-2.5 py-1 rounded border border-blue-200 dark:border-blue-400/30">
              Showing Simulated Demand / Lead Time Values
            </span>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/40 text-slate-600 dark:text-[#94A3B8] text-xs font-semibold border-b border-slate-200 dark:border-white/10">
              <th className="py-3 px-4 min-w-[220px]">
                <button
                  type="button"
                  onClick={() => handleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>SKU & Product</span>
                  <SortIndicator field="name" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[76px]">
                <button
                  type="button"
                  onClick={() => handleSort('stock')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Stock</span>
                  <SortIndicator field="stock" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[110px]">
                <button
                  type="button"
                  onClick={() => handleSort('avg_daily_demand')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>{isSimulated ? 'Sim Demand/d' : 'Avg Demand/d'}</span>
                  <SortIndicator field="avg_daily_demand" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[84px]">
                <button
                  type="button"
                  onClick={() => handleSort('days_of_stock_left')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Days Left</span>
                  <SortIndicator field="days_of_stock_left" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[92px]">
                <button
                  type="button"
                  onClick={() => handleSort('reorder_point')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>{isSimulated ? 'Sim ROP' : 'Reorder Pt'}</span>
                  <SortIndicator field="reorder_point" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[110px]">
                <button
                  type="button"
                  onClick={() => handleSort('suggested_order_qty')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Suggested Qty</span>
                  <SortIndicator field="suggested_order_qty" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[88px]">
                <button
                  type="button"
                  onClick={() => handleSort('unit_cost')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Unit Cost</span>
                  <SortIndicator field="unit_cost" />
                </button>
              </th>
              <th className="py-3 px-3 text-right min-w-[96px]">
                <button
                  type="button"
                  onClick={() => handleSort('inventory_value')}
                  className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Inv. Value</span>
                  <SortIndicator field="inventory_value" />
                </button>
              </th>
              <th className="py-3 px-3 min-w-[115px]">
                <button
                  type="button"
                  onClick={() => handleSort('expiry_days_left')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Expiry</span>
                  <SortIndicator field="expiry_days_left" />
                </button>
              </th>
              <th className="py-3 px-3 min-w-[125px]">
                <button
                  type="button"
                  onClick={() => handleSort('status')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC] whitespace-nowrap"
                >
                  <span>Status</span>
                  <SortIndicator field="status" />
                </button>
              </th>
              <th className="py-3 px-4 min-w-[260px]">Recommendation Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-white/10 text-sm">
            {paginatedItems.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-12 text-center text-slate-500 dark:text-[#94A3B8]">
                  <p className="mb-3">No inventory items match the selected filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      onClearFilters();
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Clear all filters
                  </button>
                </td>
              </tr>
            ) : (
              paginatedItems.map((item) => {
                const expiryHighlight =
                  item.is_expired ||
                  (item.expiry_days_left !== null &&
                    item.expiry_days_left <= (businessType === 'pharmacy' ? pharmacyExpiryWindowDays : 30));

                return (
                  <tr
                    key={item.sku}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                      businessType === 'pharmacy' && expiryHighlight
                        ? 'bg-amber-50/50 dark:bg-amber-950/15'
                        : ''
                    }`}
                  >
                    <td className="py-3 px-4 min-w-[220px] max-w-[260px]">
                      <div
                        className="font-semibold text-slate-900 dark:text-[#F8FAFC] leading-snug truncate"
                        title={item.name}
                      >
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span className="font-mono-tabular">{item.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>ABC {item.abc_class}</span>
                        {item.batch_no && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                              Batch {item.batch_no}
                            </span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-semibold font-mono-tabular text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                      {item.stock}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {item.avg_daily_demand}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {item.days_of_stock_left >= 999 ? '∞' : `${item.days_of_stock_left}d`}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {item.reorder_point}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                      {item.suggested_order_qty > 0 ? (
                        <div>
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            +{item.suggested_order_qty}
                          </span>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {formatINR(item.suggested_order_cost)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-500 dark:text-[#94A3B8]">—</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatINR(item.unit_cost)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-tabular font-medium text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                      {formatINR(item.inventory_value)}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {item.expiry_date ? (
                        <div className="text-xs font-mono-tabular">
                          <div
                            className={
                              item.is_expired
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : expiryHighlight
                                ? 'font-semibold text-amber-600 dark:text-amber-400'
                                : 'text-slate-700 dark:text-slate-200'
                            }
                          >
                            {item.expiry_date}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.is_expired
                              ? `Expired ${Math.abs(item.expiry_days_left ?? 0)}d ago`
                              : `${item.expiry_days_left}d left`}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500 dark:text-[#94A3B8]">Non-perishable</span>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">{getStatusBadge(item)}</td>

                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed min-w-[260px] max-w-[320px]">
                      <div className="line-clamp-2" title={item.recommendation_why}>
                        {item.recommendation_why}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-[#94A3B8]">
        <div className="flex items-center gap-3">
          <span className="tabular-nums">
            Showing {sortedItems.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–
            {Math.min(currentPage * pageSize, sortedItems.length)} of {sortedItems.length} SKUs
          </span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="bg-white dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded px-2 py-1 text-xs text-slate-900 dark:text-[#F8FAFC]"
          >
            <option value={10} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">10 / page</option>
            <option value={20} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">20 / page</option>
            <option value={50} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">50 / page</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className="p-1.5 rounded bg-white dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F8FAFC] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800/80"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2.5 font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            aria-label="Next page"
            className="p-1.5 rounded bg-white dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F8FAFC] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800/80"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
