import { BusinessType, InventorySummary } from '../engine/types';
import {
  generateDeterministicCopilotFallback,
  sanitizeUserText,
  selectInventoryMetrics,
} from '../engine/inventoryEngine';

export interface CopilotResponse {
  answer: string;
  isFallback: boolean;
  isDemo?: boolean;
  cached?: boolean;
  error?: string;
}

export interface AskCopilotOptions {
  bypassCache?: boolean;
  demoMode?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
}

const FRIENDLY_FALLBACK_NOTICE = 'Live AI is busy, showing instant calculated insights';
const DEFAULT_FETCH_TIMEOUT_MS = 28000;
const DEFAULT_CLIENT_RETRIES = 2;
const MAX_CACHE_ENTRIES = 100;

const copilotAnswerCache = new Map<string, CopilotResponse>();

export function clearCopilotCache(): void {
  copilotAnswerCache.clear();
}

export function isDemoModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

export function computeInventoryHash(summary: InventorySummary, businessType: BusinessType): string {
  const metrics = selectInventoryMetrics(summary);
  const signature = [
    businessType,
    metrics.totalSkus,
    metrics.totalInventoryValue,
    metrics.criticalCount,
    metrics.reorderCount,
    metrics.overstockCount,
    metrics.expiryRiskCount,
    metrics.estimatedPoSpend,
    ...summary.items.map(
      (i) => `${i.sku}:${i.stock}:${i.reorder_point}:${i.status}:${i.suggested_order_qty}:${i.expiry_days_left ?? 'n'}`
    ),
  ].join('|');

  // FNV-1a 32-bit hash
  let hash = 0x811c9dc5;
  for (let idx = 0; idx < signature.length; idx++) {
    hash ^= signature.charCodeAt(idx);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function setCachedAnswer(key: string, value: CopilotResponse): void {
  if (copilotAnswerCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = copilotAnswerCache.keys().next().value;
    if (firstKey !== undefined) {
      copilotAnswerCache.delete(firstKey);
    }
  }
  copilotAnswerCache.set(key, value);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function askGeminiCopilot(
  question: string,
  summary: InventorySummary,
  businessType: BusinessType = 'kirana',
  options: AskCopilotOptions = {}
): Promise<CopilotResponse> {
  const cleaned = sanitizeUserText(question, 500);
  if (!cleaned) {
    return {
      answer: 'Please enter a non-empty question.',
      isFallback: true,
      error: FRIENDLY_FALLBACK_NOTICE,
    };
  }

  const demoActive = options.demoMode ?? isDemoModeEnabled();
  if (demoActive) {
    return {
      answer: generateDeterministicCopilotFallback(cleaned, summary, businessType),
      isFallback: false,
      isDemo: true,
    };
  }

  const invHash = computeInventoryHash(summary, businessType);
  const cacheKey = `${businessType}::${cleaned.toLowerCase()}::${invHash}`;

  if (!options.bypassCache) {
    const cached = copilotAnswerCache.get(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }
  }

  const metrics = selectInventoryMetrics(summary);

  // Send ONLY the computed summary JSON — never raw CSV
  const computedSummaryPayload = {
    totalItems: metrics.totalSkus,
    totalStockValue: metrics.totalInventoryValue,
    criticalCount: metrics.criticalCount,
    reorderCount: metrics.reorderCount,
    expiringCount: metrics.expiryRiskCount,
    expiredCount: metrics.expiredCount,
    expiringStockValue: metrics.expiryRiskValue,
    deadStockCount: metrics.deadStockCount,
    overstockCount: metrics.overstockCount,
    overstockValue: metrics.overstockValue,
    healthyCount: metrics.healthyCount,
    estimatedReorderSpend: metrics.estimatedPoSpend,
    items: summary.items.map((i) => ({
      sku: i.sku,
      name: i.name,
      category: i.category,
      supplier: i.supplier,
      stock: i.stock,
      unit_cost: i.unit_cost,
      price: i.price,
      inventory_value: i.inventory_value,
      lead_time_days: i.lead_time_days,
      avg_daily_demand: i.avg_daily_demand,
      days_of_stock_left: i.days_of_stock_left,
      safety_stock: i.safety_stock,
      reorder_point: i.reorder_point,
      abc_class: i.abc_class,
      status: i.status,
      expiry_days_left: i.expiry_days_left,
      is_expired: i.is_expired,
      suggested_order_qty: i.suggested_order_qty,
      suggested_order_cost: i.suggested_order_cost,
      recommendation_why: i.recommendation_why,
    })),
  };

  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_CLIENT_RETRIES;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question: cleaned,
          businessType,
          inventorySummary: computedSummaryPayload,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      let data: { answer?: string; retried?: boolean } = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        // If server already performed retries & lighter-model fallback, fall back immediately
        if (data.retried) {
          break;
        }
        if ([429, 500, 502, 503, 504].includes(response.status) && attempt < maxRetries) {
          await sleep(300 * Math.pow(2, attempt) + Math.floor(Math.random() * 200));
          continue;
        }
        break;
      }

      const safeAnswer = typeof data.answer === 'string' ? data.answer.trim() : '';
      if (!safeAnswer) {
        break;
      }

      const result: CopilotResponse = {
        answer: safeAnswer,
        isFallback: false,
      };
      setCachedAnswer(cacheKey, result);
      return result;
    } catch {
      clearTimeout(timeoutId);
      if (attempt < maxRetries) {
        await sleep(300 * Math.pow(2, attempt) + Math.floor(Math.random() * 200));
        continue;
      }
    }
  }

  const fallbackAnswer = generateDeterministicCopilotFallback(cleaned, summary, businessType);
  return {
    answer: fallbackAnswer,
    isFallback: true,
    error: FRIENDLY_FALLBACK_NOTICE,
  };
}
