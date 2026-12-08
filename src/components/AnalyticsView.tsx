import React, { useMemo, useState } from 'react';
import { BusinessType, InventorySummary, ItemStatus } from '../engine/types';
import { selectInventoryMetrics } from '../engine/inventoryEngine';
import { formatINR } from './KpiCards';
import { BarChart3, Clock, AlertTriangle, TrendingUp, PackageX, Layers, X } from 'lucide-react';

interface AnalyticsViewProps {
  summary: InventorySummary;
  businessType: BusinessType;
}

const STATUS_COLORS: Record<ItemStatus, string> = {
  Critical: '#E11D48',
  'Reorder Now': '#D97706',
  'Expiring Soon': '#EA580C',
  Overstock: '#4F46E5',
  'Dead Stock': '#9333EA',
  Healthy: '#16A34A',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ summary, businessType }) => {
  const metrics = selectInventoryMetrics(summary);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expiryHorizon, setExpiryHorizon] = useState<'all' | 'expired' | '30' | '60' | '90'>('all');

  const categories = useMemo(() => {
    const set = new Set(summary.items.map((i) => i.category));
    return ['All', ...Array.from(set).sort()];
  }, [summary.items]);

  const filteredItems = useMemo(() => {
    return summary.items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (expiryHorizon === 'expired') {
        return item.expiry_days_left !== null && item.expiry_days_left < 0;
      }
      if (expiryHorizon !== 'all') {
        const days = Number(expiryHorizon);
        return item.expiry_days_left !== null && item.expiry_days_left <= days;
      }
      return true;
    });
  }, [summary.items, categoryFilter, statusFilter, expiryHorizon]);

  // 1. Value distribution by category
  const categoryValueDist = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    for (const item of filteredItems) {
      const curr = map.get(item.category) || { value: 0, count: 0 };
      curr.value += item.inventory_value;
      curr.count += 1;
      map.set(item.category, curr);
    }
    const totalVal = Array.from(map.values()).reduce((s, c) => s + c.value, 0);
    return Array.from(map.entries())
      .map(([category, data]) => ({
        category,
        value: data.value,
        count: data.count,
        pct: totalVal > 0 ? (data.value / totalVal) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredItems]);

  // 2. ABC Breakdown
  const abcBreakdown = useMemo(() => {
    const groups = {
      A: { count: 0, stockValue: 0, annualValue: 0 },
      B: { count: 0, stockValue: 0, annualValue: 0 },
      C: { count: 0, stockValue: 0, annualValue: 0 },
    };
    for (const item of filteredItems) {
      groups[item.abc_class].count += 1;
      groups[item.abc_class].stockValue += item.inventory_value;
      groups[item.abc_class].annualValue += item.annual_consumption_value;
    }
    const totalAnnual = groups.A.annualValue + groups.B.annualValue + groups.C.annualValue;
    return (['A', 'B', 'C'] as const).map((cls) => ({
      cls,
      ...groups[cls],
      annualPct: totalAnnual > 0 ? (groups[cls].annualValue / totalAnnual) * 100 : 0,
    }));
  }, [filteredItems]);

  // 3. Status Distribution (for SVG donut chart)
  const statusDist = useMemo(() => {
    const statuses: ItemStatus[] = [
      'Critical',
      'Reorder Now',
      'Expiring Soon',
      'Overstock',
      'Dead Stock',
      'Healthy',
    ];
    const total = filteredItems.length;
    return statuses
      .map((status) => {
        const matching = filteredItems.filter((i) => i.status === status);
        const value = matching.reduce((s, i) => s + i.inventory_value, 0);
        return {
          status,
          count: matching.length,
          value,
          pct: total > 0 ? (matching.length / total) * 100 : 0,
          color: STATUS_COLORS[status],
        };
      })
      .filter((s) => s.count > 0 || total === 0);
  }, [filteredItems]);

  // 4. Fast-moving vs Slow-moving
  const fastMoving = useMemo(() => {
    return [...filteredItems]
      .filter((i) => i.avg_daily_demand > 0)
      .sort((a, b) => b.avg_daily_demand - a.avg_daily_demand)
      .slice(0, 6);
  }, [filteredItems]);

  const slowMoving = useMemo(() => {
    return [...filteredItems]
      .filter((i) => i.stock > 0 && (i.avg_daily_demand === 0 || i.days_of_stock_left > 30))
      .sort((a, b) => a.avg_daily_demand - b.avg_daily_demand || b.inventory_value - a.inventory_value)
      .slice(0, 6);
  }, [filteredItems]);

  // 5. Expiry Timeline Buckets
  const expiryBuckets = useMemo(() => {
    const buckets = [
      { label: 'Already Expired (< 0d)', color: 'bg-rose-600', count: 0, value: 0 },
      { label: 'Urgent (0 – 15 days)', color: 'bg-orange-600', count: 0, value: 0 },
      { label: 'Soon (16 – 30 days)', color: 'bg-amber-500', count: 0, value: 0 },
      { label: 'Watchlist (31 – 60 days)', color: 'bg-yellow-500', count: 0, value: 0 },
      { label: 'Safe (> 60 days)', color: 'bg-emerald-600', count: 0, value: 0 },
    ];
    for (const item of filteredItems) {
      if (item.expiry_days_left === null) continue;
      const d = item.expiry_days_left;
      const idx = d < 0 ? 0 : d <= 15 ? 1 : d <= 30 ? 2 : d <= 60 ? 3 : 4;
      buckets[idx].count += 1;
      buckets[idx].value += item.inventory_value;
    }
    return buckets;
  }, [filteredItems]);

  const approachingExpiryList = useMemo(() => {
    return filteredItems
      .filter((i) => i.expiry_days_left !== null && i.expiry_days_left <= 60)
      .sort((a, b) => (a.expiry_days_left ?? 999) - (b.expiry_days_left ?? 999))
      .slice(0, 8);
  }, [filteredItems]);

  // 6. Estimated Reorder Spending by Supplier
  const reorderSpendBySupplier = useMemo(() => {
    const map = new Map<string, { spend: number; criticalSpend: number; count: number }>();
    for (const item of filteredItems) {
      if (item.suggested_order_qty <= 0) continue;
      const curr = map.get(item.supplier) || { spend: 0, criticalSpend: 0, count: 0 };
      curr.spend += item.suggested_order_cost;
      if (item.status === 'Critical') curr.criticalSpend += item.suggested_order_cost;
      curr.count += 1;
      map.set(item.supplier, curr);
    }
    return Array.from(map.entries())
      .map(([supplier, d]) => ({ supplier, ...d }))
      .sort((a, b) => b.spend - a.spend);
  }, [filteredItems]);

  const totalFilteredReorderSpend = reorderSpendBySupplier.reduce((s, r) => s + r.spend, 0);

  // SVG Donut calculation
  const donutSegments = useMemo(() => {
    const totalCount = filteredItems.length;
    if (totalCount === 0) return [];
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return statusDist.map((seg) => {
      const length = (seg.count / totalCount) * circumference;
      const item = {
        ...seg,
        dasharray: `${length} ${circumference - length}`,
        dashoffset: -offset,
      };
      offset += length;
      return item;
    });
  }, [filteredItems.length, statusDist]);

  const hasFilters = categoryFilter !== 'All' || statusFilter !== 'All' || expiryHorizon !== 'all';

  if (metrics.totalSkus === 0) {
    return (
      <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 p-12 text-center">
        <BarChart3 className="w-10 h-10 text-slate-500 dark:text-[#94A3B8] mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
          No Analytics Available Yet
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#94A3B8] max-w-md mx-auto">
          Upload an inventory CSV or load the sample catalog to view category distribution, ABC Pareto breakdown, and expiry risk timelines.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Analytics Filter Bar */}
      <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-4 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Inventory Analytics & Risk Breakdown</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
            Computed dynamically from {filteredItems.length} of {metrics.totalSkus} active SKUs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter analytics by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {categories.map((c) => (
              <option key={c} value={c} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">
                Category: {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="All" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Status: All</option>
            <option value="Critical" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Critical</option>
            <option value="Reorder Now" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Reorder Now</option>
            <option value="Expiring Soon" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Expiring Soon</option>
            <option value="Overstock" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Overstock</option>
            <option value="Dead Stock" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Dead Stock</option>
            <option value="Healthy" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Healthy</option>
          </select>

          <select
            aria-label="Filter analytics by expiry window"
            value={expiryHorizon}
            onChange={(e) => setExpiryHorizon(e.target.value as any)}
            className="bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Expiry Window: All</option>
            <option value="expired" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Already Expired</option>
            <option value="30" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Expiring ≤ 30 days</option>
            <option value="60" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Expiring ≤ 60 days</option>
            <option value="90" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-[#F8FAFC]">Expiring ≤ 90 days</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setStatusFilter('All');
                setExpiryHorizon('all');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm text-slate-800 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10 hover:bg-slate-200/80 dark:hover:bg-slate-700/60 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 1: Category Value Distribution + Stock Status Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Inventory Value Distribution */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
            Inventory Value Distribution by Category
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
            Capital invested per product category (cost basis)
          </p>
          {categoryValueDist.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">No items match the current filter.</p>
          ) : (
            <div className="space-y-3">
              {categoryValueDist.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800 dark:text-[#F8FAFC]">
                      {cat.category} <span className="text-slate-500 dark:text-[#94A3B8]">({cat.count} SKUs)</span>
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {formatINR(cat.value)}{' '}
                      <span className="text-slate-500 dark:text-[#94A3B8] font-normal">({cat.pct.toFixed(1)}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800/60 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(2, cat.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stock Status Distribution Donut */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-1">
            Stock Status Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
            Breakdown of SKUs and inventory value by health status
          </p>
          {filteredItems.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">No items match the current filter.</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="relative w-36 h-36 shrink-0">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-label="Stock status donut chart">
                  <circle
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="18"
                    className="text-slate-200 dark:text-slate-800/80"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.status}
                      cx="70"
                      cy="70"
                      r="52"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.dasharray}
                      strokeDashoffset={seg.dashoffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">
                    {filteredItems.length}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">SKUs</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2">
                {statusDist.map((s) => (
                  <div key={s.status} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="font-medium text-slate-800 dark:text-[#F8FAFC]">{s.status}</span>
                    </div>
                    <div className="font-mono-tabular text-slate-500 dark:text-[#94A3B8]">
                      <strong className="text-slate-900 dark:text-[#F8FAFC]">{s.count}</strong> ({s.pct.toFixed(0)}%) · {formatINR(s.value)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: ABC Classification Breakdown + Estimated Reorder Spending */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ABC Breakdown */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40">
          <div className="flex items-center gap-2 mb-1">
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              ABC Classification Breakdown
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
            Pareto analysis by annual consumption value (Class A = top ~80% revenue drivers)
          </p>

          <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800/60 mb-4">
            {abcBreakdown.map((b) => (
              <div
                key={b.cls}
                title={`Class ${b.cls}: ${b.annualPct.toFixed(1)}%`}
                className={
                  b.cls === 'A' ? 'bg-rose-500' : b.cls === 'B' ? 'bg-amber-500' : 'bg-slate-400 dark:bg-slate-500'
                }
                style={{ width: `${b.annualPct}%` }}
              />
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {abcBreakdown.map((b) => (
              <div
                key={b.cls}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Class {b.cls}
                  </span>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-[#94A3B8]">{b.count} SKUs</span>
                </div>
                <div className="text-sm font-bold font-mono-tabular text-blue-600 dark:text-blue-400">
                  {b.annualPct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 font-mono-tabular">
                  Stock: {formatINR(b.stockValue)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Estimated Reorder Spending */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40">
          <div
            className="flex items-center justify-between mb-1"
            title="Sum of (Suggested Order Qty × Unit Cost) for all Critical and Reorder Now SKUs matching the active filter."
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              Estimated Reorder Spending
            </h3>
            <span className="text-sm font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
              Total: {formatINR(hasFilters ? totalFilteredReorderSpend : metrics.estimatedPoSpend)}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
            Projected replenishment outlay grouped by supplier
          </p>

          {reorderSpendBySupplier.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">
              No replenishment spending required for the filtered items.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {reorderSpendBySupplier.map((sup) => {
                const pct =
                  totalFilteredReorderSpend > 0
                    ? (sup.spend / totalFilteredReorderSpend) * 100
                    : 0;
                return (
                  <div key={sup.supplier} className="text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-slate-800 dark:text-[#F8FAFC] truncate pr-2">
                        {sup.supplier} <span className="text-slate-500 dark:text-[#94A3B8]">({sup.count} SKUs)</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-[#F8FAFC] shrink-0">
                        {formatINR(sup.spend)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800/60 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 dark:bg-amber-400 rounded-full"
                        style={{ width: `${Math.max(3, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Fast-Moving vs Slow-Moving + Approaching Expiry */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fast vs Slow Moving */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5 mb-3">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Fast-Moving Products (Highest Daily Demand)</span>
            </h3>
            {fastMoving.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">No active sales velocity items.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
                {fastMoving.map((i) => (
                  <div key={i.sku} className="py-2 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">{i.name}</span>
                      <span className="text-slate-500 dark:text-[#94A3B8] ml-1.5 font-mono-tabular">{i.sku}</span>
                    </div>
                    <div className="font-mono-tabular shrink-0 text-right">
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {i.avg_daily_demand}/day
                      </strong>{' '}
                      <span className="text-slate-500 dark:text-[#94A3B8]">· {i.stock} in stock</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/10">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5 mb-3">
              <PackageX className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Slow-Moving & Dead Stock Capital</span>
            </h3>
            {slowMoving.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">No slow-moving or dead stock detected.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
                {slowMoving.map((i) => (
                  <div key={i.sku} className="py-2 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">{i.name}</span>
                      <span className="text-slate-500 dark:text-[#94A3B8] ml-1.5">{i.status}</span>
                    </div>
                    <div className="font-mono-tabular shrink-0 text-right">
                      <strong className="text-purple-600 dark:text-purple-300">
                        {formatINR(i.inventory_value)}
                      </strong>{' '}
                      <span className="text-slate-500 dark:text-[#94A3B8]">· {i.avg_daily_demand}/day</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Products Approaching Expiry */}
        <div className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Products Approaching Expiry</span>
            </h3>
            {businessType === 'pharmacy' && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Pharmacy Priority View
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mb-4">
            Shelf-life distribution across dated items (expired items must never be sold)
          </p>

          <div className="space-y-2 mb-5">
            {expiryBuckets.map((b) => (
              <div key={b.label} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-sm ${b.color}`} />
                  <span className="text-slate-600 dark:text-[#94A3B8]">{b.label}</span>
                </div>
                <div className="font-mono-tabular text-slate-900 dark:text-[#F8FAFC]">
                  <strong>{b.count}</strong> SKUs · {formatINR(b.value)}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/10">
            <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] mb-2">
              Nearest Expiry Batches (≤ 60 days)
            </div>
            {approachingExpiryList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">No items expiring within 60 days.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs max-h-44 overflow-y-auto">
                {approachingExpiryList.map((i) => (
                  <div key={i.sku} className="py-2 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">{i.name}</span>
                      {i.batch_no && (
                        <span className="text-slate-500 dark:text-[#94A3B8] ml-1.5 font-mono-tabular">
                          Batch {i.batch_no}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular shrink-0 flex items-center gap-2">
                      {i.is_expired ? (
                        <span className="text-rose-600 dark:text-rose-400 font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Expired
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {i.expiry_days_left}d left
                        </span>
                      )}
                      <span className="text-slate-500 dark:text-[#94A3B8]">({formatINR(i.inventory_value)})</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalyticsView;
