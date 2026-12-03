import { describe, expect, it, vi } from 'vitest';

import { buildDemo, fillDemoCosts } from './demo';
import { grossProfit, itemsTotal } from './ledger';
import { stockLevels } from './stock';
import type { Entry, Product } from './types';

// vi.mock is hoisted above the imports by vitest.
let n = 0;
vi.mock('./ids', () => ({ newId: () => `id${++n}` }));

describe('example data', () => {
  const demo = buildDemo('2026-12-03', []);
  const products = demo.products!;
  const entries = demo.entries!;

  it('has costs on its products and sale lines, so the profit report shows something', () => {
    expect(products.filter((p) => p.cost).length).toBeGreaterThan(10);
    expect(products.every((p) => p.cost === null || p.cost! < p.price)).toBe(true);
    const lines = entries.filter((e) => e.type === 'gelir' || e.type === 'veresiye').flatMap((e) => e.items ?? []);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l.unitCost).toBe(products.find((p) => p.id === l.productId)!.cost ?? null);
    expect(grossProfit(entries, '0000-01-01', '9999-12-31').profit).toBeGreaterThan(0);
  });

  it('demo has tracked stock and one product needs a count', () => {
    const levels = stockLevels(demo.stockCounts!, entries);
    expect(levels.size).toBeGreaterThan(10);
    expect(levels.size).toBeLessThan(products.length);
    expect([...levels.values()].some((l) => l.needsCount)).toBe(true);
    expect(demo.stockCounts!.every((c) => c.demo)).toBe(true);
  });

  it('itemised demo purchases total their lines', () => {
    const purchases = entries.filter((e) => e.type === 'alis' && e.items?.length);
    expect(purchases.length).toBeGreaterThan(3);
    for (const e of purchases) expect(e.amount).toBe(itemsTotal(e.items!));
  });

  it('fills in costs on example data saved before costs existed, and nothing else', () => {
    const strip = (p: Product): Product => {
      const { cost: _c, ...rest } = p;
      return rest as Product;
    };
    const old = {
      products: [...products.map(strip), { ...strip(products[0]), id: 'mine', demo: false }, { ...products[1], id: 'cleared', cost: null }],
      entries: entries.map((e): Entry => (e.items ? { ...e, items: e.items.map(({ unitCost: _u, ...i }) => i) } : e)),
    };
    const filled = fillDemoCosts(old);
    expect(filled.products.map((p) => p.id).sort()).toEqual(products.map((p) => p.id).sort());
    expect(filled.products.find((p) => p.id === products[0].id)!.cost).toBe(products[0].cost);
    expect(filled.entries.length).toBe(entries.filter((e) => e.items?.length).length);
    expect(grossProfit(filled.entries, '0000-01-01', '9999-12-31')).toEqual(grossProfit(entries.filter((e) => e.items?.length), '0000-01-01', '9999-12-31'));
    // Running it again changes nothing.
    expect(fillDemoCosts({ products: filled.products, entries: filled.entries })).toEqual({ products: [], entries: [] });
  });
});
