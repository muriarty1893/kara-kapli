/**
 * Reads a sent handwritten receipt on the phone and puts it in the ledger, without asking
 * (his rules: inkInterpret.ts). Runs in the background after a receipt is sent, and at start for
 * any receipt whose latest writing has not been read yet (no model or no internet the first time).
 */
import { downloadModel, inkReaderAvailable, isModelReady, recognize } from '../../modules/ink-reader';
import { decodeInk, type Stroke } from './handwritten';
import { bookPlan } from './handwrittenBook';
import { interpret, type Meaning } from './inkInterpret';
import { assemble, fieldsOf, pieceOf } from './inkRead';
import { bookHandwritten, getState } from './store';
import type { Entry, Party, Product } from './types';

/** False where the native reader is missing (Expo Go, iOS, web): receipts are then only archived. */
export const canReadHandwriting = inkReaderAvailable;

/** What the ink says, by his rules. Downloads the Turkish model first if it is not on the phone. */
export async function readMeaning(strokes: Stroke[], rows: number | undefined, parties: Party[], products: Product[], onModel?: () => void): Promise<Meaning> {
  if (!(await isModelReady())) {
    onModel?.();
    await downloadModel();
  }
  const fields = fieldsOf(strokes, rows);
  const readings = await recognize(fields.map(pieceOf));
  return interpret(assemble(fields, readings, { autoCalc: true }), parties, products);
}

export type BookResult =
  | { status: 'booked'; entries: Entry[]; meaning: Meaning }
  | { status: 'skipped' }
  | { status: 'failed' };

const busy = new Set<string>();
const listeners = new Set<() => void>();
/** Receipt ids being read right now, for "Okunuyor…". */
export const readingNow = (id: string) => busy.has(id);
export function onReadingChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

/**
 * Reads one receipt into the ledger. Skips it when its latest writing was already read, unless
 * `force` (he asked to read it again).
 */
export async function readAndBook(id: string, opts: { force?: boolean; onModel?: () => void } = {}): Promise<BookResult> {
  if (!inkReaderAvailable || busy.has(id)) return { status: 'skipped' };
  const s = getState();
  const h = s.handwritten.find((x) => x.id === id);
  if (!h || h.deletedAt !== null || (!opts.force && (!h.autoBook || h.readInk === h.ink))) return { status: 'skipped' };
  busy.add(id);
  changed();
  try {
    const ink = h.ink;
    const meaning = await readMeaning(decodeInk(ink), h.rows, s.parties, s.products, opts.onModel);
    const now = getState();
    const sales = now.categories.find((c) => c.kind === 'gelir' && c.name === 'Satış' && c.deletedAt === null)?.id ?? null;
    const plan = bookPlan(meaning, { date: h.date, receiptId: id, products: now.products, salesCategoryId: sales });
    const entries = await bookHandwritten(id, ink, plan, meaning.marks);
    return { status: 'booked', entries, meaning };
  } catch {
    return { status: 'failed' };
  } finally {
    busy.delete(id);
    changed();
  }
}

/** Reads every sent receipt whose latest writing is not in the ledger yet, one after another. */
export async function bookPending(): Promise<number> {
  if (!inkReaderAvailable) return 0;
  const pending = getState().handwritten.filter((h) => h.deletedAt === null && h.autoBook && h.readInk !== h.ink);
  let done = 0;
  for (const h of pending) {
    const r = await readAndBook(h.id);
    if (r.status === 'booked') done++;
    else if (r.status === 'failed') break; // no model and no internet: try again next time
  }
  return done;
}
