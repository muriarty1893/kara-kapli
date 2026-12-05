/**
 * Reading a handwritten receipt back: the ink is split into the form's fields (Sayın, each cell of
 * the table, TOPLAM), each field is read on the phone (modules/ink-reader), and the readings are
 * turned into numbers and checked against each other.
 *
 * The recogniser gives several candidates per field, best first. Where the arithmetic decides
 * between them (Miktar × Birim fiyatı = Tutarı, the rows add up to TOPLAM), the consistent
 * combination wins over the single best guess, which is how a 7 read as a 1 gets corrected.
 */
import { formLayout, ROWS, type FormLayout, type Stroke } from './handwritten';
import { parseAmount } from './money';
import type { Kurus } from './types';

/** Columns of the table, left to right. */
export const COLUMNS = ['qty', 'item', 'price', 'amount'] as const;
export type Column = (typeof COLUMNS)[number];

export type FieldId = { kind: 'name' } | { kind: 'cell'; row: number; col: Column } | { kind: 'total' };

export interface Field {
  id: FieldId;
  left: number;
  top: number;
  width: number;
  height: number;
  strokes: Stroke[];
}

/** What the native reader takes: strokes moved to the field's own corner, and the field's size. */
export interface FieldPiece {
  strokes: number[][];
  width: number;
  height: number;
  preContext: string;
}

function boxOf(points: number[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < points.length; i += 2) {
    x0 = Math.min(x0, points[i]);
    x1 = Math.max(x1, points[i]);
    y0 = Math.min(y0, points[i + 1]);
    y1 = Math.max(y1, points[i + 1]);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

const fieldKey = (id: FieldId) => (id.kind === 'cell' ? `${id.row}:${id.col}` : id.kind);

/** Which field a stroke belongs to, by the middle of its box; null for the header, signature and margins. */
export function fieldAt(x: number, y: number, F: FormLayout = formLayout()): FieldId | null {
  const { cols } = F;
  if (x < F.margin - 6 || x > F.right + 6) return null;
  if (y >= F.nameTop && y < F.bodyTop - F.rowH * 0.58) return x >= F.nameLeft ? { kind: 'name' } : null;
  if (y >= F.bodyTop && y < F.totalTop) {
    const row = Math.floor((y - F.bodyTop) / F.rowH);
    const c = cols.findIndex((left, i) => i < cols.length - 1 && x < cols[i + 1]);
    return { kind: 'cell', row, col: COLUMNS[c === -1 ? COLUMNS.length - 1 : c] };
  }
  if (y >= F.totalTop && y < F.totalTop + F.totalH + 8 && x >= cols[3] - 4) return { kind: 'total' };
  return null;
}

function frameOf(id: FieldId, F: FormLayout) {
  if (id.kind === 'name') return { left: F.nameLeft, top: F.nameTop, width: F.right - F.nameLeft, height: F.bodyTop - F.rowH * 0.58 - F.nameTop };
  if (id.kind === 'total') return { left: F.cols[3], top: F.totalTop, width: F.right - F.cols[3], height: F.totalH };
  const c = COLUMNS.indexOf(id.col);
  return { left: F.cols[c], top: F.bodyTop + id.row * F.rowH, width: F.cols[c + 1] - F.cols[c], height: F.rowH };
}

/** The written-on fields, in reading order: Sayın, then the table row by row, then TOPLAM. */
export function fieldsOf(strokes: Stroke[], rows = ROWS): Field[] {
  const F = formLayout(rows);
  const byKey = new Map<string, Field>();
  for (const s of strokes) {
    if (s.points.length < 2) continue;
    const { cx, cy } = boxOf(s.points);
    const id = fieldAt(cx, cy, F);
    if (!id) continue;
    const key = fieldKey(id);
    let f = byKey.get(key);
    if (!f) byKey.set(key, (f = { id, ...frameOf(id, F), strokes: [] }));
    f.strokes.push(s);
  }
  const order = (f: Field) =>
    f.id.kind === 'name' ? -1 : f.id.kind === 'total' ? 1e6 : f.id.row * 10 + COLUMNS.indexOf(f.id.col);
  return [...byKey.values()].sort((a, b) => order(a) - order(b));
}

export function pieceOf(f: Field): FieldPiece {
  return {
    strokes: f.strokes.map((s) => s.points.map((v, i) => Math.round((v - (i % 2 === 0 ? f.left : f.top)) * 10) / 10)),
    width: f.width,
    height: f.height,
    preContext: '',
  };
}

/* ── Turning readings into numbers ─────────────────────────────────────────────────────────── */

/** Letters a handwritten digit is often taken for. Used only where a number is expected. */
const LOOKS_LIKE_DIGIT: Record<string, string> = {
  O: '0', o: '0', D: '0', Q: '0', U: '0',
  l: '1', I: '1', i: '1', '|': '1', '!': '1', ı: '1', İ: '1', '/': '1', J: '1',
  Z: '2', z: '2',
  S: '5', s: '5', $: '5', Ş: '5', ş: '5',
  b: '6', G: '6',
  T: '7', '>': '7',
  B: '8',
  g: '9', q: '9',
};

const clean = (t: string) => t.replace(/₺|tl\b|TL\b|Tl\b/g, '').replace(/[\s ]/g, '').replace(/[-–—_]+$/, '');

/** "1.250", "1250", "12,50": kuruş. With `loose`, letters that look like digits count as digits. */
export function amountOf(text: string, loose = false): Kurus | null {
  let t = clean(text);
  if (loose) t = [...t].map((ch) => LOOKS_LIKE_DIGIT[ch] ?? ch).join('');
  return parseAmount(t);
}

/** "2", "2,5", "12 ad", "3m": the number in the Miktar column, with any unit written after it. */
export function qtyOf(text: string, loose = false): number | null {
  const m = /^\s*([^\s]*?\d[^\s]*?)\s*([a-zçğıöşüA-ZÇĞIİÖŞÜ.]*)\s*$/.exec(text) ?? (loose ? /^\s*(\S+)\s*$/.exec(text) : null);
  if (!m) return null;
  let t = m[1].replace(/^x/i, '');
  if (loose) t = [...t].map((ch) => LOOKS_LIKE_DIGIT[ch] ?? ch).join('');
  if (!/^\d+(?:[.,]\d+)?$/.test(t)) return null;
  const v = Number(t.replace(',', '.'));
  return v > 0 ? Math.round(v * 1000) / 1000 : null;
}

/** Every distinct number the candidates can mean, most likely first: exact readings, then loose ones. */
function numbersOf<T>(cands: string[], read: (t: string, loose: boolean) => T | null): T[] {
  const out: T[] = [];
  for (const loose of [false, true]) {
    for (const c of cands.slice(0, 8)) {
      const v = read(c, loose);
      if (v !== null && !out.includes(v)) out.push(v);
    }
  }
  return out.slice(0, 6);
}

/* ── Putting the receipt together ───────────────────────────────────────────────────────────── */

export interface ReadLine {
  row: number;
  qty: number | null;
  item: string;
  price: Kurus | null;
  amount: Kurus | null;
  /** What the recogniser's first choice was in each column, for showing what was read. */
  raw: Record<Column, string>;
  /** ok: the row adds up; filled: a missing price or amount was worked out; check: something does not fit. */
  state: 'ok' | 'filled' | 'check';
}

export interface ReadReceipt {
  name: string;
  lines: ReadLine[];
  /** TOPLAM as written; null when it was left blank or could not be read. */
  writtenTotal: Kurus | null;
  /** The rows added up. */
  total: Kurus;
  /** Why the receipt needs a look, in Turkish, for the "kontrol edilecek" mark. Empty when it all fits. */
  problems: string[];
}

const times = (qty: number, price: Kurus) => Math.round(qty * price);
const close = (a: Kurus, b: Kurus) => Math.abs(a - b) <= 1;

/** Picks the row's numbers: the first combination of candidates that adds up, else the best guesses. */
function settleRow(qtys: number[], prices: Kurus[], amounts: Kurus[], autoCalc: boolean) {
  for (let rank = 0; rank <= 15; rank++) {
    for (let a = 0; a < amounts.length; a++)
      for (let q = 0; q < qtys.length; q++) {
        const p = rank - a - q;
        if (p >= 0 && p < prices.length && close(times(qtys[q], prices[p]), amounts[a])) return { qty: qtys[q], price: prices[p], amount: amounts[a], state: 'ok' as const };
      }
  }
  const qty = qtys[0] ?? null;
  const price = prices[0] ?? null;
  const amount = amounts[0] ?? null;
  if (autoCalc && qty !== null && price !== null && amount === null) return { qty, price, amount: times(qty, price), state: 'filled' as const };
  if (autoCalc && qty !== null && price === null && amount !== null) {
    const p = Math.round(amount / qty);
    return { qty, price: p, amount, state: close(times(qty, p), amount) ? ('filled' as const) : ('check' as const) };
  }
  // A bare amount with nothing to check it against is fine: many receipts are written that way.
  if (qty === null && price === null && amount !== null) return { qty: 1, price: amount, amount, state: 'ok' as const };
  if (qty !== null && price !== null && amount === null && !autoCalc) return { qty, price, amount: null, state: 'check' as const };
  return { qty, price, amount, state: 'check' as const };
}

/** Builds the receipt from the fields and what the reader made of each (same order as `fields`). */
export function assemble(fields: Field[], readings: string[][], opts: { autoCalc: boolean }): ReadReceipt {
  let name = '';
  let totalCands: string[] = [];
  const rows = new Map<number, Partial<Record<Column, string[]>>>();
  fields.forEach((f, i) => {
    const cands = (readings[i] ?? []).map((c) => c.trim()).filter(Boolean);
    if (f.id.kind === 'name') name = cands[0] ?? '';
    else if (f.id.kind === 'total') totalCands = cands;
    else {
      const r = rows.get(f.id.row) ?? {};
      r[f.id.col] = cands;
      rows.set(f.id.row, r);
    }
  });

  const problems: string[] = [];
  const lines: ReadLine[] = [];
  for (const [row, cells] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    const raw = { qty: cells.qty?.[0] ?? '', item: cells.item?.[0] ?? '', price: cells.price?.[0] ?? '', amount: cells.amount?.[0] ?? '' };
    const s = settleRow(numbersOf(cells.qty ?? [], qtyOf), numbersOf(cells.price ?? [], amountOf), numbersOf(cells.amount ?? [], amountOf), opts.autoCalc);
    lines.push({ row, item: raw.item, raw, ...s });
    if (s.state === 'check') problems.push(`${row + 1}. satır tutmuyor ya da okunamadı`);
  }

  const total = lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
  const written = numbersOf(totalCands, amountOf);
  const writtenTotal = written.find((t) => close(t, total)) ?? written[0] ?? null;
  if (totalCands.length > 0 && writtenTotal === null) problems.push('TOPLAM okunamadı');
  else if (writtenTotal !== null && !close(writtenTotal, total)) problems.push('TOPLAM satırların toplamını tutmuyor');
  if (lines.length === 0) problems.push('Tabloda okunacak satır yok');

  return { name, lines, writtenTotal, total, problems };
}
