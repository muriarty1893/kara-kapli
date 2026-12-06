/**
 * Tutar and TOPLAM worked out while he writes (his rule 4): once a row has Miktar and Birim fiyatı
 * written and its Tutarı is left blank, the line total is printed in it; once every written row has
 * an amount, the sum is printed in TOPLAM. What he writes himself always wins: ink in a Tutarı cell
 * or in TOPLAM takes the printed number away.
 *
 * Reading goes through the same field reader as the ledger (inkRead.ts), so the receipt he sends
 * and the ledger record agree.
 */
import { type Stroke } from './handwritten';
import { assemble, fieldsOf, pieceOf, type Field, type FieldPiece } from './inkRead';
import type { Kurus } from './types';

/** What is printed on the form: the line total by row number, and the sum. */
export interface Printed {
  amounts: Record<string, Kurus>;
  total: Kurus | null;
}

/** A printed result and the writing it was worked out from, so it can be shown only while that writing is unchanged. */
export interface LivePrinted extends Printed {
  /** Each printed row's numeric cells, as they were. */
  rowSigs: Record<string, string>;
  /** Every numeric cell and the TOPLAM box, as they were. */
  allSig: string;
}

export const NOTHING_PRINTED: LivePrinted = { amounts: {}, total: null, rowSigs: {}, allSig: '' };

export const isEmptyPrinted = (p: Printed | undefined) => !p || (p.total === null && Object.keys(p.amounts).length === 0);

/** Enough of the strokes to tell when they change: count, length and where each starts. */
function strokesSig(strokes: Stroke[]): string {
  return strokes.map((s) => `${s.points.length}@${Math.round(s.points[0] ?? 0)},${Math.round(s.points[1] ?? 0)}`).join(';');
}

interface Layout {
  /** The numeric cells and TOPLAM: what has to be read. */
  fields: Field[];
  /** Rows with anything written in them, the product name included. */
  inkRows: Set<number>;
  /** Per row: which numeric cells have ink, and their signature. */
  rows: Map<number, { cols: Set<string>; sig: string }>;
  hasTotalInk: boolean;
  allSig: string;
}

function layoutOf(strokes: Stroke[], rows: number): Layout {
  const all = fieldsOf(strokes, rows);
  const fields: Field[] = [];
  const inkRows = new Set<number>();
  const byRow = new Map<number, { cols: Set<string>; sig: string }>();
  let hasTotalInk = false;
  const sigs: string[] = [];
  for (const f of all) {
    if (f.id.kind === 'name') continue;
    if (f.id.kind === 'total') {
      hasTotalInk = true;
      fields.push(f);
      sigs.push(`T:${strokesSig(f.strokes)}`);
      continue;
    }
    inkRows.add(f.id.row);
    if (f.id.col === 'item') continue;
    fields.push(f);
    const r = byRow.get(f.id.row) ?? { cols: new Set<string>(), sig: '' };
    r.cols.add(f.id.col);
    r.sig += `${f.id.col}:${strokesSig(f.strokes)}|`;
    byRow.set(f.id.row, r);
    sigs.push(`${f.id.row}:${f.id.col}:${strokesSig(f.strokes)}`);
  }
  // A row with only a product name counts too: it has no amount, so there is no sum yet.
  return { fields, inkRows, rows: byRow, hasTotalInk, allSig: `${[...inkRows].sort((a, b) => a - b).join(',')}#${sigs.join('/')}` };
}

const wantsAmount = (r: { cols: Set<string> } | undefined) => !!r && r.cols.has('qty') && r.cols.has('price') && !r.cols.has('amount');

/** Works out what to print from the fields and what the reader made of each (same order). */
export function printedFrom(lay: Layout, readings: string[][]): LivePrinted {
  const receipt = assemble(lay.fields, readings, { autoCalc: true });
  const amounts: Record<string, Kurus> = {};
  const rowSigs: Record<string, string> = {};
  for (const line of receipt.lines) {
    const r = lay.rows.get(line.row);
    if (wantsAmount(r) && line.amount !== null && line.amount > 0) {
      amounts[line.row] = line.amount;
      rowSigs[line.row] = r!.sig;
    }
  }
  // The sum only when every written row has an amount that fits; otherwise he adds it up himself.
  const lines = new Map(receipt.lines.map((l) => [l.row, l]));
  const settled = lay.inkRows.size > 0 && [...lay.inkRows].every((row) => {
    const l = lines.get(row);
    return !!l && l.amount !== null && l.state !== 'check';
  });
  const total = !lay.hasTotalInk && settled ? receipt.total : null;
  return { amounts, total, rowSigs, allSig: lay.allSig };
}

export type ReadPieces = (pieces: FieldPiece[]) => Promise<string[][]>;

/**
 * Reads what is needed and works out what to print. `cache` keeps readings by the field's strokes,
 * so writing one more row reads only that row.
 */
export async function computePrinted(strokes: Stroke[], rows: number, read: ReadPieces, cache: Map<string, string[]>): Promise<LivePrinted> {
  const lay = layoutOf(strokes, rows);
  if (lay.fields.length === 0) return { ...NOTHING_PRINTED, allSig: lay.allSig };
  const keys = lay.fields.map((f) => `${f.id.kind === 'cell' ? `${f.id.row}:${f.id.col}` : 'T'}|${strokesSig(f.strokes)}`);
  const missing = lay.fields.map((f, i) => ({ f, i })).filter(({ i }) => !cache.has(keys[i]));
  if (missing.length > 0) {
    const got = await read(missing.map(({ f }) => pieceOf(f)));
    missing.forEach(({ i }, k) => cache.set(keys[i], got[k] ?? []));
    // Old readings of cells since rewritten are no use; keep the cache from growing for ever.
    if (cache.size > 400) for (const k of [...cache.keys()].slice(0, cache.size - 400)) cache.delete(k);
  }
  return printedFrom(lay, keys.map((k) => cache.get(k) ?? []));
}

/**
 * What of a result still holds for the page as it is now, without reading anything: a row's
 * amount while that row is unchanged and still wants one, the sum while nothing numeric changed.
 */
export function stillPrinted(p: LivePrinted, strokes: Stroke[], rows: number): Printed {
  const lay = layoutOf(strokes, rows);
  const amounts: Record<string, Kurus> = {};
  for (const [row, v] of Object.entries(p.amounts)) {
    const r = lay.rows.get(Number(row));
    if (wantsAmount(r) && r!.sig === p.rowSigs[row]) amounts[row] = v;
  }
  return { amounts, total: p.total !== null && lay.allSig === p.allSig ? p.total : null };
}

/** The part worth keeping with the archived receipt; undefined when nothing was printed. */
export function toStored(p: Printed): Printed | undefined {
  return isEmptyPrinted(p) ? undefined : { amounts: { ...p.amounts }, total: p.total };
}
