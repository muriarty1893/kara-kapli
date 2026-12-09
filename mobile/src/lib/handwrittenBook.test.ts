import { describe, expect, it } from 'vitest';
import { bookedEntryId, bookPlan } from './handwrittenBook';
import type { Meaning, MeantLine } from './inkInterpret';
import type { Product } from './types';

const musluk = { id: 'm', name: 'Musluk', unit: 'adet', cost: 9000, price: 15000 } as Product;
const ctx = { date: '2026-12-05', receiptId: 'h1', products: [musluk], salesCategoryId: 'cat-satis' };

const l = (row: number, kind: MeantLine['kind'], n: Partial<MeantLine>): MeantLine => ({
  row, kind, method: null, item: '', productId: null, qty: null, price: null, amount: null, check: false, ...n,
});
const meaning = (lines: MeantLine[], marks: string[] = [], partyId: string | null = 'p1'): Meaning => ({ name: 'Ahmet', partyId, lines, sold: 0, paid: 0, marks });

describe('bookPlan', () => {
  it('makes one veresiye sale with the lines, pointing back to the receipt', () => {
    const plan = bookPlan(
      meaning([
        l(0, 'satis', { item: 'Musluk', productId: 'm', qty: 2, price: 15000, amount: 30000 }),
        l(1, 'satis', { item: 'Teflon', qty: 3, price: 2500, amount: 7500 }),
      ]),
      ctx,
    );
    expect(plan).toHaveLength(1);
    expect(plan[0].role).toBe('satis');
    expect(plan[0].entry).toMatchObject({ type: 'veresiye', amount: 37500, partyId: 'p1', date: '2026-12-05', categoryId: 'cat-satis', handwrittenId: 'h1', check: false, note: 'Elle fiş' });
    expect(plan[0].entry.items).toEqual([
      { productId: 'm', name: 'Musluk', qty: 2, unit: 'adet', unitPrice: 15000, unitCost: 9000 },
      { productId: null, name: 'Teflon', qty: 3, unit: 'adet', unitPrice: 2500, unitCost: null },
    ]);
  });

  it('books returns as one iade and payments as one tahsilat per way of paying', () => {
    const plan = bookPlan(
      meaning([
        l(0, 'satis', { item: 'Musluk', productId: 'm', qty: 1, price: 15000, amount: 15000 }),
        l(1, 'iade', { item: 'musluk', productId: 'm', qty: 1, price: 15000, amount: 15000 }),
        l(2, 'tahsilat', { method: 'nakit', amount: 5000 }),
        l(3, 'tahsilat', { method: 'nakit', amount: 1000 }),
        l(4, 'tahsilat', { method: 'kart', amount: 2000 }),
      ]),
      ctx,
    );
    expect(plan.map((p) => [p.role, p.entry.type, p.entry.amount, p.entry.method])).toEqual([
      ['satis', 'veresiye', 15000, null],
      ['iade', 'iade', 15000, null],
      ['tahsilat:nakit', 'tahsilat', 6000, 'nakit'],
      ['tahsilat:kart', 'tahsilat', 2000, 'kart'],
    ]);
  });

  it('trusts the written Tutarı when a row does not add up, works out an empty one, and carries the mark', () => {
    const plan = bookPlan(
      meaning(
        [
          l(0, 'satis', { item: 'Vana', qty: 2, price: 10000, amount: 25000, check: true }),
          l(1, 'satis', { item: 'Dirsek', qty: 4, price: 2500 }),
          l(2, 'satis', { item: 'Okunmayan' }),
        ],
        ['1. satır tutmuyor ya da okunamadı'],
        null,
      ),
      ctx,
    );
    expect(plan[0].entry).toMatchObject({ amount: 35000, partyId: null, check: true });
    expect(plan[0].entry.items?.map((i) => [i.name, i.qty, i.unitPrice])).toEqual([
      ['Vana', 2, 12500],
      ['Dirsek', 4, 2500],
    ]);
  });

  it('makes nothing from an empty table', () => {
    expect(bookPlan(meaning([]), ctx)).toEqual([]);
  });
});

describe('bookedEntryId', () => {
  it('is the same on every phone for one receipt and role, so two phones reading it make one sale', () => {
    expect(bookedEntryId('r1', 'satis')).toBe(bookedEntryId('r1', 'satis'));
    expect(bookedEntryId('r1', 'tahsilat:nakit')).toBe('fis-r1-tahsilat-nakit');
  });

  it('differs per role and per receipt', () => {
    const ids = [bookedEntryId('r1', 'satis'), bookedEntryId('r1', 'iade'), bookedEntryId('r1', 'tahsilat:kart'), bookedEntryId('r2', 'satis')];
    expect(new Set(ids).size).toBe(4);
  });
});
