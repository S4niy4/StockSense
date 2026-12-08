export type BusinessType = 'kirana' | 'pharmacy';

export interface InventoryItemInput {
  sku: string;
  name: string;
  stock: number;
  unit_cost: number;
  price: number;
  lead_time_days: number;
  expiry_date?: string | null;
  daily_sales: number[] | number;
  category?: string;
  supplier?: string;
  batch_no?: string | null;
}

export type ItemStatus =
  | 'Critical'
  | 'Reorder Now'
  | 'Healthy'
  | 'Overstock'
  | 'Dead Stock'
  | 'Expiring Soon';

export type ABCClass = 'A' | 'B' | 'C';

export interface ProcessedInventoryItem {
  sku: string;
  name: string;
  stock: number;
  unit_cost: number;
  price: number;
  lead_time_days: number;
  expiry_date: string | null;
  daily_sales_history: number[];
  category: string;
  supplier: string;
  batch_no: string | null;

  avg_daily_demand: number;
  safety_stock: number;
  reorder_point: number;
  optimal_order_quantity: number;
  abc_class: ABCClass;
  status: ItemStatus;
  days_of_stock_left: number;
  inventory_value: number;
  annual_consumption_value: number;
  expiry_days_left: number | null;
  is_expired: boolean;
  recommendation_why: string;
  suggested_order_qty: number;
  suggested_order_cost: number;
}

export interface InventorySummary {
  totalItems: number;
  totalStockValue: number;
  criticalCount: number;
  reorderCount: number;
  expiringCount: number;
  expiredCount: number;
  expiringStockValue: number;
  deadStockCount: number;
  overstockCount: number;
  healthyCount: number;
  overstockValue: number;
  estimatedReorderSpend: number;
  items: ProcessedInventoryItem[];
}

export interface InventoryMetrics {
  totalSkus: number;
  totalInventoryValue: number;
  criticalCount: number;
  reorderCount: number;
  totalReorderActionCount: number;
  overstockCount: number;
  overstockValue: number;
  deadStockCount: number;
  deadStockValue: number;
  expiryRiskCount: number;
  expiredCount: number;
  expiryRiskValue: number;
  healthyCount: number;
  estimatedPoSpend: number;
  classACount: number;
  stockoutCount: number;
}

export interface WhatIfParams {
  leadTimeDeltaDays: number; // e.g. -3 to +7
  demandChangePercent: number; // e.g. -50 to +100
  safetyStockBufferPercent: number; // e.g. -50 to +100 (0 = baseline)
}

export interface ProcessOptions {
  whatIf?: WhatIfParams;
  businessType?: BusinessType;
  pharmacyExpiryWindowDays?: number;
}

export interface PurchaseOrderLine {
  sku: string;
  name: string;
  supplier: string;
  category: string;
  status: ItemStatus;
  qty: number;
  unitCost: number;
  totalCost: number;
}

export interface PurchaseOrderGroup {
  supplier: string;
  items: PurchaseOrderLine[];
  subtotal: number;
}

export interface PurchaseOrderResult {
  itemsToOrder: PurchaseOrderLine[];
  groupedBySupplier: PurchaseOrderGroup[];
  totalPurchaseCost: number;
}
