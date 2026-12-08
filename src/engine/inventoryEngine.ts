import Papa from 'papaparse';
import {
  InventoryItemInput,
  ProcessedInventoryItem,
  InventorySummary,
  InventoryMetrics,
  ItemStatus,
  ABCClass,
  WhatIfParams,
  ProcessOptions,
  BusinessType,
  PurchaseOrderLine,
  PurchaseOrderGroup,
  PurchaseOrderResult,
} from './types';

export const MAX_CSV_FILE_SIZE_BYTES = 1024 * 1024; // 1 MB

export function validateCsvFileMeta(file: { name: string; size: number }): string | null {
  const fileName = (file?.name || '').trim().toLowerCase();
  if (!fileName.endsWith('.csv')) {
    return 'Only .csv files are supported. Please select a valid CSV file.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'The selected CSV file is empty. Your existing inventory was preserved.';
  }
  if (file.size > MAX_CSV_FILE_SIZE_BYTES) {
    return 'CSV file exceeds the 1 MB limit. Please upload a smaller file under 1 MB.';
  }
  return null;
}

export function sanitizeUserText(text: string, maxLength = 500): string {
  if (typeof text !== 'string') return '';
  // Strip ASCII/Unicode control characters (keep spaces and tabs collapsed)
  const stripped = text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/\r?\n+/g, ' ')
    .trim();
  return stripped.slice(0, maxLength);
}

export function parseCsv(csvString: string): { rawRows: any[]; fields: string[]; errors: string[] } {
  if (!csvString || typeof csvString !== 'string' || !csvString.trim()) {
    return { rawRows: [], fields: [], errors: [] };
  }
  try {
    const result = Papa.parse(csvString, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
    });
    const fields = result.meta?.fields || [];
    return {
      rawRows: result.data || [],
      fields,
      errors: (result.errors || []).map((e) => `Row ${e.row ?? 0}: ${e.message}`),
    };
  } catch (err: any) {
    return {
      rawRows: [],
      fields: [],
      errors: [err.message || 'Failed to parse CSV string'],
    };
  }
}

const REQUIRED_COLUMN_ALIASES: Record<string, string[]> = {
  sku: ['sku', 'SKU'],
  name: ['name', 'Name', 'product_name', 'productName'],
  stock: ['stock', 'Stock', 'quantity', 'qty'],
  unit_cost: ['unit_cost', 'unitCost', 'UnitCost', 'cost'],
  price: ['price', 'Price', 'selling_price', 'mrp'],
  lead_time_days: ['lead_time_days', 'leadTimeDays', 'LeadTimeDays', 'lead_time'],
};

export function validateCsvHeaders(fields: string[]): string[] {
  if (!fields || fields.length === 0) {
    return ['CSV file is missing a header row. Required columns: sku, name, stock, unit_cost, price, lead_time_days'];
  }
  const normalized = new Set(fields.map((f) => f.trim()));
  const missing: string[] = [];
  for (const [canonical, aliases] of Object.entries(REQUIRED_COLUMN_ALIASES)) {
    const hasMatch = aliases.some((alias) => normalized.has(alias));
    if (!hasMatch) {
      missing.push(canonical);
    }
  }
  if (missing.length > 0) {
    return [`Missing required CSV columns: ${missing.join(', ')}`];
  }
  return [];
}

function parseFiniteNonNegative(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function isValidDateString(raw: unknown): boolean {
  if (raw === null || raw === undefined || raw === '') return true;
  const str = String(raw).trim();
  if (!str) return true;
  // Reject bare numeric strings like "12345"
  if (/^\d+$/.test(str)) return false;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }
  const parsed = new Date(str);
  return !isNaN(parsed.getTime());
}

export function validateRows(rows: any[]): {
  validItems: InventoryItemInput[];
  errors: { row: number; message: string }[];
} {
  const validItems: InventoryItemInput[] = [];
  const errors: { row: number; message: string }[] = [];

  if (!Array.isArray(rows)) {
    return { validItems: [], errors: [{ row: 0, message: 'Invalid data format: rows must be an array' }] };
  }

  const seenSkus = new Set<string>();

  rows.forEach((row, index) => {
    const rowNum = index + 1;
    if (!row || typeof row !== 'object') {
      errors.push({ row: rowNum, message: 'Row is empty or malformed' });
      return;
    }

    const sku = sanitizeUserText(String(row.sku ?? row.SKU ?? ''), 64);
    const name = sanitizeUserText(
      String(row.name ?? row.Name ?? row.product_name ?? row.productName ?? ''),
      160
    );

    const rawStock = row.stock ?? row.Stock ?? row.quantity ?? row.qty;
    const rawUnitCost = row.unit_cost ?? row.unitCost ?? row.UnitCost ?? row.cost;
    const rawPrice = row.price ?? row.Price ?? row.selling_price ?? row.mrp;
    const rawLeadTime = row.lead_time_days ?? row.leadTimeDays ?? row.LeadTimeDays ?? row.lead_time ?? 3;

    const stock = rawStock === undefined || rawStock === null || rawStock === '' ? 0 : Number(rawStock);
    const unit_cost =
      rawUnitCost === undefined || rawUnitCost === null || rawUnitCost === '' ? 0 : Number(rawUnitCost);
    const price = rawPrice === undefined || rawPrice === null || rawPrice === '' ? 0 : Number(rawPrice);
    const lead_time_days =
      rawLeadTime === undefined || rawLeadTime === null || rawLeadTime === '' ? 3 : Number(rawLeadTime);

    const expiry_date = row.expiry_date ?? row.expiryDate ?? row.ExpiryDate ?? null;
    const category = sanitizeUserText(String(row.category ?? row.Category ?? 'General'), 64) || 'General';
    const supplier = sanitizeUserText(String(row.supplier ?? row.Supplier ?? row.vendor ?? ''), 100);
    const batch_no = row.batch_no ?? row.batchNo ?? row.BatchNo ?? null;

    const dailySalesRaw = row.daily_sales ?? row.dailySales ?? row.DailySales;
    let dailySalesParsed: number[] | number = 0;
    let dailySalesValid = true;

    if (dailySalesRaw !== undefined && dailySalesRaw !== null && dailySalesRaw !== '') {
      if (typeof dailySalesRaw === 'string') {
        const trimmedSales = dailySalesRaw.trim();
        if (trimmedSales) {
          const parts = trimmedSales.split(',').map((v) => v.trim());
          const nums = parts.map((v) => (v === '' ? Number.NaN : Number(v)));
          if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
            dailySalesValid = false;
          } else {
            dailySalesParsed = nums.length === 1 ? nums[0] : nums;
          }
        }
      } else if (Array.isArray(dailySalesRaw)) {
        const nums = dailySalesRaw.map((v) => Number(v));
        if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
          dailySalesValid = false;
        } else {
          dailySalesParsed = nums;
        }
      } else if (typeof dailySalesRaw === 'number') {
        if (!Number.isFinite(dailySalesRaw) || dailySalesRaw < 0) {
          dailySalesValid = false;
        } else {
          dailySalesParsed = dailySalesRaw;
        }
      } else {
        dailySalesValid = false;
      }
    }

    if (!sku) {
      errors.push({ row: rowNum, message: 'Missing required field: sku' });
      return;
    }
    if (seenSkus.has(sku.toLowerCase())) {
      errors.push({ row: rowNum, message: `Duplicate SKU "${sku}" ignored` });
      return;
    }
    if (!name) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Missing required field: name` });
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Stock must be a non-negative number` });
      return;
    }
    if (!Number.isFinite(unit_cost) || unit_cost < 0) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Unit cost must be a non-negative number` });
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Price must be a non-negative number` });
      return;
    }
    if (!Number.isFinite(lead_time_days) || lead_time_days < 0) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Lead time must be a non-negative number` });
      return;
    }
    if (!dailySalesValid) {
      errors.push({ row: rowNum, message: `SKU ${sku}: Daily sales demand must be non-negative numbers` });
      return;
    }

    if (expiry_date !== null && expiry_date !== undefined && String(expiry_date).trim() !== '') {
      if (!isValidDateString(expiry_date)) {
        errors.push({ row: rowNum, message: `SKU ${sku}: Invalid expiry_date "${expiry_date}"` });
        return;
      }
    }

    const cleanStock = parseFiniteNonNegative(stock) ?? 0;
    const cleanCost = parseFiniteNonNegative(unit_cost) ?? 0;
    const cleanPrice = parseFiniteNonNegative(price) ?? 0;
    const cleanLead = parseFiniteNonNegative(lead_time_days) ?? 0;

    seenSkus.add(sku.toLowerCase());

    validItems.push({
      sku,
      name,
      stock: cleanStock,
      unit_cost: cleanCost,
      price: cleanPrice,
      lead_time_days: cleanLead,
      expiry_date: expiry_date ? String(expiry_date).trim() : null,
      daily_sales: dailySalesParsed,
      category: category || 'General',
      supplier: supplier || undefined,
      batch_no: batch_no ? String(batch_no).trim() : null,
    });
  });

  return { validItems, errors };
}

export function avgDailyDemand(dailySales: number[] | number): number {
  if (typeof dailySales === 'number') {
    return !Number.isFinite(dailySales) ? 0 : Math.max(0, dailySales);
  }
  if (Array.isArray(dailySales) && dailySales.length > 0) {
    const valid = dailySales.filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
    if (valid.length === 0) return 0;
    const sum = valid.reduce((acc, val) => acc + val, 0);
    return Math.max(0, sum / valid.length);
  }
  return 0;
}

export function safetyStock(avgDemand: number, leadTime: number, bufferPercent = 0): number {
  if (avgDemand <= 0 || leadTime <= 0) return 0;
  const baseSafety = avgDemand * leadTime * 0.5 + Math.sqrt(leadTime) * avgDemand * 0.3;
  const multiplier = Math.max(0, 1 + bufferPercent / 100);
  return Math.ceil(baseSafety * multiplier);
}

export function reorderPoint(avgDemand: number, leadTime: number, safety: number): number {
  if (avgDemand <= 0) return 0;
  return Math.ceil(avgDemand * leadTime + safety);
}

export function orderQuantity(avgDemand: number, _unitCost: number, stock: number, reorderPt: number): number {
  if (avgDemand <= 0) return 10;
  const targetStock = avgDemand * 30;
  const deficit = targetStock - stock;
  const suggested =
    deficit > 0 ? deficit : reorderPt > stock ? reorderPt - stock + avgDemand * 15 : avgDemand * 15;
  return Math.max(5, Math.ceil(suggested));
}

export function daysOfCover(stock: number, avgDemand: number): number {
  const safeStock = Number.isFinite(stock) ? Math.max(0, stock) : 0;
  const safeDemand = Number.isFinite(avgDemand) ? Math.max(0, avgDemand) : 0;
  if (safeDemand > 0) return Math.round(safeStock / safeDemand);
  return safeStock > 0 ? 999 : 0;
}

export function selectInventoryMetrics(summary: InventorySummary): InventoryMetrics {
  let deadStockValue = 0;
  let classACount = 0;
  let stockoutCount = 0;

  for (const item of summary.items) {
    if (item.status === 'Dead Stock') deadStockValue += item.inventory_value;
    if (item.abc_class === 'A') classACount++;
    if (item.stock === 0) stockoutCount++;
  }

  return {
    totalSkus: summary.totalItems,
    totalInventoryValue: summary.totalStockValue,
    criticalCount: summary.criticalCount,
    reorderCount: summary.reorderCount,
    totalReorderActionCount: summary.criticalCount + summary.reorderCount,
    overstockCount: summary.overstockCount,
    overstockValue: summary.overstockValue,
    deadStockCount: summary.deadStockCount,
    deadStockValue: Number(deadStockValue.toFixed(2)),
    expiryRiskCount: summary.expiringCount,
    expiredCount: summary.expiredCount,
    expiryRiskValue: summary.expiringStockValue,
    healthyCount: summary.healthyCount,
    estimatedPoSpend: summary.estimatedReorderSpend,
    classACount,
    stockoutCount,
  };
}

export function classifyABC(items: { sku: string; annual_consumption_value: number }[]): Record<string, ABCClass> {
  const sorted = [...items].sort((a, b) => b.annual_consumption_value - a.annual_consumption_value);
  const totalValue = sorted.reduce((sum, item) => sum + item.annual_consumption_value, 0);

  const classification: Record<string, ABCClass> = {};
  let cumulative = 0;

  for (const item of sorted) {
    if (totalValue === 0) {
      classification[item.sku] = 'C';
      continue;
    }
    cumulative += item.annual_consumption_value;
    const pct = cumulative / totalValue;
    if (pct <= 0.8) {
      classification[item.sku] = 'A';
    } else if (pct <= 0.95) {
      classification[item.sku] = 'B';
    } else {
      classification[item.sku] = 'C';
    }
  }

  return classification;
}

export function calculateExpiryDays(expiryDateStr?: string | null): number | null {
  if (!expiryDateStr) return null;
  const exp = new Date(expiryDateStr);
  if (isNaN(exp.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  exp.setHours(0, 0, 0, 0);
  const diffTime = exp.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

export function determineItemStatus(
  stock: number,
  reorderPt: number,
  safety: number,
  avgDemand: number,
  expiryDays: number | null,
  expiryWarningDays = 30
): ItemStatus {
  if (expiryDays !== null && expiryDays < 0 && stock > 0) {
    return 'Expiring Soon';
  }
  if (expiryDays !== null && expiryDays < 0) {
    return 'Expiring Soon';
  }
  if (expiryDays !== null && expiryDays <= expiryWarningDays && stock > 0) {
    return 'Expiring Soon';
  }
  if (stock === 0 || (avgDemand > 0 && stock <= safety)) {
    return 'Critical';
  }
  if (avgDemand > 0 && stock <= reorderPt) {
    return 'Reorder Now';
  }
  if (avgDemand === 0 && stock > 0) {
    return 'Dead Stock';
  }
  if (avgDemand > 0 && reorderPt > 0 && stock > reorderPt * 3) {
    return 'Overstock';
  }
  return 'Healthy';
}

export function getRecommendationWhy(
  status: ItemStatus,
  stock: number,
  reorderPt: number,
  safety: number,
  expiryDays: number | null,
  daysLeft = 0,
  leadTimeDays = 0,
  category = 'General',
  businessType: BusinessType = 'kirana'
): string {
  const isPharmacyItem = businessType === 'pharmacy' || category.toLowerCase() === 'pharmacy';

  switch (status) {
    case 'Expiring Soon':
      if (expiryDays !== null && expiryDays < 0) {
        return `EXPIRED ${Math.abs(expiryDays)} day(s) ago: Do NOT sell or dispense. Quarantine immediately, remove from shelf, and process supplier return or write-off.`;
      }
      if (expiryDays === 0) {
        return `EXPIRES TODAY: Do NOT sell or dispense past today. Remove from shelf immediately and initiate write-off or supplier credit.`;
      }
      if (isPharmacyItem) {
        return `Pharmacy alert: Batch expires in ${expiryDays} days (${stock} units). Prioritize FEFO dispensing or request distributor return/replacement before expiry.`;
      }
      return `Product expires in ${expiryDays} days (${stock} units). Move to front shelf (FEFO) or run a short-term clearance markdown before expiry.`;

    case 'Critical':
      if (stock === 0) {
        return `Stockout alert: 0 units left while average demand is ${daysLeft === 0 ? 'active' : `${daysLeft} days`} and supplier lead time is ${leadTimeDays} days. Place emergency order immediately.`;
      }
      return `Critical stock: Only ${stock} units (${daysLeft} days of demand) left vs safety stock of ${safety} units and ${leadTimeDays}-day lead time. Immediate restock required.`;

    case 'Reorder Now':
      return `Reorder recommended because current stock (${stock} units) covers only ${daysLeft} days of demand, while supplier lead time is ${leadTimeDays} days (reorder point: ${reorderPt} units).`;

    case 'Overstock':
      return `Overstock: Current stock (${stock} units, ~${daysLeft} days cover) exceeds 3x reorder point (${reorderPt} units). Pause reorders to free working capital.`;

    case 'Dead Stock':
      return `Dead stock: ${stock} units on hand with 0 average daily sales. Capital is locked up—consider supplier return, bundle offer, or clearance discount.`;

    case 'Healthy':
    default:
      return `Healthy stock: ${stock} units cover ~${daysLeft} days of demand, safely above the ${reorderPt}-unit reorder point (${leadTimeDays}-day lead time).`;
  }
}

function isProcessOptions(arg?: WhatIfParams | ProcessOptions): arg is ProcessOptions {
  if (!arg) return false;
  return 'whatIf' in arg || 'businessType' in arg || 'pharmacyExpiryWindowDays' in arg;
}

export function processInventory(
  itemsInput: InventoryItemInput[],
  whatIfOrOptions?: WhatIfParams | ProcessOptions
): InventorySummary {
  let whatIf: WhatIfParams | undefined;
  let businessType: BusinessType = 'kirana';
  let pharmacyExpiryWindowDays = 60;

  if (isProcessOptions(whatIfOrOptions)) {
    whatIf = whatIfOrOptions.whatIf;
    businessType = whatIfOrOptions.businessType ?? 'kirana';
    pharmacyExpiryWindowDays = whatIfOrOptions.pharmacyExpiryWindowDays ?? 60;
  } else {
    whatIf = whatIfOrOptions;
  }

  const demandDelta = whatIf ? whatIf.demandChangePercent / 100 : 0;
  const leadDelta = whatIf ? whatIf.leadTimeDeltaDays : 0;
  const safetyBufferPercent = whatIf ? whatIf.safetyStockBufferPercent ?? 0 : 0;

  const preProcessed = itemsInput.map((item) => {
    const rawDemand = avgDailyDemand(item.daily_sales);
    const adjustedDemand = Math.max(0, rawDemand * (1 + demandDelta));
    const adjustedLeadTime = Math.max(0, item.lead_time_days + leadDelta);
    const safety = safetyStock(adjustedDemand, adjustedLeadTime, safetyBufferPercent);
    const reorder = reorderPoint(adjustedDemand, adjustedLeadTime, safety);
    const annualConsumption = adjustedDemand * 365;
    const annualVal = annualConsumption * item.unit_cost;
    const expiryDays = calculateExpiryDays(item.expiry_date);
    const category = item.category?.trim() || 'General';
    const isPharmaRule =
      businessType === 'pharmacy' && (category.toLowerCase() === 'pharmacy' || item.expiry_date != null);
    const warningWindow = isPharmaRule ? pharmacyExpiryWindowDays : 30;

    let history: number[] = [];
    if (Array.isArray(item.daily_sales)) {
      history = item.daily_sales.map((v) => Math.max(0, v * (1 + demandDelta)));
    } else {
      history = [adjustedDemand, adjustedDemand, adjustedDemand];
    }

    return {
      ...item,
      category,
      supplier: item.supplier?.trim() || 'General Distributor',
      batch_no: item.batch_no ?? null,
      adjustedLeadTime,
      warningWindow,
      avg_daily_demand: adjustedDemand,
      safety_stock: safety,
      reorder_point: reorder,
      annual_consumption_value: annualVal,
      expiry_days_left: expiryDays,
      daily_sales_history: history,
    };
  });

  const abcMap = classifyABC(
    preProcessed.map((i) => ({ sku: i.sku, annual_consumption_value: i.annual_consumption_value }))
  );

  let totalStockValue = 0;
  let criticalCount = 0;
  let reorderCount = 0;
  let expiringCount = 0;
  let expiredCount = 0;
  let expiringStockValue = 0;
  let deadStockCount = 0;
  let overstockCount = 0;
  let healthyCount = 0;
  let overstockValue = 0;
  let estimatedReorderSpend = 0;

  const processedItems: ProcessedInventoryItem[] = preProcessed.map((item) => {
    const status = determineItemStatus(
      item.stock,
      item.reorder_point,
      item.safety_stock,
      item.avg_daily_demand,
      item.expiry_days_left,
      item.warningWindow
    );
    const optQty = orderQuantity(item.avg_daily_demand, item.unit_cost, item.stock, item.reorder_point);
    const daysLeft = daysOfCover(item.stock, item.avg_daily_demand);
    const isExpired = item.expiry_days_left !== null && item.expiry_days_left < 0;
    const inventoryValue = Number((item.stock * item.unit_cost).toFixed(2));
    const why = getRecommendationWhy(
      status,
      item.stock,
      item.reorder_point,
      item.safety_stock,
      item.expiry_days_left,
      daysLeft,
      item.adjustedLeadTime,
      item.category,
      businessType
    );

    totalStockValue += inventoryValue;

    if (isExpired && item.stock > 0) {
      expiredCount++;
    }

    if (status === 'Critical') criticalCount++;
    else if (status === 'Reorder Now') reorderCount++;
    else if (status === 'Expiring Soon') {
      expiringCount++;
      expiringStockValue += inventoryValue;
    } else if (status === 'Dead Stock') deadStockCount++;
    else if (status === 'Overstock') {
      overstockCount++;
      overstockValue += inventoryValue;
    } else healthyCount++;

    const isNeeded = status === 'Critical' || status === 'Reorder Now';
    const suggestedQty = isNeeded ? optQty : 0;
    const suggestedCost = Number((suggestedQty * item.unit_cost).toFixed(2));
    estimatedReorderSpend += suggestedCost;

    return {
      sku: item.sku,
      name: item.name,
      stock: item.stock,
      unit_cost: item.unit_cost,
      price: item.price,
      lead_time_days: item.adjustedLeadTime,
      expiry_date: item.expiry_date ?? null,
      daily_sales_history: item.daily_sales_history,
      category: item.category,
      supplier: item.supplier,
      batch_no: item.batch_no,
      avg_daily_demand: Number(item.avg_daily_demand.toFixed(2)),
      safety_stock: item.safety_stock,
      reorder_point: item.reorder_point,
      optimal_order_quantity: optQty,
      abc_class: abcMap[item.sku] || 'C',
      status,
      days_of_stock_left: daysLeft,
      inventory_value: inventoryValue,
      annual_consumption_value: Number(item.annual_consumption_value.toFixed(2)),
      expiry_days_left: item.expiry_days_left,
      is_expired: isExpired,
      recommendation_why: why,
      suggested_order_qty: suggestedQty,
      suggested_order_cost: suggestedCost,
    };
  });

  return {
    totalItems: processedItems.length,
    totalStockValue: Number(totalStockValue.toFixed(2)),
    criticalCount,
    reorderCount,
    expiringCount,
    expiredCount,
    expiringStockValue: Number(expiringStockValue.toFixed(2)),
    deadStockCount,
    overstockCount,
    healthyCount,
    overstockValue: Number(overstockValue.toFixed(2)),
    estimatedReorderSpend: Number(estimatedReorderSpend.toFixed(2)),
    items: processedItems,
  };
}

export function buildPurchaseOrder(items: ProcessedInventoryItem[]): PurchaseOrderResult {
  const toOrder = items.filter(
    (i) => i.status === 'Critical' || i.status === 'Reorder Now' || i.suggested_order_qty > 0
  );

  const itemsToOrder: PurchaseOrderLine[] = toOrder.map((i) => {
    const qty = i.suggested_order_qty > 0 ? i.suggested_order_qty : i.optimal_order_quantity;
    return {
      sku: i.sku,
      name: i.name,
      supplier: i.supplier || 'General Distributor',
      category: i.category || 'General',
      status: i.status,
      qty,
      unitCost: i.unit_cost,
      totalCost: Number((qty * i.unit_cost).toFixed(2)),
    };
  });

  const groupMap = new Map<string, PurchaseOrderLine[]>();
  for (const line of itemsToOrder) {
    const existing = groupMap.get(line.supplier) || [];
    existing.push(line);
    groupMap.set(line.supplier, existing);
  }

  const groupedBySupplier: PurchaseOrderGroup[] = Array.from(groupMap.entries())
    .map(([supplier, groupItems]) => ({
      supplier,
      items: groupItems,
      subtotal: Number(groupItems.reduce((sum, item) => sum + item.totalCost, 0).toFixed(2)),
    }))
    .sort((a, b) => b.subtotal - a.subtotal);

  const totalPurchaseCost = itemsToOrder.reduce((sum, item) => sum + item.totalCost, 0);

  return {
    itemsToOrder,
    groupedBySupplier,
    totalPurchaseCost: Number(totalPurchaseCost.toFixed(2)),
  };
}

export function exportInventoryToCsv(items: InventoryItemInput[]): string {
  const headers = [
    'sku',
    'name',
    'stock',
    'unit_cost',
    'price',
    'lead_time_days',
    'expiry_date',
    'daily_sales',
    'category',
    'supplier',
    'batch_no',
  ];

  const escapeCell = (val: unknown): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = items.map((item) => {
    const salesStr = Array.isArray(item.daily_sales) ? item.daily_sales.join(', ') : String(item.daily_sales ?? 0);
    return [
      item.sku,
      item.name,
      item.stock,
      item.unit_cost,
      item.price,
      item.lead_time_days,
      item.expiry_date ?? '',
      salesStr,
      item.category ?? 'General',
      item.supplier ?? '',
      item.batch_no ?? '',
    ]
      .map(escapeCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function generateDeterministicCopilotFallback(
  question: string,
  summary: InventorySummary,
  businessType: BusinessType = 'kirana'
): string {
  const metrics = selectInventoryMetrics(summary);
  if (metrics.totalSkus === 0) {
    return 'There are currently no inventory items loaded. Upload a CSV file or load the sample dataset to receive calculated insights.';
  }

  const q = sanitizeUserText(question).toLowerCase();
  const formatINR = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;

  const criticalItems = [...summary.items]
    .filter((i) => i.status === 'Critical')
    .sort((a, b) => a.days_of_stock_left - b.days_of_stock_left || b.suggested_order_cost - a.suggested_order_cost);
  const reorderItems = [...summary.items]
    .filter((i) => i.status === 'Reorder Now')
    .sort((a, b) => a.days_of_stock_left - b.days_of_stock_left || b.suggested_order_cost - a.suggested_order_cost);
  const expiringItems = [...summary.items]
    .filter((i) => i.status === 'Expiring Soon')
    .sort((a, b) => (a.expiry_days_left ?? 999) - (b.expiry_days_left ?? 999));
  const overstockItems = [...summary.items]
    .filter((i) => i.status === 'Overstock')
    .sort((a, b) => b.inventory_value - a.inventory_value);
  const deadItems = [...summary.items]
    .filter((i) => i.status === 'Dead Stock')
    .sort((a, b) => b.inventory_value - a.inventory_value);

  // Q5: Immediate attention (stockouts/critical + expired/urgent expiry)
  if (q.includes('immediate attention') || (q.includes('attention') && !q.includes('reorder'))) {
    const expiredList = expiringItems.filter((i) => i.is_expired);
    const urgentRestock = criticalItems.slice(0, 4);
    const urgentExpiry = expiringItems.filter((i) => !i.is_expired).slice(0, 3);

    const restockLines = urgentRestock.map(
      (i) =>
        `• [Critical] ${i.name} (${i.sku}): ${i.stock} units left (${i.days_of_stock_left}d cover) — Order ${i.suggested_order_qty} units (${formatINR(i.suggested_order_cost)}) from ${i.supplier}.`
    );
    const expiryLines = [...expiredList, ...urgentExpiry].map((i) =>
      i.is_expired
        ? `• [Expired — Do Not Sell] ${i.name} (${i.sku}): ${i.stock} units (${formatINR(i.inventory_value)}), expired ${Math.abs(i.expiry_days_left ?? 0)}d ago — Quarantine & contact ${i.supplier}.`
        : `• [Expiring in ${i.expiry_days_left}d] ${i.name} (${i.sku}): ${i.stock} units (${formatINR(i.inventory_value)}) — Prioritize FEFO / return via ${i.supplier}.`
    );

    const sections: string[] = [];
    if (restockLines.length > 0) sections.push(`Stockout / Critical Reorders:\n${restockLines.join('\n')}`);
    if (expiryLines.length > 0) sections.push(`Expiry & Quarantine Actions:\n${expiryLines.join('\n')}`);
    if (sections.length === 0) {
      return `Calculated Facts (${metrics.totalSkus} SKUs, Value ${formatINR(metrics.totalInventoryValue)}):\n• 0 Critical stockouts and 0 urgent expiry batches detected right now.`;
    }

    return `Calculated Facts (${metrics.criticalCount} Critical, ${metrics.reorderCount} Reorder Now, ${metrics.expiryRiskCount} Expiring/Expired across ${metrics.totalSkus} SKUs):\n\n${sections.join('\n\n')}\n\nRecommended Action:\nQuarantine expired stock immediately (never sell expired goods) and raise emergency POs for Critical SKUs (Est. total PO spend: ${formatINR(metrics.estimatedPoSpend)}).`;
  }

  // Q1: Which products should I reorder first?
  if (q.includes('reorder') || q.includes('first') || q.includes('critical')) {
    const urgent = [...criticalItems, ...reorderItems].slice(0, 6);
    if (urgent.length === 0) {
      return `Calculated Facts:\n• All ${metrics.totalSkus} SKUs are above their reorder points. No urgent reorders needed right now.\n• Total inventory value: ${formatINR(metrics.totalInventoryValue)}.`;
    }
    const lines = urgent.map(
      (i) =>
        `• [${i.status}] ${i.name} (${i.sku}): ${i.stock} in stock (${i.days_of_stock_left}d cover, ROP ${i.reorder_point}) — Order ${i.suggested_order_qty} units (${formatINR(i.suggested_order_cost)}) via ${i.supplier}.`
    );
    return `Calculated Facts (${metrics.criticalCount} Critical, ${metrics.reorderCount} Reorder Now · Est. PO Spend: ${formatINR(metrics.estimatedPoSpend)} across ${metrics.totalReorderActionCount} PO SKUs):\n${lines.join('\n')}\n\nRecommended Action:\nPlace orders for Critical Class A & out-of-stock SKUs first to prevent lost daily sales, then bundle remaining Reorder Now items by supplier.`;
  }

  // Q2: Where am I spending too much on inventory?
  if (q.includes('spending') || q.includes('capital') || q.includes('value') || q.includes('too much')) {
    const topValue = [...summary.items].sort((a, b) => b.inventory_value - a.inventory_value).slice(0, 5);
    const lines = topValue.map(
      (i) =>
        `• ${i.name} (${i.sku}): ${formatINR(i.inventory_value)} (${i.stock} units @ ${formatINR(i.unit_cost)}, Class ${i.abc_class}, ${i.status}) — Supplier: ${i.supplier}.`
    );
    const lockedCapital = metrics.overstockValue + metrics.deadStockValue;
    return `Calculated Facts (Total Inventory Value: ${formatINR(metrics.totalInventoryValue)} across ${metrics.totalSkus} SKUs):\nTop capital-heavy SKUs:\n${lines.join('\n')}\n• Overstock Locked Capital: ${formatINR(metrics.overstockValue)} (${metrics.overstockCount} SKUs)\n• Dead Stock Locked Capital: ${formatINR(metrics.deadStockValue)} (${metrics.deadStockCount} SKUs)\n• Total Excess/Idle Capital: ${formatINR(lockedCapital)}\n\nRecommended Action:\nPause fresh purchases on Overstock items and clear Dead Stock to free ${formatINR(lockedCapital)} toward your ${formatINR(metrics.estimatedPoSpend)} urgent reorder requirement.`;
  }

  // Q3: Which products have excess stock?
  if (q.includes('excess') || q.includes('overstock') || q.includes('dead')) {
    const excess = [...overstockItems, ...deadItems].slice(0, 6);
    if (excess.length === 0) {
      return `Calculated Facts:\n• 0 Overstock items and 0 Dead Stock items detected across ${metrics.totalSkus} SKUs (Total value: ${formatINR(metrics.totalInventoryValue)}).`;
    }
    const lines = excess.map(
      (i) =>
        `• [${i.status}] ${i.name} (${i.sku}): ${i.stock} units worth ${formatINR(i.inventory_value)} (${i.avg_daily_demand}/day demand, ${i.days_of_stock_left >= 999 ? '∞' : `${i.days_of_stock_left}d`} cover) — ${i.supplier}.`
    );
    return `Calculated Facts (${metrics.overstockCount} Overstock worth ${formatINR(metrics.overstockValue)}, ${metrics.deadStockCount} Dead Stock worth ${formatINR(metrics.deadStockValue)}):\n${lines.join('\n')}\n\nRecommended Action:\nFreeze reorders on Overstock SKUs until stock drops below 3x ROP, and negotiate supplier returns or combo clearance offers on Dead Stock.`;
  }

  // Q4: What are my biggest inventory risks?
  if (q.includes('expir') || q.includes('risk') || businessType === 'pharmacy') {
    const expired = expiringItems.filter((i) => i.is_expired);
    const soon = expiringItems.filter((i) => !i.is_expired);
    const topCritical = criticalItems
      .slice(0, 3)
      .map((i) => `${i.name} (${i.sku}, ${i.stock} left, ${i.supplier})`)
      .join('; ');
    const topExpiring = expiringItems
      .slice(0, 3)
      .map((i) =>
        i.is_expired
          ? `${i.name} (${i.sku}, EXPIRED ${Math.abs(i.expiry_days_left ?? 0)}d ago, ${formatINR(i.inventory_value)}, ${i.supplier})`
          : `${i.name} (${i.sku}, ${i.expiry_days_left}d left, ${formatINR(i.inventory_value)}, ${i.supplier})`
      )
      .join('; ');

    return `Calculated Facts (${metrics.totalSkus} SKUs · Total Value ${formatINR(metrics.totalInventoryValue)}):\n• Critical / Stockout Risk: ${metrics.criticalCount} SKUs (${metrics.stockoutCount} at 0 stock)${topCritical ? ` — Top: ${topCritical}` : ''}.\n• Reorder Needed: ${metrics.reorderCount} SKUs (Combined Est. PO Spend: ${formatINR(metrics.estimatedPoSpend)} across ${metrics.totalReorderActionCount} PO SKUs).\n• Expiry Risk: ${metrics.expiryRiskCount} SKUs worth ${formatINR(metrics.expiryRiskValue)} (${expired.length} expired, ${soon.length} expiring soon)${topExpiring ? ` — Watch: ${topExpiring}` : ''}.\n• Excess / Idle Capital: ${metrics.overstockCount} Overstock (${formatINR(metrics.overstockValue)}) + ${metrics.deadStockCount} Dead Stock (${formatINR(metrics.deadStockValue)}).\n\nRecommended Action:\nQuarantine any expired batches immediately (never sell or dispense expired items), run FEFO on expiring stock, and release POs for Critical SKUs.`;
  }

  return `Calculated Facts (${metrics.totalSkus} SKUs, Total Value ${formatINR(metrics.totalInventoryValue)}):\n• Critical: ${metrics.criticalCount} | Reorder Now: ${metrics.reorderCount}\n• Expiring Soon: ${metrics.expiryRiskCount} (${formatINR(metrics.expiryRiskValue)} at risk, ${metrics.expiredCount} expired)\n• Overstock: ${metrics.overstockCount} (${formatINR(metrics.overstockValue)}) | Dead Stock: ${metrics.deadStockCount} (${formatINR(metrics.deadStockValue)})\n• Estimated Reorder Spend: ${formatINR(metrics.estimatedPoSpend)}`;
}
