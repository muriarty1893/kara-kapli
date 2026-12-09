import * as XLSX from 'xlsx';
import { formatDateNumeric } from './dates';
import { nextStamp } from './sync';
import { ENTRY_META, formatQty, lineTotal } from './ledger';
import { parseAmount } from './money';
import type { StockLevel } from './stock';
import type { Category, Entry, Kurus, Party, PartyKind, Product, ProductUnit, StockCount } from './types';

/*
 * Excel in and out. Export writes a real .xlsx with one sheet per list. Import reads
 * a sheet of products (new ones are added, known ones get the new price) and a sheet
 * of people (new ones are added with their balance). Transactions are never imported:
 * a wrong column there would quietly change his books.
 */

export const UNITS: { value: ProductUnit; label: string }[] = [
  { value: 'adet', label: 'Adet' },
  { value: 'kg', label: 'Kg' },
  { value: 'metre', label: 'Metre' },
  { value: 'litre', label: 'Litre' },
  { value: 'paket', label: 'Paket' },
  { value: 'koli', label: 'Koli' },
];
/** Lower-case unit for running text: "85 ₺ / paket". */
export const unitLabel = (u: string) => UNITS.find((x) => x.value === u)?.label.toLocaleLowerCase('tr-TR') ?? u;
const UNIT_LABEL = Object.fromEntries(UNITS.map((u) => [u.value, u.label])) as Record<ProductUnit, string>;
const METHOD_LABEL = { nakit: 'Nakit', kart: 'Kart', havale: 'Havale/EFT' } as const;
const MONEY_FMT = '#,##0.00';

const lira = (k: Kurus) => Math.round(k) / 100;

function sheet(rows: Record<string, string | number>[], header: string[], widths: number[], moneyCols: string[]) {
  const ws = XLSX.utils.json_to_sheet(rows, { header });
  ws['!cols'] = widths.map((wch) => ({ wch }));
  const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
  for (const col of moneyCols) {
    const c = header.indexOf(col);
    if (c < 0) continue;
    for (let r = 1; r <= range.e.r; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === 'n') cell.z = MONEY_FMT;
    }
  }
  return ws;
}

export interface ExportInput {
  products?: Product[];
  /** Current stock of tracked products, for the "Stok" column. */
  stock?: Map<string, StockLevel>;
  parties?: Party[];
  balances?: Map<string, Kurus>;
  entries?: Entry[];
  partyById: Map<string, Party>;
  categoryById: Map<string, Category>;
  accountById?: Map<string, { name: string }>;
}

export const PRODUCT_HEADER = ['Ürün adı', 'Grup', 'Birim', 'Stok', 'Fiyat (₺)', 'Geliş fiyatı (₺)', 'Kod', 'Not'];
const PRODUCT_WIDTHS = [34, 16, 9, 8, 13, 15, 16, 24];
export const PARTY_HEADER = ['Adı', 'Tür', 'Telefon', 'Adres', 'Bakiye (₺)', 'Durum', 'Not'];
const ENTRY_HEADER = ['Tarih', 'Tür', 'Kişi', 'Kategori', 'Ödeme', 'Tutar (₺)', 'Ürünler', 'KDV %', 'Not', 'Durum'];

export function buildWorkbook(input: ExportInput): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  if (input.products) {
    const rows = [...input.products]
      .sort((a, b) => a.group.localeCompare(b.group, 'tr') || a.name.localeCompare(b.name, 'tr'))
      .map((p) => ({
        'Ürün adı': p.name,
        Grup: p.group,
        Birim: UNIT_LABEL[p.unit] ?? p.unit,
        Stok: input.stock?.get(p.id)?.qty ?? '',
        'Fiyat (₺)': lira(p.price),
        'Geliş fiyatı (₺)': p.cost ? lira(p.cost) : '',
        Kod: p.code,
        Not: p.note,
      }));
    XLSX.utils.book_append_sheet(wb, sheet(rows, PRODUCT_HEADER, PRODUCT_WIDTHS, ['Fiyat (₺)', 'Geliş fiyatı (₺)']), 'Ürünler');
  }
  if (input.parties) {
    const bal = input.balances ?? new Map<string, Kurus>();
    const rows = [...input.parties]
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      .map((p) => {
        const b = bal.get(p.id) ?? 0;
        return {
          Adı: p.name,
          Tür: p.kind === 'musteri' ? 'Müşteri' : 'Toptancı',
          Telefon: p.phone,
          Adres: p.address ?? '',
          'Bakiye (₺)': lira(b),
          Durum: b > 0 ? 'Bize borçlu' : b < 0 ? 'Biz borçluyuz' : 'Kapalı',
          Not: p.note,
        };
      });
    XLSX.utils.book_append_sheet(wb, sheet(rows, PARTY_HEADER, [28, 10, 16, 32, 13, 14, 24], ['Bakiye (₺)']), 'Müşteriler');
  }
  if (input.entries) {
    const rows = [...input.entries]
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
      .map((e) => ({
        Tarih: formatDateNumeric(e.date),
        Tür: ENTRY_META[e.type].verb,
        Kişi: (e.partyId && input.partyById.get(e.partyId)?.name) || '',
        Kategori: (e.categoryId && input.categoryById.get(e.categoryId)?.name) || '',
        Ödeme: e.method
          ? `${METHOD_LABEL[e.method]}${e.accountId && input.accountById?.get(e.accountId) ? ` → ${input.accountById.get(e.accountId)!.name}` : ''}`
          : '',
        'Tutar (₺)': lira(e.amount),
        Ürünler: (e.items ?? []).map((i) => `${formatQty(i.qty)} ${UNIT_LABEL[i.unit] ?? ''} ${i.name} (${(lira(lineTotal(i))).toLocaleString('tr-TR')} ₺)`).join(', '),
        'KDV %': e.kdvRate ?? '',
        Not: e.note,
        Durum: e.deletedAt ? 'İptal' : '',
      }));
    XLSX.utils.book_append_sheet(wb, sheet(rows, ENTRY_HEADER, [11, 18, 22, 16, 11, 13, 40, 6, 24, 7], ['Tutar (₺)']), 'İşlemler');
  }
  return wb;
}

export const workbookToBase64 = (wb: XLSX.WorkBook): string => XLSX.write(wb, { type: 'base64', bookType: 'xlsx', compression: true });

/* ── Import ─────────────────────────────────────────────── */

export class ImportError extends Error {}

const norm = (s: unknown) =>
  String(s ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9çğıöşü]/g, '');

type Col<K extends string> = Partial<Record<K, number>>;

function findCols<K extends string>(header: unknown[], spec: Record<K, (h: string) => boolean>): Col<K> {
  const out: Col<K> = {};
  header.forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
    for (const k of Object.keys(spec) as K[]) {
      if (out[k] === undefined && spec[k](n)) {
        out[k] = i;
        break;
      }
    }
  });
  return out;
}

const PRODUCT_COLS = {
  // Before price: "Geliş fiyatı" also contains "fiyat", and the first matching key takes the column.
  cost: (h: string) => ['geliş', 'gelis', 'alış', 'alis', 'maliyet'].some((w) => h.startsWith(w)),
  stock: (h: string) => h.startsWith('stok') || h === 'adetstok' || h === 'mevcut',
  price: (h: string) => h.includes('fiyat') || h === 'tutar' || h.startsWith('tutar'),
  name: (h: string) => ['ad', 'adı', 'adi', 'isim', 'ürün', 'urun', 'mal', 'malzeme'].includes(h) || h.startsWith('ürünad') || h.startsWith('urunad') || h.startsWith('malad') || h === 'ürünismi',
  unit: (h: string) => h === 'birim' || h === 'birimi',
  group: (h: string) => h.startsWith('grup') || h.startsWith('kategori') || h === 'çeşit' || h === 'cins',
  code: (h: string) => h.includes('kod') || h.includes('barkod'),
  note: (h: string) => h === 'not' || h === 'açıklama' || h === 'aciklama',
};

const PARTY_COLS = {
  balance: (h: string) => h.startsWith('bakiye') || h === 'borç' || h === 'borc' || h === 'alacak' || h.startsWith('borçtutar'),
  name: (h: string) =>
    ['ad', 'adı', 'adi', 'isim', 'adsoyad', 'adısoyadı', 'adisoyadi', 'müşteri', 'musteri', 'firma', 'unvan', 'ünvan', 'kişi', 'kisi', 'cari'].includes(h) ||
    h.startsWith('müşteriad') ||
    h.startsWith('musteriad') ||
    h.startsWith('firmaad') ||
    h.startsWith('cariad'),
  phone: (h: string) => h.startsWith('telefon') || h === 'tel' || h === 'gsm' || h.startsWith('cep'),
  address: (h: string) => h.startsWith('adres') || h === 'açıkadres' || h === 'acikadres',
  kind: (h: string) => h === 'tür' || h === 'tur' || h === 'tip' || h === 'türü',
  status: (h: string) => h === 'durum' || h === 'durumu',
  note: (h: string) => h === 'not' || h === 'açıklama' || h === 'aciklama',
};

/** Money from a cell: numbers are lira, text is read the Turkish way ("1.250,50 ₺"). */
export function cellMoney(v: unknown): Kurus | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v * 100);
  if (typeof v !== 'string') return null;
  const neg = /^\s*[-−]/.test(v);
  const k = parseAmount(v.replace(/[^0-9.,]/g, ''));
  return k === null ? null : neg ? -k : k;
}

function unitOf(v: unknown): ProductUnit | null {
  const n = norm(v);
  if (!n) return null;
  if (n.startsWith('ad')) return 'adet';
  if (n.startsWith('kg') || n.startsWith('kilo')) return 'kg';
  if (n === 'm' || n.startsWith('metre') || n === 'mt') return 'metre';
  if (n === 'l' || n === 'lt' || n.startsWith('litre')) return 'litre';
  if (n.startsWith('paket') || n === 'pk') return 'paket';
  if (n.startsWith('koli')) return 'koli';
  return null;
}

/** A stock quantity from a cell: a number, or text like "12,5". Null when empty or not a quantity. */
function cellQty(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 1000) / 1000 : null;
  const t = text(v).replace(/\s/g, '');
  return /^\d+(?:[.,]\d+)?$/.test(t) ? Math.round(Number(t.replace(',', '.')) * 1000) / 1000 : null;
}

/** The template's example rows start with "Örnek:" and are never imported. */
const isSample = (name: string) => /^örnek\s*:/i.test(name.toLocaleLowerCase('tr-TR'));
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');

/** First rows (of up to 5) that look like a header for this kind of list. */
function headerRow<K extends string>(rows: unknown[][], spec: Record<K, (h: string) => boolean>, needs: NoInfer<K>[]) {
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const cols = findCols(rows[i] ?? [], spec);
    if (needs.every((k) => cols[k] !== undefined)) return { index: i, cols };
  }
  return null;
}

export interface ImportPlan {
  newProducts: Product[];
  /** Stock counts from a filled "Stok" column, dated the import day. */
  counts: StockCount[];
  /** Existing products with their new values. */
  changedProducts: Product[];
  /** How many of the changed products got a new price. */
  priceChanges: number;
  newParties: Party[];
  /** Opening balances for the new people. */
  openings: Entry[];
  /** People already in the book; their balance was left alone. */
  knownParties: number;
  skippedRows: number;
}

export interface ImportContext {
  products: Product[];
  parties: Party[];
  today: string;
  now: number;
  makeId: () => string;
}

export function planImport(wb: XLSX.WorkBook, ctx: ImportContext): ImportPlan {
  const plan: ImportPlan = { newProducts: [], counts: [], changedProducts: [], priceChanges: 0, newParties: [], openings: [], knownParties: 0, skippedRows: 0 };
  const base = () => ({ id: ctx.makeId(), createdAt: ctx.now, updatedAt: ctx.now, deletedAt: null });

  const activeProducts = ctx.products.filter((p) => p.deletedAt === null);
  const byCode = new Map(activeProducts.filter((p) => p.code.trim()).map((p) => [norm(p.code), p]));
  const byName = new Map(activeProducts.map((p) => [nameKey(p.name), p]));
  const touched = new Map<string, Product>();
  const fresh = new Map<string, Product>();
  const countFor = new Map<string, number>();

  const partyNames = new Map(ctx.parties.filter((p) => p.deletedAt === null).map((p) => [nameKey(p.name), p]));
  const freshParties = new Map<string, Party>();
  let sawAny = false;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false, defval: null });
    if (rows.length === 0) continue;
    const sn = norm(sheetName);
    if (sn.includes('işlem') || sn.includes('islem') || sn.includes('hareket')) continue;

    const prodHead = headerRow(rows, PRODUCT_COLS, ['name', 'price']);
    const partyHead = headerRow(rows, PARTY_COLS, ['name']);
    const looksParty =
      sn.includes('müşteri') || sn.includes('musteri') || sn.includes('kişi') || sn.includes('kisi') || sn.includes('cari') || sn.includes('toptanc');
    const looksProduct = sn.includes('ürün') || sn.includes('urun') || sn.includes('fiyat') || sn.includes('katalog') || sn.includes('mal');

    if (prodHead && (looksProduct || !looksParty)) {
      sawAny = true;
      const c = prodHead.cols;
      for (const r of rows.slice(prodHead.index + 1)) {
        const name = text(r[c.name!]).replace(/\s+/g, ' ');
        if (isSample(name)) continue;
        const price = cellMoney(r[c.price!]);
        if (!name || price === null || price < 0) {
          if (name || r.some((x) => text(x))) plan.skippedRows++;
          continue;
        }
        const code = c.code !== undefined ? text(r[c.code]) : '';
        const unit = c.unit !== undefined ? unitOf(r[c.unit]) : null;
        const group = c.group !== undefined ? text(r[c.group]) : null;
        const note = c.note !== undefined ? text(r[c.note]) : null;
        // An empty cost cell leaves the cost alone; it never wipes one out.
        const costCell = c.cost !== undefined ? cellMoney(r[c.cost]) : null;
        const cost = costCell !== null && costCell > 0 ? costCell : null;
        const stockQty = c.stock !== undefined ? cellQty(r[c.stock]) : null;
        const known = (code && byCode.get(norm(code))) || byName.get(nameKey(name));
        if (known && stockQty !== null) countFor.set(known.id, stockQty);
        if (known) {
          const prev = touched.get(known.id) ?? known;
          const next: Product = {
            ...prev,
            price,
            unit: unit ?? prev.unit,
            group: group ?? prev.group,
            code: code || prev.code,
            note: note ?? prev.note,
            cost: cost ?? prev.cost ?? null,
            priceUpdatedAt: price !== known.price ? ctx.now : known.priceUpdatedAt,
            updatedAt: nextStamp(prev.updatedAt, ctx.now),
          };
          const same = next.price === known.price && next.unit === known.unit && next.group === known.group && next.code === known.code && next.note === known.note && next.cost === (known.cost ?? null);
          if (same) touched.delete(known.id);
          else touched.set(known.id, next);
        } else {
          const key = nameKey(name);
          const prev = fresh.get(key);
          fresh.set(key, {
            ...(prev ?? base()),
            name,
            price,
            unit: unit ?? prev?.unit ?? 'adet',
            group: group ?? '',
            code,
            note: note ?? '',
            cost: cost ?? prev?.cost ?? null,
            priceUpdatedAt: ctx.now,
          });
          if (stockQty !== null) countFor.set(fresh.get(key)!.id, stockQty);
        }
      }
      continue;
    }

    if (partyHead && (looksParty || !prodHead)) {
      const c = partyHead.cols;
      if (c.balance === undefined && c.phone === undefined && !looksParty) continue;
      sawAny = true;
      for (const r of rows.slice(partyHead.index + 1)) {
        const name = text(r[c.name!]).replace(/\s+/g, ' ');
        if (isSample(name)) continue;
        if (name.length < 2) {
          if (r.some((x) => text(x))) plan.skippedRows++;
          continue;
        }
        const key = nameKey(name);
        if (partyNames.has(key)) {
          plan.knownParties++;
          continue;
        }
        if (freshParties.has(key)) continue;
        const kindText = c.kind !== undefined ? norm(r[c.kind]) : '';
        const kind: PartyKind = /topt|tedarik|satıcı|satici|firma/.test(kindText) ? 'tedarikci' : 'musteri';
        let bal = c.balance !== undefined ? cellMoney(r[c.balance]) ?? 0 : 0;
        const status = c.status !== undefined ? norm(r[c.status]) : '';
        if (bal > 0 && status.includes('bizborçlu')) bal = -bal;
        const p: Party = { ...base(), name, phone: c.phone !== undefined ? text(r[c.phone]) : '', address: c.address !== undefined ? text(r[c.address]) : '', kind, note: c.note !== undefined ? text(r[c.note]) : '' };
        freshParties.set(key, p);
        if (bal !== 0) {
          plan.openings.push({
            ...base(),
            type: bal > 0 ? 'acilisAlacak' : 'acilisBorc',
            amount: Math.abs(bal),
            date: ctx.today,
            categoryId: null,
            partyId: p.id,
            method: null,
            kdvRate: null,
            note: 'Açılış bakiyesi (Excel)',
            chequeId: null,
          });
        }
      }
    }
  }

  if (!sawAny) {
    throw new ImportError(
      'Dosyada ürün ya da müşteri listesi bulunamadı. Ürünler için “Ürün adı” ve “Fiyat”, müşteriler için “Adı” ve “Bakiye” başlıklı sütunlar olmalı.',
    );
  }
  plan.newProducts = [...fresh.values()];
  plan.counts = [...countFor].map(([productId, qty]) => ({ ...base(), productId, qty, date: ctx.today, note: 'Excel' }));
  plan.changedProducts = [...touched.values()];
  plan.priceChanges = plan.changedProducts.filter((p) => p.price !== ctx.products.find((x) => x.id === p.id)?.price).length;
  plan.newParties = [...freshParties.values()];
  return plan;
}

export function readWorkbook(base64: string): XLSX.WorkBook {
  try {
    return XLSX.read(base64, { type: 'base64', cellDates: false, dense: false });
  } catch {
    throw new ImportError('Dosya açılamadı. Excel (.xlsx, .xls) ya da CSV dosyası seçin.');
  }
}

/** A blank sheet he can fill in on a computer and import. */
export function templateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const p = XLSX.utils.aoa_to_sheet([PRODUCT_HEADER, ['Örnek: Vida 4x40 (100 adet)', 'Vida', 'Paket', 40, 85.5, 70, '', '']]);
  p['!cols'] = PRODUCT_WIDTHS.map((wch) => ({ wch }));
  const m = XLSX.utils.aoa_to_sheet([PARTY_HEADER, ['Örnek: Ahmet Usta', 'Müşteri', '05xx xxx xx xx', 'Cumhuriyet Mah. Atatürk Cad. No 5, Merkez', 1250, 'Bize borçlu', '']]);
  m['!cols'] = [28, 10, 16, 32, 13, 14, 24].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, p, 'Ürünler');
  XLSX.utils.book_append_sheet(wb, m, 'Müşteriler');
  return wb;
}
