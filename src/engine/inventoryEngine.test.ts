import { describe, it, expect } from 'vitest';
import {
  MAX_CSV_FILE_SIZE_BYTES,
  validateCsvFileMeta,
  sanitizeUserText,
  parseCsv,
  validateCsvHeaders,
  validateRows,
  avgDailyDemand,
  safetyStock,
  reorderPoint,
  orderQuantity,
  daysOfCover,
  selectInventoryMetrics,
  classifyABC,
  calculateExpiryDays,
  determineItemStatus,
  getRecommendationWhy,
  processInventory,
  buildPurchaseOrder,
  exportInventoryToCsv,
  generateDeterministicCopilotFallback,
} from './inventoryEngine';

describe('Inventory Engine Unit Tests', () => {
  describe('parseCsv & validateCsvHeaders', () => {
    it('parses valid CSV correctly', () => {
      const csv = 'sku,name,stock,unit_cost,price,lead_time_days\nSKU1,Rice,10,50,60,3';
      const result = parseCsv(csv);
      expect(result.rawRows).toHaveLength(1);
      expect(result.rawRows[0].sku).toBe('SKU1');
      expect(result.rawRows[0].stock).toBe(10);
      expect(validateCsvHeaders(result.fields)).toEqual([]);
    });

    it('detects missing required columns', () => {
      const csv = 'sku,name,stock\nSKU1,Rice,10';
      const result = parseCsv(csv);
      const headerErrors = validateCsvHeaders(result.fields);
      expect(headerErrors.length).toBeGreaterThan(0);
      expect(headerErrors[0]).toContain('unit_cost');
    });

    it('handles empty or malformed CSV gracefully', () => {
      const result = parseCsv('');
      expect(result.rawRows).toEqual([]);
      expect(validateCsvHeaders(result.fields).length).toBeGreaterThan(0);

      const malformed = parseCsv('"""unclosed quote,bad');
      expect(malformed.errors.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('validateRows', () => {
    it('validates correct rows and passes valid items including optional supplier and batch_no', () => {
      const rows = [
        {
          sku: 'A1',
          name: 'Item 1',
          stock: 20,
          unit_cost: 10,
          price: 15,
          lead_time_days: 2,
          daily_sales: '5, 6',
          supplier: 'Metro',
          batch_no: 'B12',
        },
      ];
      const { validItems, errors } = validateRows(rows);
      expect(validItems).toHaveLength(1);
      expect(errors).toHaveLength(0);
      expect(validItems[0].stock).toBe(20);
      expect(validItems[0].supplier).toBe('Metro');
      expect(validItems[0].batch_no).toBe('B12');
    });

    it('validates CSV file extension and 1 MB size limit', () => {
      expect(validateCsvFileMeta({ name: 'store.csv', size: 1024 })).toBeNull();
      expect(validateCsvFileMeta({ name: 'store.xlsx', size: 1024 })).toContain('.csv');
      expect(validateCsvFileMeta({ name: 'empty.csv', size: 0 })).toContain('empty');
      expect(validateCsvFileMeta({ name: 'huge.csv', size: MAX_CSV_FILE_SIZE_BYTES + 1 })).toContain('1 MB');
    });

    it('rejects rows with missing sku, negative numbers, negative daily_sales, invalid dates, or duplicate SKUs', () => {
      const rows = [
        { sku: '', name: 'Missing SKU', stock: 10, unit_cost: 5, price: 10, lead_time_days: 2 },
        { sku: 'A2', name: 'Negative Stock', stock: -5, unit_cost: 5, price: 10, lead_time_days: 2 },
        { sku: 'A3', name: 'Negative Cost', stock: 5, unit_cost: -1, price: 10, lead_time_days: 2 },
        { sku: 'A3B', name: 'Negative Price', stock: 5, unit_cost: 5, price: -10, lead_time_days: 2 },
        { sku: 'A3C', name: 'Negative Lead', stock: 5, unit_cost: 5, price: 10, lead_time_days: -2 },
        { sku: 'A3D', name: 'Negative Sales', stock: 5, unit_cost: 5, price: 10, lead_time_days: 2, daily_sales: '4, -1' },
        { sku: 'A4', name: 'Bad Expiry', stock: 5, unit_cost: 5, price: 10, lead_time_days: 2, expiry_date: 'not-a-date' },
        { sku: 'A4B', name: 'Rollover Expiry', stock: 5, unit_cost: 5, price: 10, lead_time_days: 2, expiry_date: '2025-02-31' },
        { sku: 'A5', name: 'Valid Item', stock: 5, unit_cost: 5, price: 10, lead_time_days: 2 },
        { sku: 'a5', name: 'Duplicate Item', stock: 5, unit_cost: 5, price: 10, lead_time_days: 2 },
      ];
      const { validItems, errors } = validateRows(rows);
      expect(validItems).toHaveLength(1);
      expect(errors).toHaveLength(9);
    });

    it('handles empty input array and strips control characters from text', () => {
      const { validItems, errors } = validateRows([]);
      expect(validItems).toEqual([]);
      expect(errors).toEqual([]);
      expect(sanitizeUserText('hello\u0000\u0007 world\nnext')).toBe('hello world next');
    });
  });

  describe('avgDailyDemand', () => {
    it('calculates average from array', () => {
      expect(avgDailyDemand([2, 4, 6])).toBe(4);
    });

    it('handles single number input', () => {
      expect(avgDailyDemand(10)).toBe(10);
    });

    it('handles zero, negative, or empty demand', () => {
      expect(avgDailyDemand([])).toBe(0);
      expect(avgDailyDemand(0)).toBe(0);
      expect(avgDailyDemand(-5)).toBe(0);
      expect(avgDailyDemand(Number.NaN)).toBe(0);
    });
  });

  describe('safetyStock & reorderPoint', () => {
    it('calculates safety stock correctly with and without buffer %', () => {
      const base = safetyStock(5, 4);
      const buffered = safetyStock(5, 4, 50);
      expect(base).toBeGreaterThan(0);
      expect(buffered).toBeGreaterThan(base);
    });

    it('handles zero demand or lead time in safety stock', () => {
      expect(safetyStock(0, 4)).toBe(0);
      expect(safetyStock(5, 0)).toBe(0);
    });

    it('calculates reorder point correctly', () => {
      const rp = reorderPoint(5, 4, 10);
      expect(rp).toBe(30);
      expect(reorderPoint(0, 4, 0)).toBe(0);
    });
  });

  describe('orderQuantity & daysOfCover', () => {
    it('calculates order quantity for positive demand', () => {
      const qty = orderQuantity(5, 100, 2, 25);
      expect(qty).toBeGreaterThan(0);
    });

    it('returns minimum batch when demand is zero', () => {
      const qty = orderQuantity(0, 100, 0, 0);
      expect(qty).toBe(10);
    });

    it('computes days of cover accurately including zero-demand edge cases', () => {
      expect(daysOfCover(20, 5)).toBe(4);
      expect(daysOfCover(0, 5)).toBe(0);
      expect(daysOfCover(15, 0)).toBe(999);
      expect(daysOfCover(0, 0)).toBe(0);
    });
  });

  describe('classifyABC', () => {
    it('classifies items into A, B, C based on consumption value', () => {
      const items = [
        { sku: 'HIGH', annual_consumption_value: 100000 },
        { sku: 'MID', annual_consumption_value: 20000 },
        { sku: 'LOW', annual_consumption_value: 5000 },
      ];
      const result = classifyABC(items);
      expect(result['HIGH']).toBe('A');
      expect(result['LOW']).toBe('C');
    });

    it('handles zero consumption value', () => {
      const items = [{ sku: 'ZERO', annual_consumption_value: 0 }];
      const result = classifyABC(items);
      expect(result['ZERO']).toBe('C');
    });
  });

  describe('determineItemStatus & Pharmacy Expiry Rules', () => {
    it('detects Expiring Soon status using custom warning window', () => {
      expect(determineItemStatus(10, 20, 5, 4, 15)).toBe('Expiring Soon');
      expect(determineItemStatus(10, 20, 5, 4, 45, 30)).toBe('Reorder Now');
      expect(determineItemStatus(25, 20, 5, 4, 45, 30)).toBe('Healthy');
      expect(determineItemStatus(25, 20, 5, 4, 45, 60)).toBe('Expiring Soon');
    });

    it('detects Critical, Reorder Now, Dead Stock, Overstock, and Healthy', () => {
      expect(determineItemStatus(0, 20, 5, 4, 100)).toBe('Critical');
      expect(determineItemStatus(3, 20, 5, 4, 100)).toBe('Critical');
      expect(determineItemStatus(15, 20, 5, 4, 100)).toBe('Reorder Now');
      expect(determineItemStatus(50, 0, 0, 0, 200)).toBe('Dead Stock');
      expect(determineItemStatus(100, 10, 2, 2, 200)).toBe('Overstock');
      expect(determineItemStatus(25, 20, 5, 4, 200)).toBe('Healthy');
    });

    it('never recommends selling expired products', () => {
      const why = getRecommendationWhy('Expiring Soon', 10, 5, 2, -4, 5, 2, 'Pharmacy', 'pharmacy');
      expect(why.toLowerCase()).toContain('do not sell');
      expect(why.toLowerCase()).toContain('expired');
    });
  });

  describe('processInventory, What-If & Edge Cases', () => {
    it('handles empty inventory array cleanly', () => {
      const summary = processInventory([]);
      expect(summary.totalItems).toBe(0);
      expect(summary.totalStockValue).toBe(0);
      expect(summary.items).toEqual([]);
    });

    it('processes huge numbers without crashing', () => {
      const hugeInput = [
        {
          sku: 'HUGE-1',
          name: 'Super Expensive Gold Bar',
          stock: 999999999,
          unit_cost: 1000000,
          price: 1200000,
          lead_time_days: 30,
          daily_sales: 100,
          category: 'Luxury',
        },
      ];
      const summary = processInventory(hugeInput);
      expect(summary.totalItems).toBe(1);
      expect(summary.totalStockValue).toBeGreaterThan(0);
    });

    it('recalculates safety stock, reorder point, and demand in What-If simulation', () => {
      const input = [
        {
          sku: 'S1',
          name: 'Atta',
          stock: 15,
          unit_cost: 300,
          price: 350,
          lead_time_days: 2,
          daily_sales: 5,
        },
      ];
      const base = processInventory(input);
      const sim = processInventory(input, {
        whatIf: { leadTimeDeltaDays: 4, demandChangePercent: 50, safetyStockBufferPercent: 25 },
        businessType: 'kirana',
      });
      expect(sim.items[0].avg_daily_demand).toBeGreaterThan(base.items[0].avg_daily_demand);
      expect(sim.items[0].safety_stock).toBeGreaterThan(base.items[0].safety_stock);
      expect(sim.items[0].reorder_point).toBeGreaterThan(base.items[0].reorder_point);
    });
  });

  describe('buildPurchaseOrder & CSV Export & Deterministic Fallback', () => {
    it('builds purchase order grouped by supplier', () => {
      const summary = processInventory([
        {
          sku: 'C1',
          name: 'Critical Item 1',
          stock: 0,
          unit_cost: 50,
          price: 70,
          lead_time_days: 2,
          daily_sales: 5,
          supplier: 'Supplier A',
        },
        {
          sku: 'C2',
          name: 'Critical Item 2',
          stock: 1,
          unit_cost: 100,
          price: 130,
          lead_time_days: 3,
          daily_sales: 4,
          supplier: 'Supplier B',
        },
      ]);
      const po = buildPurchaseOrder(summary.items);
      expect(po.itemsToOrder).toHaveLength(2);
      expect(po.groupedBySupplier).toHaveLength(2);
      expect(po.totalPurchaseCost).toBeGreaterThan(0);
    });

    it('exports inventory items back into valid re-importable CSV', () => {
      const items = [
        {
          sku: 'EXP1',
          name: 'Tata Salt, 1kg',
          stock: 10,
          unit_cost: 20,
          price: 25,
          lead_time_days: 2,
          daily_sales: [3, 4],
          category: 'Staples',
          supplier: 'Tata Agency',
        },
      ];
      const csv = exportInventoryToCsv(items);
      const parsed = parseCsv(csv);
      expect(validateCsvHeaders(parsed.fields)).toEqual([]);
      const validated = validateRows(parsed.rawRows);
      expect(validated.validItems).toHaveLength(1);
      expect(validated.validItems[0].name).toBe('Tata Salt, 1kg');
    });

    it('computes unified metrics via selectInventoryMetrics consistent with PO calculation', () => {
      const futureIso = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
      const pastIso = new Date(Date.now() - 3 * 86400000).toISOString().split('T')[0];
      const summary = processInventory([
        {
          sku: 'CR1',
          name: 'Critical Oil',
          stock: 0,
          unit_cost: 120,
          price: 150,
          lead_time_days: 3,
          daily_sales: 5,
          supplier: 'Adani Depot',
        },
        {
          sku: 'EXP1',
          name: 'Expired Med',
          stock: 4,
          unit_cost: 50,
          price: 80,
          lead_time_days: 2,
          expiry_date: pastIso,
          daily_sales: 2,
          category: 'Pharmacy',
          supplier: 'Cipla Care',
        },
        {
          sku: 'SOON1',
          name: 'Soon Med',
          stock: 10,
          unit_cost: 25,
          price: 40,
          lead_time_days: 2,
          expiry_date: futureIso,
          daily_sales: 3,
          category: 'Pharmacy',
          supplier: 'Sun Pharma',
        },
      ]);
      const metrics = selectInventoryMetrics(summary);
      const po = buildPurchaseOrder(summary.items);
      expect(metrics.totalSkus).toBe(3);
      expect(metrics.criticalCount).toBe(1);
      expect(metrics.expiryRiskCount).toBe(2);
      expect(metrics.expiredCount).toBe(1);
      expect(metrics.estimatedPoSpend).toBe(po.totalPurchaseCost);
      expect(calculateExpiryDays(pastIso)).toBeLessThan(0);
    });

    it('generates complete deterministic fallback answers for all 5 suggested questions', () => {
      const pastIso = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0];
      const summary = processInventory([
        {
          sku: 'C1',
          name: 'Critical Coffee',
          stock: 0,
          unit_cost: 200,
          price: 250,
          lead_time_days: 3,
          daily_sales: 4,
          supplier: 'Nestle Hub',
        },
        {
          sku: 'OV1',
          name: 'Overstock Chana Dal',
          stock: 200,
          unit_cost: 100,
          price: 130,
          lead_time_days: 2,
          daily_sales: 1,
          supplier: 'Tata Agency',
        },
        {
          sku: 'EX1',
          name: 'Expired Syrup',
          stock: 5,
          unit_cost: 80,
          price: 110,
          lead_time_days: 2,
          expiry_date: pastIso,
          daily_sales: 2,
          category: 'Pharmacy',
          supplier: 'Cipla Care',
        },
      ]);

      const q1 = generateDeterministicCopilotFallback('Which products should I reorder first?', summary);
      expect(q1).toContain('Critical Coffee');
      expect(q1).toContain('Nestle Hub');
      expect(q1).toContain('Calculated Facts');

      const q2 = generateDeterministicCopilotFallback('Where am I spending too much on inventory?', summary);
      expect(q2).toContain('Overstock Chana Dal');
      expect(q2).toContain('Tata Agency');

      const q3 = generateDeterministicCopilotFallback('Which products have excess stock?', summary);
      expect(q3).toContain('Overstock Chana Dal');

      const q4 = generateDeterministicCopilotFallback('What are my biggest inventory risks?', summary);
      expect(q4).toContain('Expired Syrup');
      expect(q4).toContain('never sell');

      const q5 = generateDeterministicCopilotFallback('Which products need immediate attention?', summary);
      expect(q5).toContain('Critical Coffee');
      expect(q5).toContain('Expired Syrup');
    });
  });
});
