import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildWorkbook, cellMoney, ImportError, planImport, readWorkbook, templateWorkbook, workbookToBase64 } from './excel';
import type { Party, Product } from './types';

let n = 0;
const ctx = (products: Product[] = [], parties: Party[] = []) => ({ products, parties, today: '2026-12-01', now: 1000, makeId: () => `id${++n}` });
const product = (over: Partial<Product>): Product => ({
  id: 'p1', createdAt: 1, updatedAt: 1, deletedAt: null, name: 'Vida 4x40', price: 8550, unit: 'paket', group: 'Vida', code: '', note: '', priceUpdatedAt: 1, ...over,
});
const party = (over: Partial<Party>): Party => ({ id: 'k1', createdAt: 1, updatedAt: 1, deletedAt: null, name: 'Ahmet Usta', phone: '', kind: 'musteri', note: '', ...over });
const roundTrip = (wb: XLSX.WorkBook) => readWorkbook(workbookToBase64(wb));

describe('excel export → import', () => {
  it('rebuilds products and people with balances on an empty phone', () => {
    const wb = buildWorkbook({
      products: [product({}), product({ id: 'p2', name: 'Çivi 5 cm', price: 4000, unit: 'kg', group: 'Çivi' })],
      parties: [party({}), party({ id: 'k2', name: 'Akdeniz Toptan', kind: 'tedarikci' })],
      balances: new Map([['k1', 125050], ['k2', -300000]]),
      partyById: new Map(),
      categoryById: new Map(),
    });
    const plan = planImport(roundTrip(wb), ctx());
    expect(plan.newProducts.map((p) => [p.name, p.price, p.unit, p.group]).sort()).toEqual([
      ['Vida 4x40', 8550, 'paket', 'Vida'],
      ['Çivi 5 cm', 4000, 'kg', 'Çivi'],
    ].sort());
    expect(plan.newParties.map((p) => [p.name, p.kind])).toEqual([
      ['Ahmet Usta', 'musteri'],
      ['Akdeniz Toptan', 'tedarikci'],
    ]);
    expect(plan.openings.map((e) => [e.type, e.amount])).toEqual([
      ['acilisAlacak', 125050],
      ['acilisBorc', 300000],
    ]);
  });

  it('updates prices of known products by name and leaves known people alone', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ürün', 'Fiyat'], ['vida  4x40', '95,00'], ['Yeni boya', 250]]), 'Fiyat listesi');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Müşteri adı', 'Bakiye'], ['Ahmet Usta', 500]]), 'Cari');
    const plan = planImport(roundTrip(wb), ctx([product({})], [party({})]));
    expect(plan.priceChanges).toBe(1);
    expect(plan.changedProducts[0]).toMatchObject({ id: 'p1', price: 9500, unit: 'paket' });
    expect(plan.newProducts.map((p) => [p.name, p.price])).toEqual([['Yeni boya', 25000]]);
    expect(plan.knownParties).toBe(1);
    expect(plan.openings).toEqual([]);
  });

  it('a changed product gets a stamp past its old one, even one from a clock that is ahead', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ürün', 'Fiyat'], ['vida  4x40', '95,00']]), 'Fiyat listesi');
    const plan = planImport(roundTrip(wb), ctx([product({ updatedAt: 5000 })]));
    expect(plan.changedProducts[0]!.updatedAt).toBe(5001); // ctx.now is 1000
  });

  it('round-trips the cost and keeps it when the column is missing or empty', () => {
    const wb = buildWorkbook({ products: [product({ cost: 7000 }), product({ id: 'p2', name: 'Çivi', price: 4000 })], partyById: new Map(), categoryById: new Map() });
    const plan = planImport(roundTrip(wb), ctx());
    expect(plan.newProducts.map((p) => [p.name, p.price, p.cost]).sort()).toEqual([['Vida 4x40', 8550, 7000], ['Çivi', 4000, null]].sort());

    const priceOnly = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(priceOnly, XLSX.utils.aoa_to_sheet([['Ürün', 'Satış fiyatı', 'Geliş fiyatı'], ['Vida 4x40', 90, ''], ['Çivi', 45, '38,50']]), 'Fiyatlar');
    const upd = planImport(roundTrip(priceOnly), ctx([product({ cost: 7000 }), product({ id: 'p2', name: 'Çivi', price: 4000 })]));
    expect(upd.changedProducts.map((p) => [p.name, p.price, p.cost]).sort()).toEqual([['Vida 4x40', 9000, 7000], ['Çivi', 4500, 3850]].sort());
  });

  it('exports the current stock and leaves untracked empty', () => {
    const wb = buildWorkbook({
      products: [product({}), product({ id: 'p2', name: 'Çivi' })],
      stock: new Map([['p1', { qty: 12.5, needsCount: false, countedAt: '2026-12-01' }]]),
      partyById: new Map(),
      categoryById: new Map(),
    });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Ürünler']);
    expect(rows.map((r) => [r['Ürün adı'], r['Stok'] ?? ''])).toEqual([['Çivi', ''], ['Vida 4x40', 12.5]]);
  });

  it('imports "12,5" as a 12.5 count for the matched product', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ürün', 'Fiyat', 'Stok'], ['Vida 4x40', 85.5, '12,5'], ['Yeni boya', 250, 3]]), 'Ürünler');
    const plan = planImport(roundTrip(wb), ctx([product({})]));
    const fresh = plan.newProducts.find((p) => p.name === 'Yeni boya')!;
    expect(plan.counts.map((c) => [c.productId, c.qty, c.date])).toEqual([
      ['p1', 12.5, '2026-12-01'],
      [fresh.id, 3, '2026-12-01'],
    ]);
  });

  it('empty Stok cell creates no count', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ürün', 'Fiyat', 'Stok'], ['Vida 4x40', 85.5, '']]), 'Ürünler');
    expect(planImport(roundTrip(wb), ctx([product({})])).counts).toEqual([]);
  });

  it('ignores the template example rows', () => {
    const plan = planImport(roundTrip(templateWorkbook()), ctx());
    expect(plan.newProducts).toEqual([]);
    expect(plan.newParties).toEqual([]);
  });

  it('explains when nothing usable is found', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 'b'], [1, 2]]), 'Sayfa1');
    expect(() => planImport(roundTrip(wb), ctx())).toThrow(ImportError);
  });

  it('reads Turkish money text', () => {
    expect(cellMoney('1.250,50 ₺')).toBe(125050);
    expect(cellMoney(12.5)).toBe(1250);
    expect(cellMoney('-300')).toBe(-30000);
    expect(cellMoney('')).toBeNull();
  });
});
