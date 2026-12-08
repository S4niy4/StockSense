import React from 'react';
import { BusinessType, InventorySummary, ItemStatus } from '../engine/types';
import { selectInventoryMetrics } from '../engine/inventoryEngine';
import {
  Boxes,
  IndianRupee,
  RefreshCw,
  AlertOctagon,
  Archive,
  Clock,
} from 'lucide-react';

interface KpiCardsProps {
  summary: InventorySummary;
  businessType: BusinessType;
  selectedStatuses: ItemStatus[];
  onCardSelect: (filterType: 'All' | ItemStatus) => void;
}

export const formatINR = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val);

export const KpiCards: React.FC<KpiCardsProps> = React.memo(({
  summary,
  businessType,
  selectedStatuses,
  onCardSelect,
}) => {
  const metrics = selectInventoryMetrics(summary);
  const total = metrics.totalSkus;
  const pct = (count: number) => (total > 0 ? `${Math.round((count / total) * 100)}% of SKUs` : '0% of SKUs');

  const cards: {
    id: 'All' | ItemStatus;
    title: string;
    value: string;
    context: string;
    secondary: string;
    secondaryTitle?: string;
    icon: React.ComponentType<{ className?: string }>;
    accentText: string;
    iconBg: string;
    highlightBorder?: boolean;
  }[] = [
    {
      id: 'All',
      title: 'Total SKUs',
      value: metrics.totalSkus.toLocaleString('en-IN'),
      context: `${metrics.classACount} Class A high-value items`,
      secondary: 'View complete catalog',
      icon: Boxes,
      accentText: 'text-slate-900 dark:text-[#F8FAFC]',
      iconBg: 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10',
    },
    {
      id: 'All',
      title: 'Total Inventory Value',
      value: formatINR(metrics.totalInventoryValue),
      context:
        total > 0
          ? `Avg ${formatINR(metrics.totalInventoryValue / total)} per SKU`
          : 'No active stock',
      secondary: 'Cost basis valuation',
      icon: IndianRupee,
      accentText: 'text-emerald-600 dark:text-emerald-400',
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/20',
    },
    {
      id: 'Reorder Now',
      title: 'Items Requiring Reorder',
      value: metrics.reorderCount.toLocaleString('en-IN'),
      context: `${pct(metrics.reorderCount)} · Below reorder point`,
      secondary: `Est. PO ${formatINR(metrics.estimatedPoSpend)}`,
      secondaryTitle:
        'Calculated as sum of (Suggested Order Qty × Unit Cost) across all Critical and Reorder Now SKUs targeting 30 days cover.',
      icon: RefreshCw,
      accentText: 'text-amber-600 dark:text-amber-400',
      iconBg: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-400/20',
    },
    {
      id: 'Critical',
      title: 'Critical Stock Items',
      value: metrics.criticalCount.toLocaleString('en-IN'),
      context: `${pct(metrics.criticalCount)} · ${metrics.stockoutCount} out of stock`,
      secondary: 'Immediate replenishment',
      icon: AlertOctagon,
      accentText: 'text-rose-600 dark:text-rose-400',
      iconBg: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-400/20',
    },
    {
      id: 'Overstock',
      title: 'Overstock Items',
      value: metrics.overstockCount.toLocaleString('en-IN'),
      context: `${pct(metrics.overstockCount)} · Exceeds 3x ROP`,
      secondary: `${formatINR(metrics.overstockValue)} tied up`,
      icon: Archive,
      accentText: 'text-blue-600 dark:text-blue-400',
      iconBg: 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-400/20',
    },
    {
      id: 'Expiring Soon',
      title: 'Items Expiring Soon',
      value: metrics.expiryRiskCount.toLocaleString('en-IN'),
      context: `${pct(metrics.expiryRiskCount)} · ${metrics.expiredCount} expired`,
      secondary: `${formatINR(metrics.expiryRiskValue)} at risk`,
      icon: Clock,
      accentText: 'text-amber-600 dark:text-amber-400',
      iconBg: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-400/20',
      highlightBorder: businessType === 'pharmacy' && metrics.expiryRiskCount > 0,
    },
  ];

  return (
    <section aria-label="Key Inventory Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        const isSelected =
          card.id === 'All'
            ? selectedStatuses.length === 0 && idx === 0
            : selectedStatuses.includes(card.id);

        return (
          <button
            key={card.title}
            type="button"
            onClick={() => onCardSelect(card.id)}
            aria-pressed={isSelected}
            className={`group text-left bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-4 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              isSelected
                ? 'ring-2 ring-blue-500/80 border-blue-400/60 dark:border-blue-400/40'
                : card.highlightBorder
                ? 'border-amber-300 dark:border-amber-400/40 hover:border-amber-400 dark:hover:border-amber-300/50'
                : 'hover:bg-white dark:hover:bg-slate-900/75 hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-600 dark:text-[#94A3B8] leading-snug">
                {card.title}
              </span>
              <span className={`p-2 rounded-lg shrink-0 ${card.iconBg}`}>
                <Icon className="w-4 h-4" />
              </span>
            </div>
            <div className={`text-2xl font-bold tracking-tight tabular-nums mb-1.5 ${card.accentText}`}>
              {card.value}
            </div>
            <div className="text-xs text-slate-600 dark:text-[#94A3B8] truncate">{card.context}</div>
            <div
              title={card.secondaryTitle}
              className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate tabular-nums"
            >
              {card.secondary}
            </div>
          </button>
        );
      })}
    </section>
  );
});
