import { describe, expect, it } from 'vitest';
import {
  byCategory,
  dueLevel,
  grossProfit,
  margin,
  profitBy,
  topProducts,
  kasaBalance,
  kdvSummary,
  partyBalances,
  periodTotals,
  receivables,
  statement,
  upcomingCheques,
  yearSeries,
} from './ledger';
import type { Category, Cheque, Entry, EntryType } from './types';

let seq = 0;
function entry(type: EntryType, amount: number, extra: Partial<Entry> = {}): Entry {
  seq++;
  return {
    id: `e${seq}`,
    createdAt: seq,
    updatedAt: seq,
    deletedAt: null,
    type,
    amount,
    date: '2026-12-01',
    categoryId: null,
    partyId: null,
    method: 'nakit',
    kdvRate: null,
    note: '',
    chequeId: null,
    ...extra,
  };
}

describe('kasa', () => {
  it('adds cash in, subtracts cash out, ignores credit moves', () => {
    const es = [
      entry('gelir', 10000),
      entry('gider', 2500),
      entry('veresiye', 9999, { partyId: 'p1' }),
      entry('alis', 7777, { partyId: 's1' }),
      entry('tahsilat', 3000, { partyId: 'p1' }),
      entry('odeme', 1000, { partyId: 's1', method: 'havale' }),
      entry('gelir', 4000, { method: 'kart' }),
    ];
    expect(kasaBalance(es)).toEqual({ total: 13500, nakit: 10500, banka: 3000 });
  });

  it('counts an opening balance in the till but not as income', () => {
    const es = [entry('devir', 50000, { method: 'havale' }), entry('gelir', 1000)];
    expect(kasaBalance(es)).toEqual({ total: 51000, nakit: 1000, banka: 50000 });
    expect(periodTotals(es, '2026-12-01', '2026-12-01').income).toBe(1000);
  });

  it('skips cancelled records', () => {
    const es = [entry('gelir', 10000), entry('gelir', 5000, { deletedAt: 1 })];
    expect(kasaBalance(es).total).toBe(10000);
  });

  it('can stop at a date', () => {
    const es = [entry('gelir', 100, { date: '2026-11-30' }), entry('gelir', 200, { date: '2026-12-02' })];
    expect(kasaBalance(es, '2026-12-01').total).toBe(100);
  });
});

describe('people', () => {
  const es = [
    entry('veresiye', 5000, { partyId: 'ahmet', date: '2026-11-01' }),
    entry('tahsilat', 2000, { partyId: 'ahmet', date: '2026-11-10' }),
    entry('alis', 8000, { partyId: 'toptan' }),
    entry('odeme', 3000, { partyId: 'toptan' }),
    entry('veresiye', 1000, { partyId: 'ayse' }),
    entry('tahsilat', 1000, { partyId: 'ayse' }),
    entry('veresiye', 4000, { partyId: 'ahmet', deletedAt: 5 }),
  ];

  it('keeps a signed balance per person', () => {
    const b = partyBalances(es);
    expect(b.get('ahmet')).toBe(3000);
    expect(b.get('toptan')).toBe(-5000);
    expect(b.get('ayse')).toBe(0);
  });

  it('sums what is owed both ways', () => {
    expect(receivables(partyBalances(es))).toEqual({ alacak: 3000, alacakCount: 1, borc: 5000, borcCount: 1 });
  });

  it('builds a statement with a running balance', () => {
    const rows = statement(es, 'ahmet');
    expect(rows.map((r) => r.balance)).toEqual([5000, 3000]);
  });
});

describe('reports', () => {
  const cats: Category[] = [
    { id: 'kira', name: 'Kira', kind: 'gider', createdAt: 0, updatedAt: 0, deletedAt: null },
    { id: 'mal', name: 'Mal alımı', kind: 'gider', createdAt: 0, updatedAt: 0, deletedAt: null },
  ];
  const es = [
    entry('gelir', 10000, { date: '2026-12-01' }),
    entry('veresiye', 5000, { date: '2026-12-02', partyId: 'p' }),
    entry('gider', 3000, { date: '2026-12-03', categoryId: 'kira' }),
    entry('alis', 4000, { date: '2026-12-04', categoryId: 'mal', partyId: 's' }),
    entry('gider', 1000, { date: '2026-12-05', categoryId: 'mal' }),
    entry('tahsilat', 2000, { date: '2026-12-06', partyId: 'p' }),
    entry('gelir', 9999, { date: '2026-11-30' }),
  ];

  it('counts credit sales as income and credit purchases as expense, not collections', () => {
    const t = periodTotals(es, '2026-12-01', '2026-12-31');
    expect(t.income).toBe(15000);
    expect(t.expense).toBe(8000);
    expect(t.net).toBe(7000);
    expect(t.kasaIn).toBe(12000);
    expect(t.kasaOut).toBe(4000);
  });

  it('groups expenses by category, largest first', () => {
    const slices = byCategory(es, cats, '2026-12-01', '2026-12-31', 'gider');
    expect(slices.map((s) => [s.name, s.total])).toEqual([
      ['Mal alımı', 5000],
      ['Kira', 3000],
    ]);
  });

  it('builds twelve months on one axis', () => {
    const ys = yearSeries(es, 2026);
    expect(ys).toHaveLength(12);
    expect(ys[11]).toEqual({ month0: 11, income: 15000, expense: 8000 });
    expect(ys[10].income).toBe(9999);
  });

  it('separates KDV collected from KDV paid', () => {
    const k = kdvSummary(
      [entry('gelir', 12000, { kdvRate: 20 }), entry('gider', 1100, { kdvRate: 10 }), entry('gelir', 500)],
      '2026-12-01',
      '2026-12-31',
    );
    expect(k).toEqual({ sales: 2000, purchases: 100, payable: 1900, tracked: 2 });
  });
});

describe('due dates', () => {
  const base = { createdAt: 0, updatedAt: 0, deletedAt: null, kind: 'cek', direction: 'alinan', amount: 100, partyId: null, bank: '', number: '', settledOn: null, note: '' } as const;
  const cs: Cheque[] = [
    { ...base, id: 'late', dueDate: '2026-11-28', status: 'bekliyor' },
    { ...base, id: 'soon', dueDate: '2026-12-03', status: 'bekliyor' },
    { ...base, id: 'far', dueDate: '2027-02-01', status: 'bekliyor' },
    { ...base, id: 'paid', dueDate: '2026-12-02', status: 'odendi' },
  ];

  it('lists overdue and soon-due waiting items, earliest first', () => {
    expect(upcomingCheques(cs, '2026-12-01').map((c) => c.id)).toEqual(['late', 'soon']);
  });

  it('grades urgency', () => {
    expect(dueLevel('2026-11-30', '2026-12-01')).toBe('gecti');
    expect(dueLevel('2026-12-04', '2026-12-01')).toBe('yakin');
    expect(dueLevel('2026-12-20', '2026-12-01')).toBe('uzak');
  });
});

describe('profit from sales', () => {
  const item = (name: string, qty: number, unitPrice: number, unitCost?: number | null) => ({ productId: name, name, qty, unit: 'adet' as const, unitPrice, unitCost });
  const es = [
    entry('gelir', 3000, { items: [item('Vida', 2, 1000, 700), item('Eldiven', 1, 1000)] }),
    entry('veresiye', 1500, { partyId: 'p1', items: [item('Vida', 1, 1500, 700)] }),
    entry('gelir', 500),
    entry('gelir', 9999, { items: [item('Vida', 1, 9999, 1)], deletedAt: 5 }),
    entry('gider', 800),
  ];

  it('takes the saved cost off each line and sets aside sales without one', () => {
    expect(grossProfit(es, '2026-12-01', '2026-12-01')).toEqual({ revenue: 3500, cost: 2100, profit: 1400, unknown: 1500 });
  });

  it('adds profit to best sellers only where the cost is known', () => {
    const best = topProducts(es, '2026-12-01', '2026-12-01');
    expect(best.map((b) => [b.name, b.total, b.profit])).toEqual([
      ['Vida', 3500, 1400],
      ['Eldiven', 1000, null],
    ]);
  });

  it('describes the margin on one unit', () => {
    expect(margin(12500, 10000)?.text.replace(/\s/g, ' ')).toBe('Kâr: 25,00 ₺ (%25)');
    expect(margin(9000, 10000)?.diff).toBe(-1000);
    expect(margin(9000, null)).toBeNull();
  });
});

describe('profit by product and group', () => {
  const item = (id: string, qty: number, unitPrice: number, unitCost?: number | null) => ({ productId: id, name: id, qty, unit: 'adet' as const, unitPrice, unitCost });
  const groups: Record<string, string> = { vida: 'Bağlantı', dubel: 'Bağlantı', boya: 'Boya', fırça: '' };
  const groupOf = (id: string | null) => (id && groups[id]) || '';
  const es = [
    entry('gelir', 0, { items: [item('vida', 2, 1000, 700), item('dubel', 1, 500, 300), item('fırça', 1, 400)] }),
    entry('veresiye', 0, { partyId: 'p1', items: [item('boya', 1, 900, 1000)] }),
    entry('alis', 0, { items: [item('vida', 10, 700)] }),
  ];

  it('profit by product skips lines without cost', () => {
    const rows = profitBy(es, '2026-12-01', '2026-12-01', 'product', groupOf);
    expect(rows.map((r) => r.key).sort()).toEqual(['boya', 'dubel', 'vida']);
    expect(rows.find((r) => r.key === 'vida')).toEqual({ key: 'vida', name: 'vida', revenue: 2000, profit: 600, pct: 30 });
  });

  it('groups sum their products', () => {
    const rows = profitBy(es, '2026-12-01', '2026-12-01', 'group', groupOf);
    expect(rows.find((r) => r.key === 'Bağlantı')).toEqual({ key: 'Bağlantı', name: 'Bağlantı', revenue: 2500, profit: 800, pct: 32 });
  });

  it('losses come first', () => {
    expect(profitBy(es, '2026-12-01', '2026-12-01', 'product', groupOf).map((r) => r.key)).toEqual(['boya', 'vida', 'dubel']);
  });
});

describe('returns (iade)', () => {
  const item = (name: string, qty: number, unitPrice: number, unitCost?: number | null) => ({ productId: name, name, qty, unit: 'adet' as const, unitPrice, unitCost });
  const es = [
    entry('veresiye', 3000, { partyId: 'p1', items: [item('Vida', 3, 1000, 600)] }),
    entry('iade', 1000, { partyId: 'p1', items: [item('Vida', 1, 1000, 600)] }),
  ];

  it('takes the goods off the customer’s debt and leaves the till alone', () => {
    expect(partyBalances(es).get('p1')).toBe(2000);
    expect(kasaBalance(es).total).toBe(0);
  });

  it('comes off sales, profit and best sellers', () => {
    expect(periodTotals(es, '2026-12-01', '2026-12-01').income).toBe(2000);
    expect(grossProfit(es, '2026-12-01', '2026-12-01')).toEqual({ revenue: 2000, cost: 1200, profit: 800, unknown: 0 });
    expect(topProducts(es, '2026-12-01', '2026-12-01').map((b) => [b.name, b.qty, b.total, b.profit])).toEqual([['Vida', 2, 2000, 800]]);
    expect(yearSeries(es, 2026)[11].income).toBe(2000);
  });
});
