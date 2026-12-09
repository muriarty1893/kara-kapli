import { addDays } from './dates';
import { newId } from './ids';
import { itemsTotal } from './ledger';
import { nextStamp } from './sync';
import type { Category, Cheque, Entry, EntryType, Kurus, LedgerData, Party, PayMethod, Product, ProductUnit, SaleItem, StockCount } from './types';

/**
 * The example catalogue: name, selling price, cost (geliş fiyatı), unit, group. Margins differ
 * the way they do in a real shop. Teflon bant has no cost, to show how the reports treat that.
 */
const DEMO_PRODUCTS: [string, Kurus, Kurus | null, ProductUnit, string][] = [
  ['Vida 4x40 (100’lü)', 8550, 6000, 'paket', 'Vida'],
  ['Vida 5x60 (100’lü)', 12500, 8750, 'paket', 'Vida'],
  ['Dübel 8 mm (50’li)', 6000, 3900, 'paket', 'Vida'],
  ['Çivi 5 cm', 9000, 7000, 'kg', 'Çivi'],
  ['Çivi 7 cm', 9500, 7400, 'kg', 'Çivi'],
  ['Silikon şeffaf', 14500, 10800, 'adet', 'Yapıştırıcı'],
  ['Japon yapıştırıcı', 4500, 2800, 'adet', 'Yapıştırıcı'],
  ['Plastik boya 2,5 lt', 62000, 51500, 'adet', 'Boya'],
  ['Tiner 1 lt', 17500, 13500, 'adet', 'Boya'],
  ['Fırça 2 numara', 5500, 3200, 'adet', 'Boya'],
  ['Elektrik kablosu 2,5 mm', 2600, 1850, 'metre', 'Elektrik'],
  ['Priz (topraklı)', 7500, 4600, 'adet', 'Elektrik'],
  ['Led ampul 9W', 6500, 4100, 'adet', 'Elektrik'],
  ['Su tesisatı dirseği', 2000, 1200, 'adet', 'Tesisat'],
  ['Teflon bant', 1500, null, 'adet', 'Tesisat'],
];

/** Example product name → its cost, for filling in example data made before costs existed. */
export const DEMO_COSTS = new Map(DEMO_PRODUCTS.map(([name, , cost]) => [name, cost]));

/**
 * Example data for trying the app: about two months of a small neighbourhood shop.
 * Every record is flagged `demo` and removable in one tap. Names and phone numbers are invented;
 * 0500 is not an operator prefix, so no real person can be messaged by accident.
 */
export function buildDemo(today: string, categories: Category[]): Partial<LedgerData> {
  let s = 20261201;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const between = (lo: number, hi: number, step = 1) => Math.round((lo + rnd() * (hi - lo)) / step) * step;

  const cat = (name: string) => categories.find((c) => c.name === name)?.id ?? null;
  const now = Date.now();
  let tick = 0;
  const base = () => ({ id: newId(), createdAt: now - 1e7 + tick++, updatedAt: now, deletedAt: null, demo: true });

  const customers: Party[] = [
    ['Ahmet Yılmaz', '0500 000 01 01', 'Köşedeki fırın'],
    ['Ayşe Demir', '0500 000 01 02', ''],
    ['Mehmet Kaya', '0500 000 01 03', 'Ayın 15’inde öder'],
    ['Fatma Çelik', '0500 000 01 04', ''],
    ['Hasan Öztürk', '0500 000 01 05', 'Usta, toplu alır'],
    ['Emine Şahin', '0500 000 01 06', ''],
  ].map(([name, phone, note]) => ({ ...base(), name, phone, note, kind: 'musteri' as const }));

  const suppliers: Party[] = [
    ['Akdeniz Toptan', '0500 000 02 01', 'Salı günleri gelir'],
    ['Yıldız Gıda Dağıtım', '0500 000 02 02', ''],
    ['Kardeşler Ambalaj', '0500 000 02 03', ''],
  ].map(([name, phone, note]) => ({ ...base(), name, phone, note, kind: 'tedarikci' as const }));

  const products: Product[] = DEMO_PRODUCTS.map(([name, price, cost, unit, group]) => ({
    ...base(),
    name,
    price,
    cost,
    unit,
    group,
    code: '',
    note: '',
    priceUpdatedAt: now - 20 * 86_400_000,
  }));
  // Stock: counted on the first day for every product but one (left untracked on purpose). Teflon
  // bant gets a small count, so it sells out and shows "Sayım gerekli".
  const startDay = addDays(today, -62);
  const stockCounts: StockCount[] = products
    .filter((p) => p.name !== 'Su tesisatı dirseği')
    .map((p) => ({
      ...base(),
      productId: p.id,
      qty: p.name === 'Teflon bant' ? 2 : p.unit === 'metre' ? between(150, 300, 10) : p.unit === 'kg' ? between(20, 40) : between(20, 60),
      date: startDay,
      note: 'Açılış sayımı',
    }));
  /** A weekly wholesaler delivery: a few products at cost, in bulk. */
  const delivery = (): SaleItem[] => {
    const lines: SaleItem[] = [];
    const n = between(2, 4);
    for (let i = 0; i < n; i++) {
      const p = pick(products.filter((x) => x.cost));
      if (lines.some((l) => l.productId === p.id)) continue;
      const qty = p.unit === 'metre' ? between(50, 100, 10) : p.unit === 'kg' ? between(10, 20) : between(10, 30);
      lines.push({ productId: p.id, name: p.name, qty, unit: p.unit, unitPrice: p.cost!, unitCost: null });
    }
    return lines;
  };

  const basket = (): SaleItem[] => {
    const lines: SaleItem[] = [];
    const n = between(1, 3);
    for (let i = 0; i < n; i++) {
      const p = pick(products);
      if (lines.some((l) => l.productId === p.id)) continue;
      const qty = p.unit === 'metre' ? between(5, 30) : p.unit === 'kg' ? between(1, 6) / 2 + 0.5 : between(1, 4);
      lines.push({ productId: p.id, name: p.name, qty, unit: p.unit, unitPrice: p.price, unitCost: p.cost ?? null });
    }
    return lines;
  };

  const entries: Entry[] = [];
  const add = (type: EntryType, amount: number, date: string, extra: Partial<Entry> = {}) => {
    entries.push({
      ...base(),
      type,
      amount,
      date,
      categoryId: null,
      partyId: null,
      method: null,
      kdvRate: null,
      note: '',
      chequeId: null,
      ...extra,
    });
  };
  const methods: PayMethod[] = ['nakit', 'nakit', 'nakit', 'kart', 'kart', 'havale'];
  // Running balances so collections and payments never exceed what is actually owed.
  const owes = new Map<string, number>();
  const credit = (p: Party, amount: number, date: string, type: 'veresiye' | 'alis', extra: Partial<Entry>) => {
    owes.set(p.id, (owes.get(p.id) ?? 0) + amount);
    add(type, amount, date, { partyId: p.id, ...extra });
  };
  const settle = (pool: Party[], type: 'tahsilat' | 'odeme', lo: number, hi: number, date: string, method: PayMethod) => {
    const p = pick(pool.filter((x) => (owes.get(x.id) ?? 0) >= lo));
    if (!p) return;
    const amount = Math.min(owes.get(p.id)!, between(lo, hi, 1000));
    owes.set(p.id, owes.get(p.id)! - amount);
    add(type, amount, date, { partyId: p.id, method });
  };

  // What was already in the till and the bank when the ledger was opened.
  add('devir', 2400000, addDays(today, -62), { method: 'nakit', note: 'Eski defterden devir' });
  add('devir', 18500000, addDays(today, -62), { method: 'havale', note: 'Banka hesabı' });

  for (let d = 62; d >= 0; d--) {
    const date = addDays(today, -d);
    const dow = new Date(date + 'T12:00').getDay();
    if (dow === 0 && rnd() < 0.7) continue; // most Sundays closed

    const sales = d === 0 ? 3 : between(4, 9);
    for (let i = 0; i < sales; i++) {
      // About half the sales were rung up from the product list; the rest as a plain amount.
      const items = rnd() < 0.55 ? basket() : null;
      add('gelir', items ? itemsTotal(items) : between(9000, 160000, 50), date, {
        categoryId: cat('Satış'),
        method: pick(methods),
        kdvRate: rnd() < 0.35 ? 20 : null,
        items,
      });
    }
    if (rnd() < 0.18) add('gelir', between(25000, 150000, 500), date, { categoryId: cat('Hizmet / işçilik'), method: 'nakit', note: 'Montaj' });
    if (rnd() < 0.45) {
      const items = basket();
      credit(pick(customers), itemsTotal(items), date, 'veresiye', { categoryId: cat('Satış'), items });
    }
    if (rnd() < 0.28) settle(customers, 'tahsilat', 20000, 120000, date, pick(['nakit', 'havale'] as PayMethod[]));
    if (rnd() < 0.5) add('gider', between(3000, 9000, 50), date, { categoryId: cat('Çay, yemek'), method: 'nakit' });
    if (rnd() < 0.12) add('gider', between(30000, 90000, 100), date, { categoryId: cat('Yakıt, ulaşım'), method: 'kart' });
    if (dow === 2) {
      const items = delivery();
      credit(suppliers[0], itemsTotal(items), date, 'alis', { categoryId: cat('Mal alımı'), kdvRate: 20, note: 'Haftalık mal', items });
    }
    if (dow === 4 && rnd() < 0.6) credit(suppliers[1], between(120000, 400000, 1000), date, 'alis', { categoryId: cat('Mal alımı'), kdvRate: 10 });
    if (dow === 5 && rnd() < 0.7) settle(suppliers.slice(0, 2), 'odeme', 300000, 700000, date, 'havale');
    if (date.endsWith('-01')) {
      add('gider', 2500000, date, { categoryId: cat('Kira'), method: 'havale', note: 'Dükkân kirası' });
      add('gider', 2200000, date, { categoryId: cat('Personel'), method: 'havale', note: 'Çırak maaşı' });
    }
    if (date.endsWith('-10')) add('gider', between(280000, 420000, 100), date, { categoryId: cat('Elektrik, su, doğalgaz'), method: 'havale', kdvRate: 20 });
    if (date.endsWith('-26')) add('gider', 640000, date, { categoryId: cat('Vergi, SGK'), method: 'havale', note: 'Bağ-Kur' });
  }

  // A cancelled entry, so the İPTAL stamp is visible in the example history.
  add('gider', 45000, addDays(today, -1), { categoryId: cat('Bakım, onarım'), method: 'nakit', note: 'Yanlış girildi', deletedAt: now - 5000 });

  const chq = (c: Omit<Cheque, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'demo' | 'settledOn' | 'note' | 'bank' | 'number'> & Partial<Cheque>): Cheque => ({
    ...base(),
    bank: '',
    number: '',
    settledOn: null,
    note: '',
    ...c,
  });
  const cheques: Cheque[] = [
    chq({ kind: 'cek', direction: 'alinan', amount: 1250000, dueDate: addDays(today, -2), partyId: customers[4].id, status: 'bekliyor', bank: 'Ziraat Bankası', number: '0048213' }),
    chq({ kind: 'cek', direction: 'alinan', amount: 780000, dueDate: addDays(today, 3), partyId: customers[0].id, status: 'bekliyor', bank: 'Halkbank', number: '1127745' }),
    chq({ kind: 'senet', direction: 'verilen', amount: 1500000, dueDate: addDays(today, 9), partyId: suppliers[0].id, status: 'bekliyor' }),
    chq({ kind: 'cek', direction: 'verilen', amount: 920000, dueDate: addDays(today, 24), partyId: suppliers[1].id, status: 'bekliyor', bank: 'İş Bankası', number: '3390012' }),
    chq({ kind: 'senet', direction: 'alinan', amount: 400000, dueDate: addDays(today, -20), partyId: customers[2].id, status: 'odendi', settledOn: addDays(today, -20) }),
  ];

  return { entries, parties: [...customers, ...suppliers], cheques, products, stockCounts };
}

/**
 * Example data loaded before 1.5 has no costs. Gives example products their cost and example
 * sales the cost of each line, so the profit report works on them too. Returns only what changed.
 * Products he made himself and costs he cleared (null) are never touched.
 */
export function fillDemoCosts(data: Pick<LedgerData, 'products' | 'entries'>): { products: Product[]; entries: Entry[] } {
  const products = data.products
    .filter((p) => p.demo && p.cost === undefined && DEMO_COSTS.has(p.name))
    .map((p) => ({ ...p, cost: DEMO_COSTS.get(p.name)! }));
  const costById = new Map([...data.products, ...products].filter((p) => p.demo).map((p) => [p.id, p.cost ?? null]));
  const entries = data.entries
    .filter((e) => e.demo && e.items?.some((i) => i.unitCost === undefined && i.productId && costById.has(i.productId)))
    .map((e) => ({
      ...e,
      items: e.items!.map((i) => (i.unitCost === undefined && i.productId && costById.has(i.productId) ? { ...i, unitCost: costById.get(i.productId)! } : i)),
    }));
  return { products, entries };
}

type DemoFlagged = { id: string; demo?: boolean; deletedAt: number | null; updatedAt: number };

/**
 * With the cloud on, removed example records are marked deleted instead of erased, so the removal reaches
 * the shop's other phones (an erased row is never sent).
 */
export function demoTombstones<T extends DemoFlagged>(list: readonly T[], now: number): T[] {
  return list.filter((r) => r.demo && r.deletedAt === null).map((r) => ({ ...r, deletedAt: now, updatedAt: nextStamp(r.updatedAt, now) }));
}

/** Removed example records are gone for him; unlike a cancelled (İPTAL) sale, they never show. */
export function dropRemovedDemo<T extends DemoFlagged>(list: readonly T[]): T[] {
  return list.filter((r) => !(r.demo && r.deletedAt !== null));
}
