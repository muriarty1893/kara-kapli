import { bumpPrice, priceStep } from './ledger';
import type { Kurus, Product, SaleItem } from './types';

/** One product whose cost price would change after a purchase, with the matching price raise. */
export interface CostChange {
  productId: string;
  name: string;
  oldCost: Kurus | null;
  newCost: Kurus;
  /** Rounded % change of the cost; null when the product had no cost, so there is no raise to copy. */
  pct: number | null;
  /** The selling price raised by `pct` with the usual rounding; the current price when `pct` is null. */
  newPrice: Kurus;
}

/**
 * After an itemised purchase: the products whose purchase price differs from their saved cost.
 * Free lines, deleted products and zero prices are skipped; for a product bought on two lines the
 * last line's price counts.
 */
export function planCostChanges(items: SaleItem[], products: Product[]): CostChange[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const last = new Map<string, Kurus>();
  for (const i of items) if (i.productId && i.unitPrice > 0) last.set(i.productId, i.unitPrice);
  const out: CostChange[] = [];
  for (const [id, newCost] of last) {
    const p = byId.get(id);
    if (!p || p.deletedAt !== null) continue;
    const oldCost = p.cost ?? null;
    if (oldCost === newCost) continue;
    const pct = oldCost && oldCost > 0 ? Math.round(((newCost - oldCost) / oldCost) * 1000) / 10 : null;
    out.push({ productId: id, name: p.name, oldCost, newCost, pct, newPrice: pct === null ? p.price : bumpPrice(p.price, pct, priceStep(p.price)) });
  }
  return out;
}

/** Why an itemised purchase can't be saved yet, in his words; null when it can. */
export function purchaseLinesError(items: SaleItem[]): string | null {
  if (items.length === 0) return 'Ürün ekleyin.';
  const unpriced = items.find((i) => i.unitPrice <= 0);
  return unpriced ? `Fiyatı yazılmamış ürün var: ${unpriced.name}. Satıra dokunup alış fiyatını yazın.` : null;
}
