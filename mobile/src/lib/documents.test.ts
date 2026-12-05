import { describe, expect, it } from 'vitest';
import { makeBackup, readBackup } from './backup';
import {
  buildCatalog,
  catalogHtml,
  buildReceipt,
  buildStatement,
  closingSentence,
  docNumber,
  docTL,
  EMPTY_SHOP,
  receiptHtml,
  safeFileName,
  shopLines,
  statementHtml,
  seedShopName,
} from './documents';
import type { Settings, Entry, Party, ShopInfo } from './types';

let n = 0;
const e = (over: Partial<Entry>): Entry => ({
  id: `e${++n}`, createdAt: n, updatedAt: n, deletedAt: null, type: 'veresiye', amount: 0, date: '2026-12-01',
  categoryId: null, partyId: 'k1', method: null, kdvRate: null, note: '', chequeId: null, ...over,
});
const party: Party = { id: 'k1', createdAt: 1, updatedAt: 1, deletedAt: null, name: 'Ahmet <Usta>', phone: '0532 000 00 00', address: 'Cumhuriyet Mah. No 5', kind: 'musteri', note: '' };
const shop: ShopInfo = { ...EMPTY_SHOP, name: 'Yıldız Hırdavat', phone: '0212 111 11 11', taxOffice: 'Kadıköy', taxNumber: '1234567890' };
const unitLabel = (u: string) => u;

describe('shop header', () => {
  it('skips empty fields and falls back to his own name', () => {
    expect(shopLines(shop, 'Murat')).toEqual(['Yıldız Hırdavat', 'Tel 0212 111 11 11', 'Kadıköy V.D. · VKN/TCKN 1234567890']);
    expect(shopLines(EMPTY_SHOP, 'Murat')).toEqual(['Murat']);
    expect(shopLines(EMPTY_SHOP, '')).toEqual([]);
  });
});

describe('statement', () => {
  const entries = [
    e({ type: 'acilisAlacak', amount: 10000, date: '2026-09-01' }),
    e({ type: 'veresiye', amount: 25000, date: '2026-10-15', items: [{ productId: null, name: 'Vida', qty: 2, unit: 'paket', unitPrice: 12500 }] }),
    e({ type: 'tahsilat', amount: 20000, date: '2026-11-20', method: 'nakit' }),
    e({ type: 'veresiye', amount: 5000, date: '2026-11-25', deletedAt: 5 }),
    e({ type: 'veresiye', amount: 7000, date: '2026-12-05' }),
    e({ type: 'veresiye', amount: 999, date: '2026-11-01', partyId: 'other' }),
  ];

  it('shows the whole history with running balance', () => {
    const d = buildStatement({ entries, party, shop, ownerName: '', from: null, to: '2026-12-31' });
    expect(d.lines.map((l) => l.balance)).toEqual([10000, 35000, 15000, 22000]);
    expect([d.totalDebit, d.totalCredit, d.closing, d.opening]).toEqual([42000, 20000, 22000, 0]);
    expect(d.lines[1].text).toBe('Satış: Vida × 2');
    expect(d.lines[2].text).toBe('Ödeme alındı (Nakit)');
  });

  it('carries the balance from before the period in as one figure', () => {
    const d = buildStatement({ entries, party, shop, ownerName: '', from: '2026-11-01', to: '2026-11-30' });
    expect(d.opening).toBe(35000);
    expect(d.lines).toHaveLength(1);
    expect(d.closing).toBe(15000);
  });

  it('keeps the opening as closing when nothing happened in the period', () => {
    const d = buildStatement({ entries, party, shop, ownerName: '', from: '2027-01-01', to: '2027-01-31' });
    expect([d.opening, d.closing, d.lines.length]).toEqual([22000, 22000, 0]);
  });

  it('escapes names in the HTML', () => {
    const html = statementHtml(buildStatement({ entries, party, shop, ownerName: '', from: null, to: '2026-12-31' }));
    expect(html).toContain('Ahmet &lt;Usta&gt;');
    expect(html).not.toContain('<Usta>');
    expect(html).toContain(`${docTL(22000)} (B)`);
  });

  it('says who owes whom in plain words', () => {
    expect(closingSentence(150000)).toBe(`Bize ${docTL(150000)} borcunuz bulunmaktadır.`);
    expect(closingSentence(-500)).toBe(`Size ${docTL(500)} borcumuz bulunmaktadır.`);
    expect(closingSentence(0)).toContain('kapalı');
  });
});

describe('receipt', () => {
  const sale = e({ id: 'abc-def-123456', type: 'veresiye', amount: 33500, date: '2026-12-02', items: [
    { productId: 'p', name: 'Çivi', qty: 1.5, unit: 'kg', unitPrice: 9000 },
    { productId: 'p', name: 'Boya', qty: 1, unit: 'adet', unitPrice: 20000 },
  ] });
  const entries = [e({ type: 'acilisAlacak', amount: 10000, date: '2026-11-01' }), sale];

  it('lists items and the balance before and after', () => {
    const d = buildReceipt({ entry: sale, entries, party, shop, ownerName: '', unitLabel });
    expect(d.title).toBe('SATIŞ FİŞİ');
    expect(d.number).toBe('123456');
    expect(d.lines.map((l) => [l.qty, l.total])).toEqual([['1,5 kg', 13500], ['1 adet', 20000]]);
    expect([d.balanceBefore, d.balanceAfter]).toEqual([10000, 43500]);
    expect(d.payment).toContain('Veresiye');
    expect(d.totalWords).toMatch(/^Yalnız /);
  });

  it('counts the part paid at the till in the balance after', () => {
    const paid = e({ type: 'tahsilat', amount: 3500, date: '2026-12-02', note: 'Satışta peşin ödenen kısım', createdAt: sale.createdAt + 50 });
    const d = buildReceipt({ entry: sale, entries: [...entries, paid], party, shop, ownerName: '', unitLabel });
    expect([d.paidNow, d.balanceBefore, d.balanceAfter]).toEqual([3500, 10000, 40000]);
    expect(d.payment).toContain('peşin ödendi');
  });

  it('handles a cash sale with no person and no items', () => {
    const cash = e({ type: 'gelir', partyId: null, amount: 5000, method: 'kart', note: 'Anahtar kopyalama' });
    const d = buildReceipt({ entry: cash, entries: [cash], party: null, shop, ownerName: '', unitLabel });
    expect(d.lines).toEqual([{ name: 'Anahtar kopyalama', qty: '', unitPrice: 5000, total: 5000 }]);
    expect(d.payment).toBe('Peşin: Kart');
    expect(d.balanceAfter).toBeNull();
    expect(receiptHtml(d)).toContain('SATIŞ FİŞİ');
  });

  it('makes a payment receipt for a collection', () => {
    const pay = e({ type: 'tahsilat', amount: 10000, method: 'havale', date: '2026-12-03' });
    const d = buildReceipt({ entry: pay, entries: [...entries, pay], party, shop, ownerName: '', unitLabel });
    expect(d.title).toBe('TAHSİLAT MAKBUZU');
    expect(d.lines).toEqual([]);
    expect([d.balanceBefore, d.balanceAfter]).toEqual([43500, 33500]);
  });
});

describe('helpers', () => {
  it('makes safe file names from Turkish text', () => {
    expect(safeFileName('Şükrü Çağlar / İnşaat')).toBe('Sukru-Caglar-Insaat');
    expect(safeFileName('???')).toBe('belge');
  });
  it('makes short receipt numbers', () => expect(docNumber('x-1a2b3c4d')).toBe('2B3C4D'));
  it('carries shop info through a backup file', () => {
    const empty = { entries: [], parties: [], cheques: [], categories: [], products: [], accounts: [], stockCounts: [], handwritten: [] };
    const back = readBackup(JSON.parse(JSON.stringify(makeBackup(empty, 'Murat', shop))));
    expect(back.shop).toEqual(shop);
    expect(readBackup(JSON.parse(JSON.stringify(makeBackup(empty, 'Murat')))).shop).toBeUndefined();
  });
});

describe('catalogue', () => {
  const prod = (id: string, name: string, price: number, group: string, cost: number | null, deletedAt: number | null = null) => ({
    id, createdAt: 1, updatedAt: 1, deletedAt, name, price, cost, unit: 'adet' as const, group, code: '', note: '', priceUpdatedAt: 1,
  });
  const products = [
    prod('a', 'Vida', 8550, 'Vida', 7123),
    prod('b', 'Boya beyaz', 25000, 'Boya', 19877),
    prod('c', 'Eldiven', 4000, '', 3011),
    prod('d', 'Silinmiş', 100, 'Boya', 50, 5),
  ];
  const build = (group: string | null) => buildCatalog({ products, shop: EMPTY_SHOP, ownerName: 'Murat', group, unitLabel: (u) => u });

  it('groups products, puts ungrouped ones last and skips deleted ones', () => {
    const d = build(null);
    expect(d.sections.map((s) => [s.group, s.items.map((i) => i.name)])).toEqual([
      ['Boya', ['Boya beyaz']],
      ['Vida', ['Vida']],
      ['Diğer', ['Eldiven']],
    ]);
    expect(d.count).toBe(3);
    expect(build('Vida').sections).toEqual([{ group: 'Vida', items: [{ name: 'Vida', unit: 'adet', price: 8550 }] }]);
  });

  it('never carries the cost', () => {
    const d = build(null);
    for (const s of d.sections) for (const i of s.items) expect(Object.keys(i).sort()).toEqual(['name', 'price', 'unit']);
    const html = catalogHtml(d);
    for (const cost of ['71,23', '198,77', '30,11']) expect(html).not.toContain(cost);
    expect(html).toContain('85,50');
  });
});

describe('seedShopName (one-off upgrade for the first phones)', () => {
  const base = { businessName: '', textSize: 'buyuk', theme: 'sistem', pinHash: null, pinSalt: null, lastBackupAt: null, productGroups: [] } as unknown as Settings;

  it('writes the first shop name into a phone that has been in use with no shop name', () => {
    const out = seedShopName({ ...base, onboarded: true, shop: EMPTY_SHOP });
    expect(out?.shop.name).toBe('İnter Musluk Mahmut');
    expect(out?.shopNameSeeded).toBe(true);
  });

  it('keeps a name he already typed, and only marks it done', () => {
    const out = seedShopName({ ...base, onboarded: true, shop: { ...EMPTY_SHOP, name: 'Usta Hırdavat' } });
    expect(out?.shop.name).toBe('Usta Hırdavat');
    expect(out?.shopNameSeeded).toBe(true);
  });

  it('runs once, and never on a fresh install', () => {
    expect(seedShopName({ ...base, onboarded: true, shop: EMPTY_SHOP, shopNameSeeded: true })).toBeNull();
    expect(seedShopName(null)).toBeNull();
    expect(seedShopName({ ...base, onboarded: false, shop: EMPTY_SHOP })?.shop.name).toBe('');
  });
});
