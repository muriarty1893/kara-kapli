import { describe, expect, it } from 'vitest';
import { planCostChanges, purchaseLinesError } from './purchase';
import type { Product, SaleItem } from './types';

const product = (over: Partial<Product>): Product => ({
  id: 'p1', createdAt: 1, updatedAt: 1, deletedAt: null, name: 'Vida', price: 8550, cost: 6000, unit: 'paket', group: '', code: '', note: '', priceUpdatedAt: 1, ...over,
});
const line = (productId: string | null, unitPrice: number): SaleItem => ({ productId, name: productId ?? 'Diğer', qty: 2, unit: 'adet', unitPrice });

describe('planCostChanges', () => {
  it('lists products whose purchase price differs from the cost', () => {
    expect(planCostChanges([line('p1', 6600)], [product({})])).toEqual([
      { productId: 'p1', name: 'Vida', oldCost: 6000, newCost: 6600, pct: 10, newPrice: 9400 },
    ]);
  });

  it('skips unchanged, free and deleted lines', () => {
    const products = [product({}), product({ id: 'p2', deletedAt: 5 })];
    expect(planCostChanges([line('p1', 6000), line(null, 500), line('p2', 100), line('p1', 0)], products)).toEqual([]);
  });

  it('product without a cost gets pct null and price unchanged', () => {
    expect(planCostChanges([line('p1', 7000)], [product({ cost: null })])).toEqual([
      { productId: 'p1', name: 'Vida', oldCost: null, newCost: 7000, pct: null, newPrice: 8550 },
    ]);
  });

  it('raise uses priceStep rounding (8550 at +10% → 9400)', () => {
    const [c] = planCostChanges([line('p1', 6600)], [product({})]);
    expect(c.newPrice).toBe(9400);
  });

  it('the last line wins when a product appears twice', () => {
    expect(planCostChanges([line('p1', 6300), line('p1', 6600)], [product({})])[0].newCost).toBe(6600);
  });
});

describe('purchaseLinesError', () => {
  it('asks for products when the cart is empty', () => {
    expect(purchaseLinesError([])).toBe('Ürün ekleyin.');
  });
  it('asks for the price when a line has none', () => {
    expect(purchaseLinesError([line('p1', 6600), line('p2', 0)])).toBe('Fiyatı yazılmamış ürün var: p2. Satıra dokunup alış fiyatını yazın.');
  });
  it('is null when every line has a price', () => {
    expect(purchaseLinesError([line('p1', 6600)])).toBeNull();
  });
});
