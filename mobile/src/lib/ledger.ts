import { addDays, daysBetween } from './dates';
import { formatTL, kdvOfGross } from './money';
import type { Category, Cheque, Entry, EntryType, ISODate, Kurus, SaleItem } from './types';

/** Plain-Turkish label and meaning for each entry type, in the shop's own words. */
export const ENTRY_META: Record<
  EntryType,
  { label: string; verb: string; hint: string; needsParty: boolean; touchesKasa: boolean; categoryKind: 'gelir' | 'gider' | null }
> = {
  gelir: { label: 'Para girdi', verb: 'Satış / gelir', hint: 'Peşin satış, gelen para', needsParty: false, touchesKasa: true, categoryKind: 'gelir' },
  gider: { label: 'Para çıktı', verb: 'Gider', hint: 'Kira, fatura, mal alımı…', needsParty: false, touchesKasa: true, categoryKind: 'gider' },
  veresiye: { label: 'Veresiye sattım', verb: 'Veresiye satış', hint: 'Müşteri sonra ödeyecek', needsParty: true, touchesKasa: false, categoryKind: 'gelir' },
  tahsilat: { label: 'Borç tahsil ettim', verb: 'Tahsilat', hint: 'Müşteri borcunu ödedi', needsParty: true, touchesKasa: true, categoryKind: null },
  alis: { label: 'Vadeli aldım', verb: 'Vadeli alış', hint: 'Toptancıya sonra ödeyeceğim', needsParty: true, touchesKasa: false, categoryKind: 'gider' },
  odeme: { label: 'Borç ödedim', verb: 'Ödeme', hint: 'Toptancıya borcumu ödedim', needsParty: true, touchesKasa: true, categoryKind: null },
  devir: { label: 'Kasa devri', verb: 'Kasa devri', hint: 'Deftere başlarken kasada ve bankada olan para', needsParty: false, touchesKasa: true, categoryKind: null },
  acilisAlacak: { label: 'Eski alacak', verb: 'Açılış bakiyesi (alacak)', hint: 'Deftere başlamadan önceki borcu', needsParty: true, touchesKasa: false, categoryKind: null },
  acilisBorc: { label: 'Eski borç', verb: 'Açılış bakiyesi (borç)', hint: 'Deftere başlamadan önce ona olan borcunuz', needsParty: true, touchesKasa: false, categoryKind: null },
  iade: { label: 'İade aldım', verb: 'İade', hint: 'Müşteri malı geri getirdi; borcundan düşer', needsParty: true, touchesKasa: false, categoryKind: 'gelir' },
};

export const isActive = <T extends { deletedAt: number | null }>(r: T) => r.deletedAt === null;

/** Effect on money in hand (kasa: nakit + banka). */
export function kasaEffect(e: Entry): Kurus {
  switch (e.type) {
    case 'gelir':
    case 'tahsilat':
    case 'devir':
      return e.amount;
    case 'gider':
    case 'odeme':
      return -e.amount;
    default:
      return 0;
  }
}

/**
 * Effect on a person's account. Positive means they owe you (alacak),
 * negative means you owe them (borç).
 */
export function partyEffect(e: Entry): Kurus {
  switch (e.type) {
    case 'veresiye':
    case 'acilisAlacak':
      return e.amount;
    case 'tahsilat':
    case 'iade':
      return -e.amount;
    case 'alis':
    case 'acilisBorc':
      return -e.amount;
    case 'odeme':
      return e.amount;
    default:
      return 0;
  }
}

/** Sales and other income, whether paid now or on credit. */
export const isIncome = (e: Entry) => e.type === 'gelir' || e.type === 'veresiye';
/** How an entry counts toward sales: +1 for a sale, −1 for goods brought back (iade), 0 otherwise. */
export const saleSign = (e: Pick<Entry, 'type'>): 1 | -1 | 0 => (e.type === 'gelir' || e.type === 'veresiye' ? 1 : e.type === 'iade' ? -1 : 0);
/** Expenses and purchases, whether paid now or on credit. */
export const isExpense = (e: Entry) => e.type === 'gider' || e.type === 'alis';

/**
 * How a row reads in a list. Money that moved through the till is signed (+ in, − out);
 * credit moves (veresiye, vadeli alış) did not touch the till, so they carry a word instead of a sign.
 */
export type EntryTone = 'in' | 'out' | 'credit';

export function entryTone(e: Pick<Entry, 'type'>): EntryTone {
  switch (e.type) {
    case 'gelir':
    case 'tahsilat':
    case 'devir':
      return 'in';
    case 'gider':
    case 'odeme':
      return 'out';
    default:
      return 'credit';
  }
}

export interface KasaBalance {
  total: Kurus;
  nakit: Kurus;
  banka: Kurus;
}

export function kasaBalance(entries: Entry[], upTo?: ISODate): KasaBalance {
  let nakit = 0;
  let banka = 0;
  for (const e of entries) {
    if (!isActive(e)) continue;
    if (upTo && e.date > upTo) continue;
    const fx = kasaEffect(e);
    if (fx === 0) continue;
    if (e.method === 'kart' || e.method === 'havale') banka += fx;
    else nakit += fx;
  }
  return { total: nakit + banka, nakit, banka };
}

/**
 * Money in each extra bank account (card/transfer entries carrying an accountId).
 * Whatever is left of `banka` is his own main account.
 */
export function accountBalances(entries: Entry[]): Map<string, Kurus> {
  const map = new Map<string, Kurus>();
  for (const e of entries) {
    if (!isActive(e) || !e.accountId || e.method === 'nakit' || e.method === null) continue;
    const fx = kasaEffect(e);
    if (fx !== 0) map.set(e.accountId, (map.get(e.accountId) ?? 0) + fx);
  }
  return map;
}

export function partyBalances(entries: Entry[]): Map<string, Kurus> {
  const map = new Map<string, Kurus>();
  for (const e of entries) {
    if (!isActive(e) || !e.partyId) continue;
    const fx = partyEffect(e);
    if (fx === 0) continue;
    map.set(e.partyId, (map.get(e.partyId) ?? 0) + fx);
  }
  return map;
}

export interface ReceivablesSummary {
  alacak: Kurus;
  alacakCount: number;
  borc: Kurus;
  borcCount: number;
}

export function receivables(balances: Map<string, Kurus>, activePartyIds?: Set<string>): ReceivablesSummary {
  const out: ReceivablesSummary = { alacak: 0, alacakCount: 0, borc: 0, borcCount: 0 };
  for (const [id, b] of balances) {
    if (activePartyIds && !activePartyIds.has(id)) continue;
    if (b > 0) {
      out.alacak += b;
      out.alacakCount++;
    } else if (b < 0) {
      out.borc += -b;
      out.borcCount++;
    }
  }
  return out;
}

export interface PeriodTotals {
  income: Kurus;
  expense: Kurus;
  net: Kurus;
  kasaIn: Kurus;
  kasaOut: Kurus;
  count: number;
}

export function periodTotals(entries: Entry[], from: ISODate, to: ISODate): PeriodTotals {
  const t: PeriodTotals = { income: 0, expense: 0, net: 0, kasaIn: 0, kasaOut: 0, count: 0 };
  for (const e of entries) {
    if (!isActive(e) || e.date < from || e.date > to) continue;
    t.count++;
    t.income += saleSign(e) * e.amount;
    if (isExpense(e)) t.expense += e.amount;
    const k = kasaEffect(e);
    if (k > 0) t.kasaIn += k;
    if (k < 0) t.kasaOut += -k;
  }
  t.net = t.income - t.expense;
  return t;
}

export interface CategorySlice {
  categoryId: string | null;
  name: string;
  total: Kurus;
}

export function byCategory(
  entries: Entry[],
  categories: Category[],
  from: ISODate,
  to: ISODate,
  kind: 'gelir' | 'gider',
): CategorySlice[] {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const sums = new Map<string | null, Kurus>();
  for (const e of entries) {
    if (!isActive(e) || e.date < from || e.date > to) continue;
    if (kind === 'gelir' ? saleSign(e) === 0 : !isExpense(e)) continue;
    sums.set(e.categoryId, (sums.get(e.categoryId) ?? 0) + (kind === 'gelir' ? saleSign(e) : 1) * e.amount);
  }
  return [...sums.entries()]
    .map(([categoryId, total]) => ({
      categoryId,
      total,
      name: (categoryId && names.get(categoryId)) || (kind === 'gelir' ? 'Diğer gelir' : 'Diğer gider'),
    }))
    .sort((a, b) => b.total - a.total);
}

export interface MonthPoint {
  month0: number;
  income: Kurus;
  expense: Kurus;
}

export function yearSeries(entries: Entry[], year: number): MonthPoint[] {
  const pts: MonthPoint[] = Array.from({ length: 12 }, (_, m) => ({ month0: m, income: 0, expense: 0 }));
  const y = String(year);
  for (const e of entries) {
    if (!isActive(e) || e.date.slice(0, 4) !== y) continue;
    const m = Number(e.date.slice(5, 7)) - 1;
    pts[m].income += saleSign(e) * e.amount;
    if (isExpense(e)) pts[m].expense += e.amount;
  }
  return pts;
}

export interface KdvSummary {
  /** KDV inside sales (hesaplanan). */
  sales: Kurus;
  /** KDV inside purchases and expenses (indirilecek). */
  purchases: Kurus;
  /** sales − purchases; positive means payable. */
  payable: Kurus;
  tracked: number;
}

export function kdvSummary(entries: Entry[], from: ISODate, to: ISODate): KdvSummary {
  const s: KdvSummary = { sales: 0, purchases: 0, payable: 0, tracked: 0 };
  for (const e of entries) {
    if (!isActive(e) || e.date < from || e.date > to || !e.kdvRate) continue;
    const k = kdvOfGross(e.amount, e.kdvRate);
    if (isIncome(e)) {
      s.sales += k;
      s.tracked++;
    } else if (isExpense(e)) {
      s.purchases += k;
      s.tracked++;
    }
  }
  s.payable = s.sales - s.purchases;
  return s;
}

/** Waiting cheques/notes that are overdue or fall due within `days`, earliest first. */
export function upcomingCheques(cheques: Cheque[], today: ISODate, days = 14): Cheque[] {
  const limit = addDays(today, days);
  return cheques
    .filter((c) => isActive(c) && c.status === 'bekliyor' && c.dueDate <= limit)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type DueLevel = 'gecti' | 'yakin' | 'uzak';

export function dueLevel(due: ISODate, today: ISODate): DueLevel {
  const d = daysBetween(today, due);
  if (d < 0) return 'gecti';
  if (d <= 3) return 'yakin';
  return 'uzak';
}

export interface StatementRow {
  entry: Entry;
  effect: Kurus;
  /** Running balance after this row; positive = they owe you. */
  balance: Kurus;
}

/** A person's account statement (ekstre) in date order, with a running balance. */
export function statement(entries: Entry[], partyId: string): StatementRow[] {
  const rows = entries
    .filter((e) => e.partyId === partyId && isActive(e) && partyEffect(e) !== 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  let bal = 0;
  return rows.map((entry) => {
    const effect = partyEffect(entry);
    bal += effect;
    return { entry, effect, balance: bal };
  });
}

/** Plain-Turkish sentence for a balance, as he would say it. */
export function balanceSentence(b: Kurus): { short: string; tone: 'alacak' | 'borc' | 'kapali' } {
  if (b > 0) return { short: 'Size borçlu', tone: 'alacak' };
  if (b < 0) return { short: 'Siz borçlusunuz', tone: 'borc' };
  return { short: 'Hesap kapalı', tone: 'kapali' };
}

/* ── Sales with product lines ───────────────────────────── */

/** A line's total in kuruş, rounded once. */
export const lineTotal = (i: Pick<SaleItem, 'qty' | 'unitPrice'>): Kurus => Math.round(i.qty * i.unitPrice);

export const itemsTotal = (items: Pick<SaleItem, 'qty' | 'unitPrice'>[]): Kurus => items.reduce((sum, i) => sum + lineTotal(i), 0);

/** Applies a percentage change and rounds to `step` kuruş (100 = whole lira). Never below zero. */
export function bumpPrice(price: Kurus, percent: number, step: Kurus = 100): Kurus {
  const raw = price * (1 + percent / 100);
  const rounded = step > 1 ? Math.round(raw / step) * step : Math.round(raw);
  return Math.max(0, rounded);
}

/** Profit on one unit when both prices are known: "Kâr: 12,50 ₺ (%25)". The percentage is on the cost. */
export function margin(price: Kurus | null | undefined, cost: Kurus | null | undefined): { diff: Kurus; pct: number; text: string } | null {
  if (price === null || price === undefined || cost === null || cost === undefined || cost <= 0) return null;
  const diff = price - cost;
  const pct = Math.round((diff / cost) * 1000) / 10;
  return { diff, pct, text: `${diff >= 0 ? 'Kâr' : 'Zarar'}: ${formatTL(Math.abs(diff), true)} (%${Math.abs(pct).toLocaleString('tr-TR')})` };
}

/** Rounding that suits a price: whole lira from 100 ₺, 50 kuruş from 10 ₺, 5 kuruş below. */
export const priceStep = (k: Kurus): Kurus => (k >= 10_000 ? 100 : k >= 1_000 ? 50 : 5);

export interface SalesBreakdown {
  /** Paid now (peşin satış / gelir). */
  cash: Kurus;
  /** On credit (veresiye). */
  credit: Kurus;
  /** Collected from customers (tahsilat). */
  collected: Kurus;
  /** Paid to suppliers (borç ödemesi). */
  paidOut: Kurus;
  saleCount: number;
}

export function salesBreakdown(entries: Entry[], from: ISODate, to: ISODate): SalesBreakdown {
  const out: SalesBreakdown = { cash: 0, credit: 0, collected: 0, paidOut: 0, saleCount: 0 };
  for (const e of entries) {
    if (!isActive(e) || e.date < from || e.date > to) continue;
    if (e.type === 'gelir') {
      out.cash += e.amount;
      out.saleCount++;
    } else if (e.type === 'veresiye') {
      out.credit += e.amount;
      out.saleCount++;
    } else if (e.type === 'iade') out.credit -= e.amount;
    else if (e.type === 'tahsilat') out.collected += e.amount;
    else if (e.type === 'odeme') out.paidOut += e.amount;
  }
  return out;
}

export interface ProductSales {
  key: string;
  name: string;
  qty: number;
  unit: SaleItem['unit'];
  total: Kurus;
  /** Profit on the lines whose cost was known, or null when none was. */
  profit: Kurus | null;
}

/** Cost of one sale line, or null when its cost was not saved. */
export const lineCost = (i: Pick<SaleItem, 'qty' | 'unitCost'>): Kurus | null => (i.unitCost === null || i.unitCost === undefined ? null : Math.round(i.qty * i.unitCost));

export interface GrossProfit {
  /** Sales whose cost is known: what they brought in. */
  revenue: Kurus;
  /** What those goods cost (geliş fiyatı × miktar). */
  cost: Kurus;
  /** revenue − cost. */
  profit: Kurus;
  /** Sales whose cost is not known (no geliş fiyatı, free lines, plain amounts); left out of the profit. */
  unknown: Kurus;
}

/**
 * Profit on goods sold in a period (brüt kâr): selling price minus the cost saved on each sale line.
 * Expenses such as rent are not taken off; that is the "Kâr" on the main board.
 */
export function grossProfit(entries: Entry[], from: ISODate, to: ISODate): GrossProfit {
  const out: GrossProfit = { revenue: 0, cost: 0, profit: 0, unknown: 0 };
  for (const e of entries) {
    const s = saleSign(e);
    if (!isActive(e) || e.date < from || e.date > to || s === 0) continue;
    if (!e.items?.length) {
      out.unknown += s * e.amount;
      continue;
    }
    for (const i of e.items) {
      const cost = lineCost(i);
      if (cost === null) out.unknown += s * lineTotal(i);
      else {
        out.revenue += s * lineTotal(i);
        out.cost += s * cost;
      }
    }
  }
  out.profit = out.revenue - out.cost;
  return out;
}

/** Best sellers in a period, by revenue. Lines are grouped by product, or by name for free lines. */
export function topProducts(entries: Entry[], from: ISODate, to: ISODate, limit = 10): ProductSales[] {
  const map = new Map<string, ProductSales>();
  for (const e of entries) {
    const s = saleSign(e);
    if (!isActive(e) || e.date < from || e.date > to || !e.items || s === 0) continue;
    for (const i of e.items) {
      const key = i.productId ?? `ad:${i.name.toLocaleLowerCase('tr-TR')}`;
      const cur = map.get(key) ?? { key, name: i.name, qty: 0, unit: i.unit, total: 0, profit: null };
      cur.qty += s * i.qty;
      cur.total += s * lineTotal(i);
      const cost = lineCost(i);
      if (cost !== null) cur.profit = (cur.profit ?? 0) + s * (lineTotal(i) - cost);
      map.set(key, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

export interface ProfitRow {
  key: string;
  name: string;
  /** Sales of lines whose cost is known. */
  revenue: Kurus;
  profit: Kurus;
  /** Profit as a share of those sales, one decimal. */
  pct: number;
}

/**
 * Profit per product or per product group in a period, from sale lines that saved a cost.
 * Loss-making rows come first (biggest loss first), then the rest by profit. `groupOf` names the
 * group of a product id ('' for none).
 */
export function profitBy(entries: Entry[], from: ISODate, to: ISODate, by: 'product' | 'group', groupOf: (productId: string | null) => string): ProfitRow[] {
  const map = new Map<string, ProfitRow>();
  for (const e of entries) {
    const s = saleSign(e);
    if (!isActive(e) || e.date < from || e.date > to || !e.items || s === 0) continue;
    for (const i of e.items) {
      const cost = lineCost(i);
      if (cost === null) continue;
      const key = by === 'group' ? groupOf(i.productId).trim() : (i.productId ?? `ad:${i.name.toLocaleLowerCase('tr-TR')}`);
      const row = map.get(key) ?? { key, name: by === 'group' ? key : i.name, revenue: 0, profit: 0, pct: 0 };
      row.revenue += s * lineTotal(i);
      row.profit += s * (lineTotal(i) - cost);
      map.set(key, row);
    }
  }
  const rows = [...map.values()];
  for (const r of rows) r.pct = r.revenue ? Math.round((r.profit / r.revenue) * 1000) / 10 : 0;
  return rows.sort((a, b) => (a.profit < 0 || b.profit < 0 ? a.profit - b.profit : b.profit - a.profit));
}

/** Quantity in Turkish style: 3, 1,5, 0,25. */
export function formatQty(q: number): string {
  return (Math.round(q * 1000) / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 3 });
}

/* ── Barcodes ──────────────────────────────────────────── */

/** Same barcode read as UPC-A or EAN-13 differs only by leading zeros, so numeric codes compare without them. */
const barcodeKey = (s: string) => {
  const t = s.trim().replace(/\s+/g, '');
  return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t.toLocaleUpperCase('tr-TR');
};

/** The product with this code or barcode, if any. */
export function findByBarcode<P extends { code: string }>(products: P[], scanned: string): P | undefined {
  const k = barcodeKey(scanned);
  if (!k) return undefined;
  return products.find((p) => p.code.trim() !== '' && barcodeKey(p.code) === k);
}
