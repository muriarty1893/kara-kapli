/**
 * Account statements (hesap ekstresi) and receipts (fiş / makbuz) to send to a customer or wholesaler.
 *
 * Each document is built once as plain data, then drawn twice: as HTML for the PDF (expo-print)
 * and as a React Native view for the image. Neither is a tax document; the footer says so.
 */
import { formatDateNumeric, toISO } from './dates';
import { formatQty, isActive, partyEffect, statement } from './ledger';
import { amountToWordsTR, formatTL } from './money';
import type { Entry, ISODate, Kurus, Party, Product, Settings, ShopInfo } from './types';

export const EMPTY_SHOP: ShopInfo = { name: '', phone: '', address: '', taxOffice: '', taxNumber: '', fax: '', website: '', email: '' };

/** Note on the collection the sale screen saves for the part paid at the till. */
export const PAID_AT_SALE_NOTE = 'Satışta peşin ödenen kısım';

export const NOT_A_TAX_DOCUMENT = 'Bilgi amaçlıdır, mali değeri yoktur. Fatura yerine geçmez.';

/** Money on documents always shows kuruş: "1.250,00 ₺". */
export const docTL = (k: Kurus) => formatTL(k, true);

/** Shop header lines, skipping empty fields. The first line is the shop's name. */
export function shopLines(shop: ShopInfo, fallbackName: string): string[] {
  const t = (s: string) => s.trim();
  const tax = [t(shop.taxOffice) && `${t(shop.taxOffice)} V.D.`, t(shop.taxNumber) && `VKN/TCKN ${t(shop.taxNumber)}`].filter(Boolean).join(' · ');
  const contact = [t(shop.phone) && `Tel ${t(shop.phone)}`, t(shop.fax) && `Faks ${t(shop.fax)}`].filter(Boolean).join(' · ');
  const web = [t(shop.email), t(shop.website)].filter(Boolean).join(' · ');
  return [t(shop.name) || t(fallbackName), t(shop.address), contact, tax, web].filter((l): l is string => !!l);
}

/**
 * One-off upgrade for the phones the app ran on before it was shared (the developer's father's):
 * for a while their documents were headed "İnter Musluk Mahmut" whenever the shop name was empty,
 * so that name is written into their settings once. Returns the settings to save, or null when
 * there is nothing to do: already done, or a fresh install (no settings yet), which starts empty.
 */
export function seedShopName(s: Settings | null): Settings | null {
  if (!s || s.shopNameSeeded) return null;
  const shop = { ...EMPTY_SHOP, ...s.shop };
  return { ...s, shopNameSeeded: true, shop: s.onboarded && !shop.name.trim() ? { ...shop, name: 'İnter Musluk Mahmut' } : shop };
}

/** Short reference printed on a receipt, so both sides can refer to it later. */
export const docNumber = (id: string) => id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLocaleUpperCase('tr-TR');

const METHOD = { nakit: 'Nakit', kart: 'Kart', havale: 'Havale / EFT' } as const;

/** One line describing an entry on a statement: what was sold, or what kind of payment. */
export function entryDescription(e: Entry): string {
  const base: Record<Entry['type'], string> = {
    veresiye: 'Satış',
    gelir: 'Satış',
    tahsilat: 'Ödeme alındı',
    alis: 'Mal alımı',
    odeme: 'Ödeme yapıldı',
    acilisAlacak: 'Devreden bakiye',
    acilisBorc: 'Devreden bakiye',
    gider: 'Gider',
    devir: 'Kasa devri',
    iade: 'İade (mal geri geldi)',
  };
  let s = base[e.type];
  if ((e.type === 'tahsilat' || e.type === 'odeme') && e.method) s += ` (${METHOD[e.method]})`;
  if (e.items?.length) {
    const shown = e.items.slice(0, 3).map((i) => `${i.name} × ${formatQty(i.qty)}`);
    if (e.items.length > 3) shown.push(`+${e.items.length - 3} kalem`);
    s += `: ${shown.join(', ')}`;
  }
  if (e.note.trim() && !e.chequeId) s += ` — ${e.note.trim()}`;
  return s;
}

/* ── Statement ─────────────────────────────────────────── */

export interface StatementLine {
  date: ISODate;
  text: string;
  /** Raises what they owe us (sale, our payment to them). Shown in the "Borç" column. */
  debit: Kurus;
  /** Lowers it (their payment, our purchase on credit). Shown in the "Alacak" column. */
  credit: Kurus;
  /** Running balance after this line; positive means they owe us. */
  balance: Kurus;
}

export interface StatementDoc {
  shop: string[];
  partyName: string;
  partyPhone: string;
  partyAddress: string;
  /** First day shown, or null for the whole history. */
  from: ISODate | null;
  to: ISODate;
  /** Balance carried in from before `from`. */
  opening: Kurus;
  lines: StatementLine[];
  totalDebit: Kurus;
  totalCredit: Kurus;
  closing: Kurus;
  issuedAt: Date;
}

export function buildStatement(opts: {
  entries: Entry[];
  party: Party;
  shop: ShopInfo;
  ownerName: string;
  from: ISODate | null;
  to: ISODate;
  now?: Date;
}): StatementDoc {
  const { party, from, to } = opts;
  const rows = statement(opts.entries, party.id).filter((r) => r.entry.date <= to);
  const before = from ? rows.filter((r) => r.entry.date < from) : [];
  const opening = before.length ? before[before.length - 1].balance : 0;
  const shown = from ? rows.filter((r) => r.entry.date >= from) : rows;
  const lines = shown.map(({ entry, effect, balance }) => ({
    date: entry.date,
    text: entryDescription(entry),
    debit: effect > 0 ? effect : 0,
    credit: effect < 0 ? -effect : 0,
    balance,
  }));
  return {
    shop: shopLines(opts.shop, opts.ownerName),
    partyName: party.name,
    partyPhone: party.phone,
    partyAddress: party.address ?? '',
    from,
    to,
    opening,
    lines,
    totalDebit: lines.reduce((s, l) => s + l.debit, 0),
    totalCredit: lines.reduce((s, l) => s + l.credit, 0),
    closing: lines.length ? lines[lines.length - 1].balance : opening,
    issuedAt: opts.now ?? new Date(),
  };
}

/** "1.250,00 ₺ (B)": B = they owe us (borçlu), A = we owe them (alacaklı). */
export const balanceCell = (b: Kurus) => (b === 0 ? docTL(0) : `${docTL(Math.abs(b))} ${b > 0 ? '(B)' : '(A)'}`);

/** The closing balance as a sentence addressed to the reader of the statement. */
export function closingSentence(b: Kurus): string {
  if (b > 0) return `Bize ${docTL(b)} borcunuz bulunmaktadır.`;
  if (b < 0) return `Size ${docTL(-b)} borcumuz bulunmaktadır.`;
  return 'Hesabınız kapalıdır, borç bulunmamaktadır.';
}

export const periodText = (d: Pick<StatementDoc, 'from' | 'to'>) =>
  d.from ? `${formatDateNumeric(d.from)} – ${formatDateNumeric(d.to)}` : `${formatDateNumeric(d.to)} tarihine kadar tüm hareketler`;

/* ── Receipt ───────────────────────────────────────────── */

export type ReceiptKind = 'satis' | 'tahsilat' | 'odeme';

export interface ReceiptLine {
  name: string;
  qty: string;
  unitPrice: Kurus;
  total: Kurus;
}

export interface ReceiptDoc {
  kind: ReceiptKind;
  title: string;
  number: string;
  date: ISODate;
  shop: string[];
  partyName: string | null;
  lines: ReceiptLine[];
  total: Kurus;
  totalWords: string;
  payment: string;
  /** Part of a credit sale paid on the spot (saved as its own collection). */
  paidNow: Kurus;
  note: string;
  /** Account balance before and after this record; null when no person is attached. */
  balanceBefore: Kurus | null;
  balanceAfter: Kurus | null;
  issuedAt: Date;
}

/** Records a receipt can be made for. */
export const canReceipt = (e: Entry) => isActive(e) && (e.type === 'gelir' || e.type === 'veresiye' || e.type === 'tahsilat' || e.type === 'odeme');

export function buildReceipt(opts: {
  entry: Entry;
  entries: Entry[];
  party: Party | null;
  shop: ShopInfo;
  ownerName: string;
  unitLabel: (u: NonNullable<Entry['items']>[number]['unit']) => string;
  now?: Date;
}): ReceiptDoc {
  const { entry: e, party } = opts;
  const kind: ReceiptKind = e.type === 'tahsilat' ? 'tahsilat' : e.type === 'odeme' ? 'odeme' : 'satis';
  const lines: ReceiptLine[] = e.items?.length
    ? e.items.map((i) => ({
        name: i.name,
        qty: `${formatQty(i.qty)} ${opts.unitLabel(i.unit)}`,
        unitPrice: i.unitPrice,
        total: Math.round(i.qty * i.unitPrice),
      }))
    : kind === 'satis'
      ? [{ name: e.note.trim() || 'Satış', qty: '', unitPrice: e.amount, total: e.amount }]
      : [];

  let balanceBefore: Kurus | null = null;
  let balanceAfter: Kurus | null = null;
  let paidNow: Kurus = 0;
  if (party && partyEffect(e) !== 0) {
    const rows = statement(opts.entries, party.id);
    const i = rows.findIndex((r) => r.entry.id === e.id);
    if (i >= 0) {
      balanceBefore = rows[i].balance - rows[i].effect;
      balanceAfter = rows[i].balance;
      // The sale screen saves "paid now" as a collection right after the sale.
      const next = rows[i + 1]?.entry;
      if (
        e.type === 'veresiye' &&
        next?.type === 'tahsilat' &&
        next.note === PAID_AT_SALE_NOTE &&
        next.date === e.date &&
        next.createdAt - e.createdAt < 60_000
      ) {
        paidNow = next.amount;
        balanceAfter = rows[i + 1].balance;
      }
    }
  }

  const payment =
    e.type === 'veresiye'
      ? 'Veresiye (açık hesaba yazıldı)'
      : e.method
        ? `${kind === 'satis' ? 'Peşin' : 'Ödeme şekli'}: ${METHOD[e.method]}`
        : kind === 'satis'
          ? 'Peşin'
          : '';

  return {
    kind,
    title: kind === 'satis' ? 'SATIŞ FİŞİ' : kind === 'tahsilat' ? 'TAHSİLAT MAKBUZU' : 'ÖDEME MAKBUZU',
    number: docNumber(e.id),
    date: e.date,
    shop: shopLines(opts.shop, opts.ownerName),
    partyName: party?.name ?? null,
    lines,
    total: e.amount,
    totalWords: `Yalnız ${amountToWordsTR(e.amount)}`,
    payment: paidNow ? `${payment}; ${docTL(paidNow)} peşin ödendi` : payment,
    paidNow,
    note: e.items?.length || kind !== 'satis' ? e.note.trim() : '',
    balanceBefore,
    balanceAfter,
    issuedAt: opts.now ?? new Date(),
  };
}

/** A balance on a receipt, in words addressed to the person reading it. */
export const receiptBalanceText = (b: Kurus) => (b > 0 ? `${docTL(b)} borcunuz var` : b < 0 ? `${docTL(-b)} alacağınız var` : 'Borcunuz yok');

/* ── Catalogue ─────────────────────────────────────────── */

/**
 * One product as a customer sees it. Built field by field on purpose: the cost (geliş fiyatı)
 * must never reach a catalogue, so it is not copied from the product.
 */
export interface CatalogItem {
  name: string;
  unit: string;
  price: Kurus;
}

export interface CatalogDoc {
  shop: string[];
  /** Null when the products have no groups: one plain list. */
  sections: { group: string | null; items: CatalogItem[] }[];
  count: number;
  issuedAt: Date;
}

/** Products not in any group are listed last, under this heading. */
export const CATALOG_OTHER = 'Diğer';

export function buildCatalog(opts: {
  products: Product[];
  shop: ShopInfo;
  ownerName: string;
  /** Only this group, or every product when null. */
  group: string | null;
  unitLabel: (u: string) => string;
  now?: Date;
}): CatalogDoc {
  const list = opts.products.filter((p) => p.deletedAt === null && (opts.group === null || p.group.trim() === opts.group));
  const byGroup = new Map<string, CatalogItem[]>();
  for (const p of list) {
    const g = p.group.trim();
    const items = byGroup.get(g) ?? [];
    items.push({ name: p.name, unit: opts.unitLabel(p.unit), price: p.price });
    byGroup.set(g, items);
  }
  const named = [...byGroup.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'));
  const sorted = (items: CatalogItem[]) => items.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const sections = named.map((g) => ({ group: g as string | null, items: sorted(byGroup.get(g)!) }));
  const loose = byGroup.get('');
  if (loose) sections.push({ group: named.length ? CATALOG_OTHER : null, items: sorted(loose) });
  return { shop: shopLines(opts.shop, opts.ownerName), sections, count: list.length, issuedAt: opts.now ?? new Date() };
}

export const catalogNote = (d: Date) => `Fiyatlar ${formatDateNumeric(toISO(d))} tarihlidir, önceden haber verilmeden değişebilir.`;

/* ── HTML for the PDF ──────────────────────────────────── */

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const issued = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export const issuedText = (d: Date) => `Düzenlenme: ${issued(d)}`;

const BASE_CSS = `
  @page { margin: 28pt; }
  * { box-sizing: border-box; }
  body { font-family: Roboto, 'Noto Sans', Arial, sans-serif; color: #15171c; margin: 0; font-size: 11pt; }
  .shop { border-bottom: 2px solid #1d3c8f; padding-bottom: 8px; margin-bottom: 12px; }
  .shop .name { font-size: 16pt; font-weight: 700; color: #1d3c8f; }
  .shop .line { font-size: 9.5pt; color: #444; }
  h1 { font-size: 14pt; margin: 0 0 6px; letter-spacing: 0.5px; }
  .meta { font-size: 10pt; color: #333; margin-bottom: 10px; }
  .meta b { color: #15171c; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9pt; text-transform: uppercase; color: #555; border-bottom: 1px solid #999; padding: 4px 4px; }
  td { padding: 5px 4px; border-bottom: 1px solid #e2e2e2; vertical-align: top; font-size: 10pt; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .muted { color: #666; }
  .total td { font-weight: 700; border-top: 1.5px solid #15171c; border-bottom: none; }
  .box { margin-top: 14px; padding: 10px 12px; border: 1.5px solid #15171c; border-radius: 6px; font-size: 11pt; }
  .box .big { font-size: 15pt; font-weight: 700; }
  .foot { margin-top: 18px; font-size: 8.5pt; color: #666; border-top: 1px solid #ccc; padding-top: 6px; }
`;

function shopHtml(lines: string[]): string {
  if (!lines.length) return '';
  const [name, ...rest] = lines;
  return `<div class="shop"><div class="name">${escapeHtml(name)}</div>${rest.map((l) => `<div class="line">${escapeHtml(l)}</div>`).join('')}</div>`;
}

const page = (body: string, extraCss = '') =>
  `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><style>${BASE_CSS}${extraCss}</style></head><body>${body}</body></html>`;

export function statementHtml(d: StatementDoc): string {
  const party = [
    `<b>${escapeHtml(d.partyName)}</b>`,
    d.partyAddress && escapeHtml(d.partyAddress),
    d.partyPhone && `Tel ${escapeHtml(d.partyPhone)}`,
  ].filter(Boolean);
  const opening = d.from
    ? `<tr><td>${formatDateNumeric(d.from)}</td><td class="muted">Önceki dönemden devir</td><td class="num"></td><td class="num"></td><td class="num">${balanceCell(d.opening)}</td></tr>`
    : '';
  const rows = d.lines
    .map(
      (l) =>
        `<tr><td>${formatDateNumeric(l.date)}</td><td>${escapeHtml(l.text)}</td><td class="num">${l.debit ? docTL(l.debit) : ''}</td><td class="num">${l.credit ? docTL(l.credit) : ''}</td><td class="num">${balanceCell(l.balance)}</td></tr>`,
    )
    .join('');
  const empty = d.lines.length ? '' : '<tr><td colspan="5" class="muted">Bu dönemde hareket yok.</td></tr>';
  return page(`
    ${shopHtml(d.shop)}
    <h1>HESAP EKSTRESİ</h1>
    <div class="meta">${party.join('<br>')}<br><span class="muted">Dönem: ${escapeHtml(periodText(d))}</span></div>
    <table>
      <thead><tr><th style="width:70px">Tarih</th><th>Açıklama</th><th class="num">Borç</th><th class="num">Alacak</th><th class="num">Bakiye</th></tr></thead>
      <tbody>${opening}${rows}${empty}
        <tr class="total"><td></td><td>Toplam</td><td class="num">${docTL(d.totalDebit)}</td><td class="num">${docTL(d.totalCredit)}</td><td class="num">${balanceCell(d.closing)}</td></tr>
      </tbody>
    </table>
    <div class="box"><div class="big">Bakiye: ${balanceCell(d.closing)}</div>${escapeHtml(closingSentence(d.closing))}</div>
    <div class="foot">${escapeHtml(issuedText(d.issuedAt))} · (B) borçlu, (A) alacaklı · ${escapeHtml(NOT_A_TAX_DOCUMENT)}</div>
  `);
}

export function receiptHtml(d: ReceiptDoc): string {
  const items = d.lines.length
    ? `<table>
        <thead><tr><th>Ürün</th><th class="num">Miktar</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead>
        <tbody>${d.lines
          .map((l) => `<tr><td>${escapeHtml(l.name)}</td><td class="num">${escapeHtml(l.qty)}</td><td class="num">${l.qty ? docTL(l.unitPrice) : ''}</td><td class="num">${docTL(l.total)}</td></tr>`)
          .join('')}
          <tr class="total"><td colspan="3">Toplam</td><td class="num">${docTL(d.total)}</td></tr>
        </tbody>
      </table>`
    : '';
  const balance =
    d.balanceAfter !== null && d.balanceBefore !== null
      ? `<table style="margin-top:12px">
          <tr><td>Önceki bakiye</td><td class="num">${escapeHtml(receiptBalanceText(d.balanceBefore))}</td></tr>
          <tr><td>Bu işlemden sonra</td><td class="num"><b>${escapeHtml(receiptBalanceText(d.balanceAfter))}</b></td></tr>
        </table>`
      : '';
  return page(
    `
    ${shopHtml(d.shop)}
    <h1>${escapeHtml(d.title)}</h1>
    <div class="meta">No: <b>${escapeHtml(d.number)}</b> · Tarih: <b>${formatDateNumeric(d.date)}</b>${d.partyName ? `<br>Sayın <b>${escapeHtml(d.partyName)}</b>` : ''}</div>
    ${items}
    <div class="box"><div class="big">${docTL(d.total)}</div>${escapeHtml(d.totalWords)}${d.payment ? `<br>${escapeHtml(d.payment)}` : ''}</div>
    ${d.note ? `<div class="meta" style="margin-top:10px">Not: ${escapeHtml(d.note)}</div>` : ''}
    ${balance}
    <div class="foot">${escapeHtml(issuedText(d.issuedAt))} · ${escapeHtml(NOT_A_TAX_DOCUMENT)}</div>
  `,
    'body { font-size: 10.5pt; } .shop .name { font-size: 14pt; }',
  );
}

export function catalogHtml(d: CatalogDoc): string {
  const sections = d.sections
    .map(
      (sec) => `
      ${sec.group ? `<h2>${escapeHtml(sec.group)}</h2>` : ''}
      <table>
        <thead><tr><th>Ürün</th><th class="num" style="width:120px">Fiyat</th><th style="width:70px">Birim</th></tr></thead>
        <tbody>${sec.items
          .map((i) => `<tr><td>${escapeHtml(i.name)}</td><td class="num"><b>${docTL(i.price)}</b></td><td class="muted">/ ${escapeHtml(i.unit)}</td></tr>`)
          .join('')}</tbody>
      </table>`,
    )
    .join('');
  return page(
    `
    ${shopHtml(d.shop)}
    <h1>FİYAT LİSTESİ</h1>
    <div class="meta">${d.count} ürün · ${escapeHtml(catalogNote(d.issuedAt))}</div>
    ${sections || '<div class="meta">Listede ürün yok.</div>'}
    <div class="foot">${escapeHtml(issuedText(d.issuedAt))}</div>
  `,
    'h2 { font-size: 12pt; color: #1d3c8f; margin: 16px 0 4px; break-after: avoid; } tr { break-inside: avoid; }',
  );
}

/** A file name that survives WhatsApp and Android: no slashes or odd characters. */
export function safeFileName(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'I')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'belge'
  );
}
