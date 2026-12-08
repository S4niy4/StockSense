import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { sampleInventoryItems } from '../engine/sampleData';
import { processInventory, selectInventoryMetrics } from '../engine/inventoryEngine';
import { BusinessType, InventoryItemInput, ItemStatus, WhatIfParams } from '../engine/types';
import { KpiCards, formatINR } from './KpiCards';
import { InventoryTable } from './InventoryTable';
import { WhatIfPanel } from './WhatIfPanel';
import { AskPanel } from './AskPanel';
import { UploadPanel } from './UploadPanel';
import { ErrorBanner } from './ErrorBanner';
import { PurchaseOrdersView } from './PurchaseOrdersView';
import { SettingsView } from './SettingsView';

const AnalyticsView = lazy(() => import('./AnalyticsView'));
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  BarChart3,
  Settings,
  Search,
  Bell,
  Sparkles,
  Upload,
  Menu,
  X,
  Store,
  Stethoscope,
  Calendar,
  AlertTriangle,
  Clock,
  Sun,
  Moon,
} from 'lucide-react';

type ActivePage = 'dashboard' | 'inventory' | 'purchase-orders' | 'analytics' | 'settings';

export default function Dashboard() {
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Store & Data State
  const [businessType, setBusinessType] = useState<BusinessType>('kirana');
  const [pharmacyExpiryWindowDays, setPharmacyExpiryWindowDays] = useState<number>(60);
  const [itemsInput, setItemsInput] = useState<InventoryItemInput[]>(sampleInventoryItems);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>('Sample Catalog (40 SKUs)');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>(() =>
    new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  // Errors & Preserved State Notice
  const [validationErrors, setValidationErrors] = useState<{ row?: number; message: string }[]>([]);
  const [preservedNotice, setPreservedNotice] = useState<string | undefined>(undefined);

  // What-If Simulator State
  const [whatIf, setWhatIf] = useState<WhatIfParams>({
    leadTimeDeltaDays: 0,
    demandChangePercent: 0,
    safetyStockBufferPercent: 0,
  });

  // Table & Search Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatuses, setSelectedStatuses] = useState<ItemStatus[]>([]);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [expiringOnly, setExpiringOnly] = useState(false);

  // Modals & Popovers
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showAskModal, setShowAskModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [darkMode, setDarkMode] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const toggleDarkMode = () => {
    setDarkMode((prev) => !prev);
  };

  const isSimulated =
    whatIf.leadTimeDeltaDays !== 0 ||
    whatIf.demandChangePercent !== 0 ||
    whatIf.safetyStockBufferPercent !== 0;

  // Baseline (Actual) inventory calculations
  const baselineSummary = useMemo(() => {
    return processInventory(itemsInput, {
      businessType,
      pharmacyExpiryWindowDays,
    });
  }, [itemsInput, businessType, pharmacyExpiryWindowDays]);

  // Simulated inventory calculations (equals baseline when sliders are at 0)
  const simulatedSummary = useMemo(() => {
    if (!isSimulated) return baselineSummary;
    return processInventory(itemsInput, {
      whatIf,
      businessType,
      pharmacyExpiryWindowDays,
    });
  }, [itemsInput, whatIf, isSimulated, baselineSummary, businessType, pharmacyExpiryWindowDays]);

  const baselineMetrics = useMemo(() => selectInventoryMetrics(baselineSummary), [baselineSummary]);
  const simulatedMetrics = useMemo(() => selectInventoryMetrics(simulatedSummary), [simulatedSummary]);

  // Real notifications derived strictly from computed data
  const notifications = useMemo(() => {
    const alerts: {
      id: string;
      severity: 'critical' | 'warning';
      title: string;
      detail: string;
      targetStatus: ItemStatus;
    }[] = [];

    if (baselineMetrics.expiredCount > 0) {
      alerts.push({
        id: 'expired',
        severity: 'critical',
        title: `${baselineMetrics.expiredCount} Expired Batch(es) on Shelf`,
        detail: 'Remove immediately and never sell expired items.',
        targetStatus: 'Expiring Soon',
      });
    }
    if (baselineMetrics.criticalCount > 0) {
      alerts.push({
        id: 'critical',
        severity: 'critical',
        title: `${baselineMetrics.criticalCount} Critical Stock Item(s)`,
        detail: 'At or below safety stock. Immediate reorder needed.',
        targetStatus: 'Critical',
      });
    }
    if (baselineMetrics.expiryRiskCount > 0) {
      alerts.push({
        id: 'expiring',
        severity: 'warning',
        title: `${baselineMetrics.expiryRiskCount} Item(s) Expiring Soon`,
        detail: `${formatINR(baselineMetrics.expiryRiskValue)} inventory value at risk.`,
        targetStatus: 'Expiring Soon',
      });
    }
    if (baselineMetrics.reorderCount > 0) {
      alerts.push({
        id: 'reorder',
        severity: 'warning',
        title: `${baselineMetrics.reorderCount} Item(s) Below Reorder Point`,
        detail: `Estimated PO cost: ${formatINR(baselineMetrics.estimatedPoSpend)}.`,
        targetStatus: 'Reorder Now',
      });
    }
    return alerts;
  }, [baselineMetrics]);

  const poCount = baselineMetrics.totalReorderActionCount;

  const stampUpdatedTime = () => {
    setLastUpdatedAt(
      new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  };

  const handleDataLoaded = (
    newItems: InventoryItemInput[],
    errors: { row?: number; message: string }[],
    replaceFailed: boolean
  ) => {
    if (replaceFailed || newItems.length === 0) {
      setValidationErrors(errors);
      setPreservedNotice(
        'Upload failed validation. Your previous valid inventory dataset has been preserved.'
      );
      setShowUploadModal(false);
      return;
    }

    setItemsInput(newItems);
    setDataSourceLabel(`Uploaded CSV (${newItems.length} SKUs)`);
    stampUpdatedTime();
    setValidationErrors(errors);
    setPreservedNotice(
      errors.length > 0
        ? `Loaded ${newItems.length} valid SKUs. ${errors.length} invalid row(s) were skipped.`
        : undefined
    );
    setShowUploadModal(false);
  };

  const handleLoadSample = () => {
    setItemsInput(sampleInventoryItems);
    setDataSourceLabel('Sample Catalog (40 SKUs)');
    stampUpdatedTime();
    setValidationErrors([]);
    setPreservedNotice(undefined);
    setWhatIf({ leadTimeDeltaDays: 0, demandChangePercent: 0, safetyStockBufferPercent: 0 });
    clearAllFilters();
  };

  const handleClearInventory = () => {
    setItemsInput([]);
    setDataSourceLabel('Empty Inventory');
    stampUpdatedTime();
    setValidationErrors([]);
    setPreservedNotice(undefined);
    clearAllFilters();
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedStatuses([]);
    setLowStockOnly(false);
    setExpiringOnly(false);
  };

  const handleKpiCardSelect = (filterType: 'All' | ItemStatus) => {
    setLowStockOnly(false);
    setExpiringOnly(false);
    if (filterType === 'All') {
      setSelectedStatuses([]);
    } else {
      setSelectedStatuses([filterType]);
    }
  };

  const handleGlobalSearchChange = (value: string) => {
    setSearchQuery(value);
    if (value.trim() && activePage !== 'dashboard' && activePage !== 'inventory') {
      setActivePage('inventory');
    }
  };

  const currentDateFormatted = useMemo(() => {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, []);

  const navItems: {
    id: ActivePage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory', icon: Package, badge: baselineMetrics.totalSkus },
    { id: 'purchase-orders', label: 'Purchase Orders', icon: ShoppingCart, badge: poCount },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const pageTitleMap: Record<ActivePage, string> = {
    dashboard: 'Inventory Overview',
    inventory: 'Smart Inventory Catalog',
    'purchase-orders': 'Purchase Orders',
    analytics: 'Inventory Analytics',
    settings: 'Settings & Data Management',
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-[#F8FAFC] flex relative overflow-x-clip transition-colors">
      {/* Non-interactive blurred ambient background orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-12 left-48 w-[420px] h-[420px] rounded-full bg-[#10B981] blur-3xl opacity-10 dark:opacity-15 z-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-[340px] right-24 w-[480px] h-[420px] rounded-full bg-[#3B82F6] blur-3xl opacity-10 dark:opacity-15 z-0"
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/40 dark:bg-black/60 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white/80 dark:bg-slate-900/60 backdrop-blur-md border-r border-slate-200/80 dark:border-white/10 shadow-sm dark:shadow-xl dark:shadow-black/40 flex flex-col transition-transform duration-200 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Wordmark */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-lg shadow-blue-500/25">
              S
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-[#F8FAFC]">
              StockSense
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Business Type Selector */}
        <div className="px-4 py-4 border-b border-slate-200/80 dark:border-white/10">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] mb-2">
            Store Mode
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setBusinessType('kirana')}
              aria-pressed={businessType === 'kirana'}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                businessType === 'kirana'
                  ? 'bg-white dark:bg-slate-700/80 text-slate-900 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10 shadow-sm'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>Kirana</span>
            </button>
            <button
              type="button"
              onClick={() => setBusinessType('pharmacy')}
              aria-pressed={businessType === 'pharmacy'}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                businessType === 'pharmacy'
                  ? 'bg-white dark:bg-slate-700/80 text-blue-600 dark:text-blue-300 border border-slate-200 dark:border-white/10 shadow-sm'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>Pharmacy</span>
            </button>
          </div>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const isActive = activePage === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => {
                  setActivePage(nav.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-[#F8FAFC] border border-blue-200 dark:border-white/10 dark:border-t-white/20'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-100/80 dark:hover:bg-slate-800/40'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{nav.label}</span>
                </span>
                {typeof nav.badge === 'number' && nav.badge > 0 && (
                  <span
                    className={`text-xs font-mono-tabular px-1.5 py-0.5 rounded ${
                      isActive
                        ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-200'
                        : 'text-slate-500 dark:text-[#94A3B8]'
                    }`}
                  >
                    {nav.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Quick Actions */}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-800/80 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Inventory CSV</span>
          </button>
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-[#94A3B8] pt-1 px-1">
            <span className="truncate">{dataSourceLabel}</span>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle color theme"
              aria-pressed={darkMode}
              className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/60 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/80 dark:bg-slate-900/60 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-6 flex items-center justify-between gap-4 shadow-xs dark:shadow-lg dark:shadow-black/25">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-slate-800/50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-[#F8FAFC] truncate">
                {pageTitleMap[activePage]}
              </h1>
            </div>
          </div>

          {/* Global Search */}
          <div className="hidden md:flex flex-1 max-w-md relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400 dark:text-[#94A3B8]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => handleGlobalSearchChange(e.target.value)}
              aria-label="Global inventory search"
              placeholder="Search any SKU, product, batch, or supplier..."
              className="w-full pl-9 pr-4 py-1.5 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg text-sm text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Right Controls: Current Date, Notification Bell, Ask AI CTA */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8] font-mono-tabular whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5" />
              <span>{currentDateFormatted}</span>
            </div>

            {/* Real Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications(!showNotifications)}
                aria-label={`Inventory notifications (${notifications.length})`}
                aria-expanded={showNotifications}
                className="relative p-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-slate-800/80 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                    {notifications.length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div
                  role="region"
                  aria-label="Inventory alerts"
                  className="absolute right-0 mt-2 w-80 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md rounded-xl shadow-xl shadow-slate-900/15 dark:shadow-black/50 border border-slate-200 dark:border-white/10 dark:border-t-white/20 z-50 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Inventory Alerts ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifications(false)}
                      aria-label="Close notifications"
                      className="text-slate-400 dark:text-[#94A3B8] hover:text-slate-700 dark:hover:text-[#F8FAFC]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-[#94A3B8] text-center">
                      No urgent alerts. All stock levels look healthy.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-80 overflow-y-auto">
                      {notifications.map((alert) => (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => {
                            setSelectedStatuses([alert.targetStatus]);
                            setLowStockOnly(false);
                            setExpiringOnly(false);
                            setActivePage('inventory');
                            setShowNotifications(false);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex items-start gap-2.5"
                        >
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              alert.severity === 'critical' ? 'text-rose-500 dark:text-rose-400' : 'text-amber-500 dark:text-amber-400'
                            }`}
                          />
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                              {alert.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                              {alert.detail}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAskModal(true)}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 shadow-lg shadow-blue-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Sparkles className="w-4 h-4" />
              <span>Ask Copilot</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <ErrorBanner
            errors={validationErrors}
            preservedNotice={preservedNotice}
            onDismiss={() => {
              setValidationErrors([]);
              setPreservedNotice(undefined);
            }}
          />

          {/* Pharmacy Mode Priority Alert Strip */}
          {businessType === 'pharmacy' &&
            (activePage === 'dashboard' || activePage === 'inventory') &&
            baselineMetrics.totalSkus > 0 && (
              <div className="bg-amber-50/90 dark:bg-amber-950/35 backdrop-blur-md border border-amber-200 dark:border-amber-400/20 dark:border-t-amber-300/30 shadow-sm dark:shadow-xl dark:shadow-black/40 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="text-xs text-slate-800 dark:text-[#F8FAFC]">
                    <span className="font-bold text-amber-800 dark:text-amber-300">Pharmacy FEFO Compliance Active</span>
                    <span className="mx-1.5 text-slate-500 dark:text-[#94A3B8]" aria-hidden="true">·</span>
                    <span className="text-slate-700 dark:text-slate-200">
                      <strong className="text-slate-900 dark:text-[#F8FAFC]">{baselineMetrics.expiryRiskCount}</strong> batches expiring within{' '}
                      {pharmacyExpiryWindowDays} days (Value at risk:{' '}
                      <strong className="font-mono-tabular text-amber-700 dark:text-amber-300">
                        {formatINR(baselineMetrics.expiryRiskValue)}
                      </strong>
                      ).
                    </span>
                    {baselineMetrics.expiredCount > 0 && (
                      <span className="ml-1.5 font-bold text-rose-600 dark:text-rose-400">
                        {baselineMetrics.expiredCount} expired batch(es) quarantined — do not dispense.
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExpiringOnly(true);
                    setSelectedStatuses([]);
                    setLowStockOnly(false);
                    setActivePage('inventory');
                  }}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white whitespace-nowrap shrink-0 self-start sm:self-auto shadow-lg shadow-amber-500/20"
                >
                  Inspect Expiring Batches
                </button>
              </div>
            )}

          {activePage === 'dashboard' && (
            <>
              <KpiCards
                summary={simulatedSummary}
                businessType={businessType}
                selectedStatuses={selectedStatuses}
                onCardSelect={handleKpiCardSelect}
              />

              <WhatIfPanel
                whatIf={whatIf}
                baselineSummary={baselineSummary}
                simulatedSummary={simulatedSummary}
                onChange={setWhatIf}
                onReset={() =>
                  setWhatIf({
                    leadTimeDeltaDays: 0,
                    demandChangePercent: 0,
                    safetyStockBufferPercent: 0,
                  })
                }
              />

              <InventoryTable
                items={simulatedSummary.items}
                totalUnfilteredCount={simulatedMetrics.totalSkus}
                businessType={businessType}
                pharmacyExpiryWindowDays={pharmacyExpiryWindowDays}
                isSimulated={isSimulated}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                selectedStatuses={selectedStatuses}
                onSelectedStatusesChange={setSelectedStatuses}
                lowStockOnly={lowStockOnly}
                onLowStockOnlyChange={setLowStockOnly}
                expiringOnly={expiringOnly}
                onExpiringOnlyChange={setExpiringOnly}
                onClearFilters={clearAllFilters}
                onOpenPurchaseOrders={() => setActivePage('purchase-orders')}
                onOpenUpload={() => setShowUploadModal(true)}
                onLoadSample={handleLoadSample}
              />
            </>
          )}

          {activePage === 'inventory' && (
            <InventoryTable
              items={simulatedSummary.items}
              totalUnfilteredCount={simulatedMetrics.totalSkus}
              businessType={businessType}
              pharmacyExpiryWindowDays={pharmacyExpiryWindowDays}
              isSimulated={isSimulated}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedStatuses={selectedStatuses}
              onSelectedStatusesChange={setSelectedStatuses}
              lowStockOnly={lowStockOnly}
              onLowStockOnlyChange={setLowStockOnly}
              expiringOnly={expiringOnly}
              onExpiringOnlyChange={setExpiringOnly}
              onClearFilters={clearAllFilters}
              onOpenPurchaseOrders={() => setActivePage('purchase-orders')}
              onOpenUpload={() => setShowUploadModal(true)}
              onLoadSample={handleLoadSample}
            />
          )}

          {activePage === 'purchase-orders' && (
            <PurchaseOrdersView summary={simulatedSummary} isSimulated={isSimulated} />
          )}

          {activePage === 'analytics' && (
            <Suspense
              fallback={
                <div
                  role="status"
                  className="bg-white/80 dark:bg-slate-900/60 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-white/10 dark:border-t-white/20 shadow-sm dark:shadow-xl dark:shadow-black/40 p-12 text-center text-sm text-slate-600 dark:text-[#94A3B8]"
                >
                  Loading analytics breakdown...
                </div>
              }
            >
              <AnalyticsView summary={simulatedSummary} businessType={businessType} />
            </Suspense>
          )}

          {activePage === 'settings' && (
            <SettingsView
              businessType={businessType}
              onBusinessTypeChange={setBusinessType}
              pharmacyExpiryWindowDays={pharmacyExpiryWindowDays}
              onPharmacyExpiryWindowChange={setPharmacyExpiryWindowDays}
              darkMode={darkMode}
              onToggleDarkMode={toggleDarkMode}
              itemsInput={itemsInput}
              totalSkus={baselineMetrics.totalSkus}
              dataSourceLabel={dataSourceLabel}
              lastUpdatedAt={lastUpdatedAt}
              onDataLoaded={handleDataLoaded}
              onLoadSample={handleLoadSample}
              onClearInventory={handleClearInventory}
            />
          )}
        </main>
      </div>

      {showUploadModal && (
        <UploadPanel
          onDataLoaded={handleDataLoaded}
          onLoadSample={handleLoadSample}
          onClose={() => setShowUploadModal(false)}
        />
      )}

      {showAskModal && (
        <AskPanel
          summary={simulatedSummary}
          businessType={businessType}
          onClose={() => setShowAskModal(false)}
        />
      )}
    </div>
  );
}
