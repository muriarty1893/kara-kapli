import { describe, expect, it } from 'vitest';
import { parseStockQty, stockLevels } from './stock';
import type { Entry, EntryType, SaleItem, StockCount } from './types';

let seq = 0;
const count = (productId: string, qty: number, date: string, extra: Partial<StockCount> = {}): StockCount => {
  seq++;
  return { id: `c${seq}`, createdAt: seq, updatedAt: seq, deletedAt: null, productId, qty, date, note: '', ...extra };
};
const line = (productId: string | null, qty: number): SaleItem => ({ productId, name: productId ?? 'Diğer', qty, unit: 'adet', unitPrice: 100 });
const entry = (type: EntryType, date: string, items: SaleItem[], extra: Partial<Entry> = {}): Entry => {
  seq++;
  return {
    id: `e${seq}`, createdAt: seq, updatedAt: seq, deletedAt: null, type, amount: 100, date,
    categoryId: null, partyId: null, method: null, kdvRate: null, note: '', chequeId: null, items, ...extra,
  };
};

describe('stockLevels', () => {
  it('starts from the latest count', () => {
    const levels = stockLevels([count('vida', 10, '2026-12-01'), count('vida', 7, '2026-12-02')], []);
    expect(levels.get('vida')).toEqual({ qty: 7, needsCount: false, countedAt: '2026-12-02' });
  });

  it('sales subtract and purchases add after the count', () => {
    const levels = stockLevels(
      [count('vida', 10, '2026-12-01')],
      [entry('gelir', '2026-12-02', [line('vida', 3)]), entry('veresiye', '2026-12-02', [line('vida', 1)]), entry('alis', '2026-12-03', [line('vida', 5)]), entry('gider', '2026-12-03', [line('vida', 2)])],
    );
    expect(levels.get('vida')?.qty).toBe(13);
  });

  it('stops at 0 and sets needsCount', () => {
    const levels = stockLevels([count('vida', 2, '2026-12-01')], [entry('gelir', '2026-12-02', [line('vida', 5)]), entry('alis', '2026-12-03', [line('vida', 4)])]);
    expect(levels.get('vida')).toEqual({ qty: 4, needsCount: true, countedAt: '2026-12-01' });
  });

  it('a later count clears needsCount', () => {
    const counts = [count('vida', 2, '2026-12-01')];
    const entries = [entry('gelir', '2026-12-02', [line('vida', 5)])];
    counts.push(count('vida', 9, '2026-12-03'));
    expect(stockLevels(counts, entries).get('vida')).toEqual({ qty: 9, needsCount: false, countedAt: '2026-12-03' });
  });

  it('cancelled sales and cancelled counts are ignored (falls back to the previous count)', () => {
    const levels = stockLevels(
      [count('vida', 10, '2026-12-01'), count('vida', 50, '2026-12-02', { deletedAt: 5 })],
      [entry('gelir', '2026-12-03', [line('vida', 4)], { deletedAt: 9 }), entry('gelir', '2026-12-03', [line('vida', 1)])],
    );
    expect(levels.get('vida')).toEqual({ qty: 9, needsCount: false, countedAt: '2026-12-01' });
  });

  it('entries dated before the count are ignored', () => {
    const sale = entry('gelir', '2026-11-30', [line('vida', 4)]);
    const levels = stockLevels([count('vida', 10, '2026-12-01')], [sale]);
    expect(levels.get('vida')?.qty).toBe(10);
  });

  it('same-day order follows createdAt', () => {
    const before = entry('gelir', '2026-12-01', [line('vida', 4)]);
    const c = count('vida', 10, '2026-12-01');
    const after = entry('gelir', '2026-12-01', [line('vida', 3)]);
    expect(stockLevels([c], [before, after]).get('vida')?.qty).toBe(7);
  });

  it('fractional qty (1.5 kg) is kept to 3 decimals', () => {
    const levels = stockLevels([count('civi', 12.5, '2026-12-01')], [entry('gelir', '2026-12-02', [line('civi', 1.5)]), entry('gelir', '2026-12-02', [line('civi', 0.1)])]);
    expect(levels.get('civi')?.qty).toBe(10.9);
  });

  it('products without a count are absent', () => {
    const levels = stockLevels([count('vida', 1, '2026-12-01')], [entry('gelir', '2026-12-02', [line('boya', 1)])]);
    expect([...levels.keys()]).toEqual(['vida']);
  });

  it('lines without productId are ignored', () => {
    const levels = stockLevels([count('vida', 5, '2026-12-01')], [entry('gelir', '2026-12-02', [line(null, 3)])]);
    expect(levels.get('vida')?.qty).toBe(5);
  });
});

describe('parseStockQty', () => {
  it('reads whole and Turkish decimal numbers, including 0', () => {
    expect(['12', '12,5', '0', ' 3.25 ', '1.250'].map(parseStockQty)).toEqual([12, 12.5, 0, 3.25, 1.25]);
  });
  it('is null for empty or invalid text', () => {
    expect(['', '  ', '-2', 'on', '1,2,3'].map(parseStockQty)).toEqual([null, null, null, null, null]);
  });
});

describe('stockLevels, returns', () => {
  it('puts goods a customer brought back on the shelf again', () => {
    const levels = stockLevels([count('vida', 10, '2026-12-01')], [entry('veresiye', '2026-12-02', [line('vida', 3)]), entry('iade', '2026-12-03', [line('vida', 1)])]);
    expect(levels.get('vida')?.qty).toBe(8);
  });
});
