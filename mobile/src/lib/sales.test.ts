import { describe, expect, it } from 'vitest';
import { makeBackup, readBackup } from './backup';
import { accountBalances, bumpPrice, itemsTotal, kasaBalance, partyBalances, periodTotals, priceStep, salesBreakdown, topProducts } from './ledger';
import type { Entry } from './types';

const e = (over: Partial<Entry>): Entry => ({
  id: Math.random().toString(36), createdAt: 1, updatedAt: 1, deletedAt: null, type: 'gelir', amount: 0, date: '2026-12-01',
  categoryId: null, partyId: null, method: 'nakit', kdvRate: null, note: '', chequeId: null, ...over,
});

describe('opening balances', () => {
  const list = [e({ type: 'acilisAlacak', amount: 50000, partyId: 'a', method: null }), e({ type: 'acilisBorc', amount: 30000, partyId: 'b', method: null })];
  it('move the person’s balance but not the till or profit', () => {
    expect(partyBalances(list).get('a')).toBe(50000);
    expect(partyBalances(list).get('b')).toBe(-30000);
    expect(kasaBalance(list).total).toBe(0);
    const t = periodTotals(list, '2026-12-01', '2026-12-01');
    expect([t.income, t.expense]).toEqual([0, 0]);
  });
});

describe('sales with lines', () => {
  const items = [
    { productId: 'p1', name: 'Çivi', qty: 1.5, unit: 'kg' as const, unitPrice: 9000 },
    { productId: 'p2', name: 'Vida', qty: 3, unit: 'paket' as const, unitPrice: 8550 },
  ];
  it('totals lines in kuruş', () => expect(itemsTotal(items)).toBe(13500 + 25650));
  it('ranks best sellers and splits cash from credit', () => {
    const list = [
      e({ amount: itemsTotal(items), items }),
      e({ type: 'veresiye', amount: 8550, partyId: 'a', method: null, items: [items[1]] }),
      e({ type: 'tahsilat', amount: 5000, partyId: 'a' }),
      e({ amount: 999, items, deletedAt: 5 }),
    ];
    const top = topProducts(list, '2026-12-01', '2026-12-01');
    expect(top.map((t) => [t.name, t.qty, t.total])).toEqual([
      ['Vida', 6, 51300],
      ['Çivi', 1.5, 13500],
    ]);
    expect(salesBreakdown(list, '2026-12-01', '2026-12-01')).toEqual({ cash: 39150, credit: 8550, collected: 5000, paidOut: 0, saleCount: 2 });
  });
});

describe('price bumps', () => {
  it('rounds to a step that suits the price', () => {
    expect(bumpPrice(8550, 10, priceStep(8550))).toBe(9400);
    expect(bumpPrice(62000, 10, priceStep(62000))).toBe(68200);
    expect(bumpPrice(450, 10, priceStep(450))).toBe(495);
    expect(bumpPrice(1000, -200)).toBe(0);
  });
});

describe('old backups', () => {
  it('restore with an empty catalogue', () => {
    const v1 = JSON.parse(JSON.stringify({ ...makeBackup({ entries: [], parties: [], cheques: [], categories: [], products: [], accounts: [], stockCounts: [], handwritten: [] }, ''), version: 1 }));
    delete v1.data.products;
    expect(readBackup(v1).data.products).toEqual([]);
  });
});

describe('extra bank accounts', () => {
  it('collect card/transfer money sent to them; the rest stays in his own account', () => {
    const list = [
      e({ type: 'tahsilat', amount: 50000, method: 'havale', partyId: 'a', accountId: 'kardes' }),
      e({ type: 'gelir', amount: 20000, method: 'kart' }),
      e({ type: 'gider', amount: 5000, method: 'havale', accountId: 'kardes' }),
      e({ type: 'gelir', amount: 9999, method: 'nakit', accountId: 'kardes' }),
      e({ type: 'tahsilat', amount: 7000, method: 'havale', accountId: 'kardes', deletedAt: 3 }),
    ];
    expect(accountBalances(list).get('kardes')).toBe(45000);
    expect(kasaBalance(list).banka).toBe(65000);
  });
});

describe('barcodes', () => {
  const products = [{ id: 'a', code: '' }, { id: 'b', code: '8690000123456' }, { id: 'c', code: '012345678905' }, { id: 'd', code: 'vd-440' }];
  it('finds by exact code, ignoring leading zeros and case', async () => {
    const { findByBarcode } = await import('./ledger');
    expect(findByBarcode(products, '8690000123456')?.id).toBe('b');
    expect(findByBarcode(products, '0012345678905')?.id).toBe('c');
    expect(findByBarcode(products, 'VD-440')?.id).toBe('d');
    expect(findByBarcode(products, '')).toBeUndefined();
    expect(findByBarcode(products, '999')).toBeUndefined();
  });
});
