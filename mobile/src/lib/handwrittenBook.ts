/**
 * Turns the meaning of a handwritten receipt (inkInterpret.ts) into ledger records, without asking:
 * the goods as one veresiye sale, goods brought back as one iade, and payments as one tahsilat per
 * way of paying. Every record is dated as the receipt and points back to it.
 */
import type { MeantLine, Meaning } from './inkInterpret';
import type { Entry, ISODate, Kurus, PayMethod, Product, SaleItem } from './types';

export type BookRole = 'satis' | 'iade' | `tahsilat:${PayMethod}`;

export type BookedEntry = Omit<Entry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/**
 * The id of the record a receipt books for one role. Fixed, not random: two phones of a shop that both
 * read the same receipt write the same records, and sync merges them into one instead of a second sale.
 */
export function bookedEntryId(receiptId: string, role: string): string {
  return `fis-${receiptId}-${role.replace(/[^a-zA-Z0-9]/g, '-')}`;
}

export const HANDWRITTEN_NOTE = 'Elle fiş';

/** A line's sum as written; worked out from Miktar × Birim fiyatı when Tutarı was left empty. */
function lineAmount(l: MeantLine): Kurus | null {
  if (l.amount !== null) return l.amount;
  if (l.price !== null) return Math.round((l.qty ?? 1) * l.price);
  return null;
}

/**
 * One product line. The written Tutarı is what the customer was charged, so when a row does not
 * add up (it is then marked) the unit price follows the Tutarı.
 */
function itemOf(l: MeantLine, amount: Kurus, products: Map<string, Product>): SaleItem {
  const qty = l.qty && l.qty > 0 ? l.qty : 1;
  const fits = l.price !== null && Math.abs(Math.round(qty * l.price) - amount) <= 1;
  const p = l.productId ? products.get(l.productId) : undefined;
  return {
    productId: p?.id ?? null,
    name: p?.name ?? (l.item.trim() || 'Elle fiş satırı'),
    qty,
    unit: p?.unit ?? 'adet',
    unitPrice: fits ? l.price! : Math.round(amount / qty),
    unitCost: p?.cost ?? null,
  };
}

export function bookPlan(
  m: Meaning,
  ctx: { date: ISODate; receiptId: string; products: Product[]; salesCategoryId: string | null },
): { role: BookRole; entry: BookedEntry }[] {
  const products = new Map(ctx.products.map((p) => [p.id, p]));
  const check = m.marks.length > 0;
  const base = { date: ctx.date, partyId: m.partyId, kdvRate: null, note: HANDWRITTEN_NOTE, chequeId: null, handwrittenId: ctx.receiptId, check };
  const out: { role: BookRole; entry: BookedEntry }[] = [];

  for (const kind of ['satis', 'iade'] as const) {
    const items: SaleItem[] = [];
    for (const l of m.lines.filter((x) => x.kind === kind)) {
      const amount = lineAmount(l);
      if (amount !== null && amount > 0) items.push(itemOf(l, amount, products));
    }
    if (!items.length) continue;
    const amount = items.reduce((s, i) => s + Math.round(i.qty * i.unitPrice), 0);
    out.push({
      role: kind,
      entry: { ...base, type: kind === 'satis' ? 'veresiye' : 'iade', amount, categoryId: ctx.salesCategoryId, method: null, items },
    });
  }

  const paid = new Map<PayMethod, Kurus>();
  for (const l of m.lines.filter((x) => x.kind === 'tahsilat')) {
    const amount = lineAmount(l);
    if (amount !== null && amount > 0) paid.set(l.method ?? 'nakit', (paid.get(l.method ?? 'nakit') ?? 0) + amount);
  }
  for (const [method, amount] of paid) {
    out.push({ role: `tahsilat:${method}`, entry: { ...base, type: 'tahsilat', amount, categoryId: null, method, items: null } });
  }
  return out;
}
