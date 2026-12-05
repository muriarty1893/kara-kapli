import { isActive } from './ledger';
import type { Entry, ISODate, StockCount } from './types';

export interface StockLevel {
  qty: number;
  /** A sale took more than was in stock since the last count, so the number can't be trusted. */
  needsCount: boolean;
  countedAt: ISODate;
}

/** Purchases add to stock: credit purchases from a wholesaler and cash purchases (gider). */
export const isPurchase = (e: Entry) => e.type === 'alis' || e.type === 'gider';
const isSale = (e: Entry) => e.type === 'gelir' || e.type === 'veresiye';
/** Goods a customer brought back go back on the shelf. */
const isReturn = (e: Entry) => e.type === 'iade';

/** Orders records by day, then by when they were entered. */
const order = (a: { date: ISODate; createdAt: number }, b: { date: ISODate; createdAt: number }) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Stock per tracked product: the latest count, then the product lines of every later sale (−) and
 * purchase (+), in order. Stock never goes below 0; when a sale would take it there, the product is
 * flagged until the next count. Records dated before the latest count don't count: that count is
 * what was on the shelf.
 */
export function stockLevels(counts: StockCount[], entries: Entry[]): Map<string, StockLevel> {
  const latest = new Map<string, StockCount>();
  for (const c of counts) {
    if (!isActive(c)) continue;
    const prev = latest.get(c.productId);
    if (!prev || order(prev, c) < 0) latest.set(c.productId, c);
  }
  const out = new Map<string, StockLevel>();
  for (const [id, c] of latest) out.set(id, { qty: c.qty, needsCount: false, countedAt: c.date });

  const moving = entries.filter((e) => isActive(e) && e.items?.length && (isSale(e) || isPurchase(e) || isReturn(e))).sort(order);
  for (const e of moving) {
    const sign = isSale(e) ? -1 : 1;
    for (const i of e.items!) {
      if (!i.productId) continue;
      const c = latest.get(i.productId);
      if (!c || order(e, c) <= 0) continue;
      const level = out.get(i.productId)!;
      const next = round3(level.qty + sign * i.qty);
      if (next < 0) {
        level.qty = 0;
        level.needsCount = true;
      } else level.qty = next;
    }
  }
  return out;
}

/** A typed stock quantity: "12", "12,5" or "3.25" (0 allowed). Null when empty or not a quantity. */
export function parseStockQty(text: string): number | null {
  const t = text.trim();
  return /^\d+(?:[.,]\d+)?$/.test(t) ? round3(Number(t.replace(',', '.'))) : null;
}
