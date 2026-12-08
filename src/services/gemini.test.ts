import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { processInventory } from '../engine/inventoryEngine';
import { askGeminiCopilot, clearCopilotCache, computeInventoryHash } from './gemini';

describe('Gemini Copilot Service Resilience & Caching', () => {
  const sampleSummary = processInventory([
    {
      sku: 'SKU-TEST-1',
      name: 'Tata Salt 1kg',
      stock: 2,
      unit_cost: 22,
      price: 28,
      lead_time_days: 2,
      daily_sales: [8, 10, 9],
      supplier: 'Tata Consumer Agency',
    },
  ]);

  beforeEach(() => {
    clearCopilotCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falls back to deterministic calculated answer when API returns 503', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'Live AI is busy, showing instant calculated insights', retried: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await askGeminiCopilot('Which products should I reorder first?', sampleSummary, 'kirana');
    expect(res.isFallback).toBe(true);
    expect(res.error).toBe('Live AI is busy, showing instant calculated insights');
    expect(res.answer).toContain('Tata Salt 1kg');
    expect(res.answer).toContain('Tata Consumer Agency');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries transient network failures and falls back cleanly on timeout/error', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    vi.stubGlobal('fetch', fetchMock);

    const res = await askGeminiCopilot('Which products need immediate attention?', sampleSummary, 'kirana', {
      maxRetries: 1,
      timeoutMs: 200,
    });
    expect(res.isFallback).toBe(true);
    expect(res.answer).toContain('Tata Salt 1kg');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('caches live AI responses by question and inventory hash', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ answer: 'Calculated Facts:\n• Order Tata Salt 1kg immediately.' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await askGeminiCopilot('What should I reorder?', sampleSummary, 'kirana');
    const second = await askGeminiCopilot('What should I reorder?', sampleSummary, 'kirana');

    expect(first.isFallback).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.answer).toBe(first.answer);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('forces instant deterministic path without API call in demo mode', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await askGeminiCopilot('Which products should I reorder first?', sampleSummary, 'kirana', {
      demoMode: true,
    });
    expect(res.isDemo).toBe(true);
    expect(res.isFallback).toBe(false);
    expect(res.answer).toContain('Tata Salt 1kg');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('produces distinct inventory hashes when stock changes', () => {
    const modifiedSummary = processInventory([
      {
        sku: 'SKU-TEST-1',
        name: 'Tata Salt 1kg',
        stock: 99,
        unit_cost: 22,
        price: 28,
        lead_time_days: 2,
        daily_sales: [8, 10, 9],
        supplier: 'Tata Consumer Agency',
      },
    ]);
    expect(computeInventoryHash(sampleSummary, 'kirana')).not.toBe(
      computeInventoryHash(modifiedSummary, 'kirana')
    );
  });
});
