/**
 * What a handwritten receipt means for the ledger, by his rules (2026-12-05):
 *
 * 1. Every line is a veresiye sale to the "Sayın" customer. A line with the payer's name, "nakit"
 *    or "kart" written on it is a payment (tahsilat). A line with "iade" next to the product is a
 *    return. Nothing else.
 * 2. When the sums don't add up, it is still saved, marked "kontrol edilecek".
 * 3. A "Sayın" name that matches no customer is not added as a new one; it is saved and marked.
 *
 * This file only works out the meaning; saving is elsewhere.
 */
import type { ReadLine, ReadReceipt } from './inkRead';
import type { Kurus, Party, PayMethod } from './types';
import { matchParties, spokenItems } from './voice';

export type LineKind = 'satis' | 'tahsilat' | 'iade';

export interface MeantLine {
  row: number;
  kind: LineKind;
  /** For a payment: how it was paid. A payer's name alone counts as cash. */
  method: PayMethod | null;
  /** The product's name as written, without "iade". Empty for payments. */
  item: string;
  /** The catalogue product it matched, if one did. */
  productId: string | null;
  qty: number | null;
  price: Kurus | null;
  amount: Kurus | null;
  /** The row's numbers did not add up or could not be read. */
  check: boolean;
}

export interface Meaning {
  /** The "Sayın" line as read. */
  name: string;
  /** The customer it matched; null when none did (then it is marked, rule 3). */
  partyId: string | null;
  lines: MeantLine[];
  /** Sold minus returned. */
  sold: Kurus;
  paid: Kurus;
  /** Why the receipt needs a look, in Turkish. Empty when everything fits. */
  marks: string[];
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const words = (s: string) => norm(s).split(' ').filter(Boolean);

/** Handwriting models often drop Turkish marks ("Yilmaz" for Yılmaz): names are compared without them. */
const FOLD: Record<string, string> = { ı: 'i', i̇: 'i', ş: 's', ğ: 'g', ç: 'c', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u' };
const fold = (s: string) => norm(s).replace(/i̇|[ışğçöüâîû]/g, (ch) => FOLD[ch] ?? ch);

/** "nakit", "kart", "k.kartı", "kredi kartı", "pos": how a payment line says it was paid. */
function paymentWord(ws: string[]): PayMethod | null {
  if (ws.some((w) => w.startsWith('nakit') || w === 'peşin' || w === 'pesin')) return 'nakit';
  if (ws.some((w) => w.startsWith('kart') || w === 'kredi' || w === 'pos' || w === 'kk')) return 'kart';
  if (ws.some((w) => w.startsWith('havale') || w === 'eft')) return 'havale';
  if (ws.some((w) => w.startsWith('ödedi') || w.startsWith('ödeme') || w.startsWith('odedi') || w.startsWith('odeme'))) return 'nakit';
  return null;
}

const isReturnWord = (w: string) => w.startsWith('iade');

/** Reads one table row: a sale, a payment or a return. */
function lineMeaning(l: ReadLine, parties: Party[], products: { id: string; name: string }[]): MeantLine {
  // The rule's word may be written in the Miktar or the Malın cinsi column.
  const ws = words(`${l.raw.qty} ${l.raw.item}`);
  const base = { row: l.row, qty: l.qty, price: l.price, amount: l.amount, check: l.state === 'check' };
  const method = paymentWord(ws);
  if (method) return { ...base, kind: 'tahsilat', method, item: '', productId: null };

  if (ws.some(isReturnWord)) {
    const item = words(l.raw.item).filter((w) => !isReturnWord(w)).join(' ');
    return { ...base, kind: 'iade', method: null, item, productId: spokenItems(item, products)[0]?.productId ?? null };
  }

  const item = l.raw.item.trim();
  const productId = spokenItems(item, products)[0]?.productId ?? null;
  // A person's name instead of a product, with a sum next to it: that person paid.
  if (!productId && item && matchParties(item, parties).best && l.qty === null) {
    return { ...base, kind: 'tahsilat', method: 'nakit', item: '', productId: null };
  }
  return { ...base, kind: 'satis', method: null, item, productId };
}

const near = (a: Kurus, b: Kurus) => Math.abs(a - b) <= 1;

export function interpret(read: ReadReceipt, parties: Party[], products: { id: string; name: string }[]): Meaning {
  const active = parties.filter((p) => p.deletedAt === null);
  const customers = active.filter((p) => p.kind === 'musteri');
  const lines = read.lines.map((l) => lineMeaning(l, active, products));

  const sum = (k: LineKind) => lines.filter((l) => l.kind === k).reduce((s, l) => s + (l.amount ?? 0), 0);
  const sold = sum('satis') - sum('iade');
  const paid = sum('tahsilat');

  const marks: string[] = [];
  const name = read.name.trim();
  const folded = customers.map((p) => ({ ...p, name: fold(p.name) }));
  const match = name ? matchParties(fold(name), folded) : { best: null, candidates: [] };
  const partyId = match.best;
  if (!name) marks.push('Müşteri adı yazılmamış ya da okunamadı');
  else if (!partyId) marks.push(match.candidates.length > 1 ? `"${name}" birden çok müşteriye benziyor` : `"${name}" kayıtlı müşterilerde yok`);
  else {
    // Only part of the customer's name was written ("Ahmet" for Ahmet Yılmaz): taken, but marked.
    const p = customers.find((x) => x.id === partyId)!;
    const written = fold(name).split(' ');
    const whole = fold(p.name)
      .split(' ')
      .filter((w) => w.length >= 2)
      .every((w) => written.some((t) => t === w || (t.startsWith(w) && t.length - w.length <= 5)));
    if (!whole) marks.push(`"${name}", ${p.name} olarak alındı`);
  }

  for (const l of lines) {
    if (l.check) marks.push(`${l.row + 1}. satır tutmuyor ya da okunamadı`);
    else if (l.amount === null) marks.push(`${l.row + 1}. satırın tutarı yok`);
  }
  if (lines.length === 0) marks.push('Tabloda okunacak satır yok');
  if (read.problems.includes('TOPLAM okunamadı')) marks.push('TOPLAM okunamadı');

  // TOPLAM may be written as the goods (sold), or as what is left after a payment on the same
  // receipt (sold − paid). Either is fine; anything else is marked.
  if (read.writtenTotal !== null && lines.length > 0 && !near(read.writtenTotal, sold) && !near(read.writtenTotal, sold - paid)) {
    marks.push('TOPLAM satırların toplamını tutmuyor');
  }
  return { name, partyId, lines, sold, paid, marks };
}
