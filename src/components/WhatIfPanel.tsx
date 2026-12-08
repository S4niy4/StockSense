import React, { useMemo, useState, useEffect, useRef } from 'react';
import { InventorySummary, WhatIfParams } from '../engine/types';
import { selectInventoryMetrics } from '../engine/inventoryEngine';
import { formatINR } from './KpiCards';
import { Sliders, RotateCcw, TrendingUp, Clock, Shield, ArrowRight } from 'lucide-react';

interface WhatIfPanelProps {
  whatIf: WhatIfParams;
  baselineSummary: InventorySummary;
  simulatedSummary: InventorySummary;
  onChange: (newParams: WhatIfParams) => void;
  onReset: () => void;
}

export const WhatIfPanel: React.FC<WhatIfPanelProps> = React.memo(({
  whatIf,
  baselineSummary,
  simulatedSummary,
  onChange,
  onReset,
}) => {
  const [localWhatIf, setLocalWhatIf] = useState<WhatIfParams>(whatIf);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalWhatIf(whatIf);
  }, [whatIf]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handleSliderChange = (next: WhatIfParams) => {
    setLocalWhatIf(next);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onChange(next);
    }, 100);
  };

  const handleImmediateReset = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const resetValues: WhatIfParams = {
      leadTimeDeltaDays: 0,
      demandChangePercent: 0,
      safetyStockBufferPercent: 0,
    };
    setLocalWhatIf(resetValues);
    onReset();
  };

  const isSimulated =
    localWhatIf.leadTimeDeltaDays !== 0 ||
    localWhatIf.demandChangePercent !== 0 ||
    localWhatIf.safetyStockBufferPercent !== 0;

  const baseMetrics = useMemo(() => selectInventoryMetrics(baselineSummary), [baselineSummary]);
  const simMetrics = useMemo(() => selectInventoryMetrics(simulatedSummary), [simulatedSummary]);

  const avgSafetyBase = useMemo(() => {
    if (baselineSummary.items.length === 0) return 0;
    return (
      baselineSummary.items.reduce((s, i) => s + i.safety_stock, 0) /
      baselineSummary.items.length
    );
  }, [baselineSummary]);

  const avgSafetySim = useMemo(() => {
    if (simulatedSummary.items.length === 0) return 0;
    return (
      simulatedSummary.items.reduce((s, i) => s + i.safety_stock, 0) /
      simulatedSummary.items.length
    );
  }, [simulatedSummary]);

  const impactedItems = useMemo(() => {
    const baseMap = new Map(baselineSummary.items.map((i) => [i.sku, i]));
    return simulatedSummary.items
      .map((simItem) => {
        const baseItem = baseMap.get(simItem.sku);
        if (!baseItem) return null;
        const changed =
          baseItem.status !== simItem.status ||
          baseItem.reorder_point !== simItem.reorder_point ||
          baseItem.suggested_order_qty !== simItem.suggested_order_qty;
        return changed ? { base: baseItem, sim: simItem } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 5);
  }, [baselineSummary, simulatedSummary]);

  const formatDelta = (val: number, suffix = '') => {
    if (val === 0) return `0${suffix}`;
    return val > 0 ? `+${val}${suffix}` : `${val}${suffix}`;
  };

  const hasCommittedSimulation =
    whatIf.leadTimeDeltaDays !== 0 ||
    whatIf.demandChangePercent !== 0 ||
    whatIf.safetyStockBufferPercent !== 0;

  return (
    <section
      aria-label="What-If Inventory Simulator"
      className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl p-5 border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/20 text-blue-600 dark:text-blue-400 rounded-lg">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                What-If Scenario Simulator
              </h2>
              {isSimulated && (
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-400/30">
                  Simulation Active
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              Adjust lead time, daily demand, and safety buffer to preview simulated reorder thresholds without altering actual stock.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleImmediateReset}
          disabled={!isSimulated && !hasCommittedSimulation}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-800/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset to Actual</span>
        </button>
      </div>

      {/* 3 Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-5">
        <div className="p-4 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="sim-lead-time"
              className="text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Supplier Lead Time Shift</span>
            </label>
            <span className="text-xs font-bold font-mono-tabular text-blue-600 dark:text-blue-300">
              {formatDelta(localWhatIf.leadTimeDeltaDays, ' days')}
            </span>
          </div>
          <input
            id="sim-lead-time"
            type="range"
            min={-3}
            max={7}
            step={1}
            value={localWhatIf.leadTimeDeltaDays}
            aria-label={`Supplier lead time shift: ${formatDelta(localWhatIf.leadTimeDeltaDays, ' days')}`}
            aria-valuemin={-3}
            aria-valuemax={7}
            aria-valuenow={localWhatIf.leadTimeDeltaDays}
            aria-valuetext={formatDelta(localWhatIf.leadTimeDeltaDays, ' days')}
            onChange={(e) =>
              handleSliderChange({ ...localWhatIf, leadTimeDeltaDays: Number(e.target.value) })
            }
            className="w-full accent-blue-600 dark:accent-blue-500 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
          />
          <div className="flex justify-between text-[11px] text-slate-600 dark:text-[#94A3B8] mt-1.5 tabular-nums">
            <span>-3d faster</span>
            <span>0d actual</span>
            <span>+7d delayed</span>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="sim-demand"
              className="text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5"
            >
              <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Daily Demand Change</span>
            </label>
            <span className="text-xs font-bold font-mono-tabular text-blue-600 dark:text-blue-300">
              {formatDelta(localWhatIf.demandChangePercent, '%')}
            </span>
          </div>
          <input
            id="sim-demand"
            type="range"
            min={-50}
            max={100}
            step={5}
            value={localWhatIf.demandChangePercent}
            aria-label={`Daily demand change: ${formatDelta(localWhatIf.demandChangePercent, '%')}`}
            aria-valuemin={-50}
            aria-valuemax={100}
            aria-valuenow={localWhatIf.demandChangePercent}
            aria-valuetext={formatDelta(localWhatIf.demandChangePercent, '%')}
            onChange={(e) =>
              handleSliderChange({ ...localWhatIf, demandChangePercent: Number(e.target.value) })
            }
            className="w-full accent-blue-600 dark:accent-blue-500 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
          />
          <div className="flex justify-between text-[11px] text-slate-600 dark:text-[#94A3B8] mt-1.5 tabular-nums">
            <span>-50% slow</span>
            <span>0% actual</span>
            <span>+100% festive</span>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="sim-safety"
              className="text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Safety Stock Buffer</span>
            </label>
            <span className="text-xs font-bold font-mono-tabular text-blue-600 dark:text-blue-300">
              {formatDelta(localWhatIf.safetyStockBufferPercent, '%')}
            </span>
          </div>
          <input
            id="sim-safety"
            type="range"
            min={-50}
            max={100}
            step={10}
            value={localWhatIf.safetyStockBufferPercent}
            aria-label={`Safety stock buffer: ${formatDelta(localWhatIf.safetyStockBufferPercent, '%')}`}
            aria-valuemin={-50}
            aria-valuemax={100}
            aria-valuenow={localWhatIf.safetyStockBufferPercent}
            aria-valuetext={formatDelta(localWhatIf.safetyStockBufferPercent, '%')}
            onChange={(e) =>
              handleSliderChange({
                ...localWhatIf,
                safetyStockBufferPercent: Number(e.target.value),
              })
            }
            className="w-full accent-blue-600 dark:accent-blue-500 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
          />
          <div className="flex justify-between text-[11px] text-slate-600 dark:text-[#94A3B8] mt-1.5 tabular-nums">
            <span>-50% lean</span>
            <span>0% baseline</span>
            <span>+100% high buffer</span>
          </div>
        </div>
      </div>

      {/* Actual vs Simulated Comparison */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10">
          <div className="text-[11px] text-slate-600 dark:text-[#94A3B8] mb-1">
            Critical Items (Actual vs Simulated)
          </div>
          <div className="flex items-baseline gap-2 font-mono-tabular">
            <span className="text-sm text-slate-600 dark:text-[#94A3B8]">{baseMetrics.criticalCount}</span>
            <ArrowRight className="w-3 h-3 text-slate-500 dark:text-[#94A3B8]" />
            <span className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              {simMetrics.criticalCount}
            </span>
            <span
              className={`text-xs font-semibold ${
                simMetrics.criticalCount - baseMetrics.criticalCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : simMetrics.criticalCount - baseMetrics.criticalCount < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              ({formatDelta(simMetrics.criticalCount - baseMetrics.criticalCount)})
            </span>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10">
          <div className="text-[11px] text-slate-600 dark:text-[#94A3B8] mb-1">
            Reorder Needed (Actual vs Simulated)
          </div>
          <div className="flex items-baseline gap-2 font-mono-tabular">
            <span className="text-sm text-slate-600 dark:text-[#94A3B8]">{baseMetrics.reorderCount}</span>
            <ArrowRight className="w-3 h-3 text-slate-500 dark:text-[#94A3B8]" />
            <span className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              {simMetrics.reorderCount}
            </span>
            <span
              className={`text-xs font-semibold ${
                simMetrics.reorderCount - baseMetrics.reorderCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : simMetrics.reorderCount - baseMetrics.reorderCount < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              ({formatDelta(simMetrics.reorderCount - baseMetrics.reorderCount)})
            </span>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10">
          <div className="text-[11px] text-slate-600 dark:text-[#94A3B8] mb-1">
            Avg Safety Stock (Actual vs Simulated)
          </div>
          <div className="flex items-baseline gap-2 font-mono-tabular">
            <span className="text-sm text-slate-600 dark:text-[#94A3B8]">{Math.round(avgSafetyBase)}</span>
            <ArrowRight className="w-3 h-3 text-slate-500 dark:text-[#94A3B8]" />
            <span className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              {Math.round(avgSafetySim)}
            </span>
            <span className="text-xs text-slate-600 dark:text-[#94A3B8]">units/SKU</span>
          </div>
        </div>

        <div
          title="Sum of (Suggested Order Qty × Unit Cost) for all Critical and Reorder Now SKUs targeting 30 days of demand cover."
          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10"
        >
          <div className="text-[11px] text-slate-600 dark:text-[#94A3B8] mb-1">
            Est. PO Spend (Actual vs Simulated)
          </div>
          <div className="flex items-baseline gap-2 font-mono-tabular">
            <span className="text-sm text-slate-600 dark:text-[#94A3B8]">
              {formatINR(baseMetrics.estimatedPoSpend)}
            </span>
            <ArrowRight className="w-3 h-3 text-slate-500 dark:text-[#94A3B8]" />
            <span className="text-base font-bold text-blue-600 dark:text-blue-400">
              {formatINR(simMetrics.estimatedPoSpend)}
            </span>
          </div>
        </div>
      </div>

      {/* Top Impacted Items */}
      {hasCommittedSimulation && impactedItems.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10">
          <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] mb-2">
            Simulated Impact Preview (Top {impactedItems.length} affected SKUs — labeled Simulated)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs text-left border-collapse">
              <thead>
                <tr className="text-slate-600 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                  <th className="py-1.5 pr-3 font-medium min-w-[180px]">SKU / Product</th>
                  <th className="py-1.5 px-3 text-right font-medium whitespace-nowrap">Demand (Actual → Sim)</th>
                  <th className="py-1.5 px-3 text-right font-medium whitespace-nowrap">Safety (Actual → Sim)</th>
                  <th className="py-1.5 px-3 text-right font-medium whitespace-nowrap">ROP (Actual → Sim)</th>
                  <th className="py-1.5 px-3 text-right font-medium whitespace-nowrap">Order Qty (Actual → Sim)</th>
                  <th className="py-1.5 pl-3 font-medium whitespace-nowrap">Status Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10 font-mono-tabular">
                {impactedItems.map(({ base, sim }) => (
                  <tr key={sim.sku}>
                    <td className="py-2 pr-3 font-sans font-medium text-slate-900 dark:text-[#F8FAFC] max-w-[240px]">
                      <div className="truncate" title={sim.name}>
                        {sim.name}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                      {base.avg_daily_demand} → <strong className="text-blue-600 dark:text-blue-400">{sim.avg_daily_demand}</strong>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                      {base.safety_stock} → <strong className="text-blue-600 dark:text-blue-400">{sim.safety_stock}</strong>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                      {base.reorder_point} → <strong className="text-blue-600 dark:text-blue-400">{sim.reorder_point}</strong>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                      {base.suggested_order_qty} → <strong className="text-blue-600 dark:text-blue-400">{sim.suggested_order_qty}</strong>
                    </td>
                    <td className="py-2 pl-3 font-sans whitespace-nowrap">
                      {base.status === sim.status ? (
                        <span className="text-slate-600 dark:text-[#94A3B8]">{sim.status}</span>
                      ) : (
                        <span>
                          <span className="text-slate-600 dark:text-[#94A3B8]">{base.status}</span> →{' '}
                          <strong className="text-blue-600 dark:text-blue-300">{sim.status} (Sim)</strong>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
});
