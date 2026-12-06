import { describe, expect, it, vi } from 'vitest';
import { computePrinted, stillPrinted, toStored, type ReadPieces } from './autoTotals';
import { formLayout, formSvg, PDF_FONTS, printedSvg, type Stroke } from './handwritten';

const F = formLayout();
const rowY = (r: number) => F.bodyTop + r * F.rowH + F.rowH / 2;
const colX = (c: number) => (F.cols[c] + F.cols[c + 1]) / 2;
const COL = { qty: 0, item: 1, price: 2, amount: 3 } as const;

/**
 * Fake handwriting: each stroke's point count is its id, and the fake reader answers with what was
 * "written" under that id. Strokes get distinct ids so the cache can tell them apart.
 */
let nextId = 3;
const said = new Map<number, string>();
function write(row: number, col: keyof typeof COL | 'total', text: string): Stroke {
  const id = nextId++;
  said.set(id, text);
  const x = col === 'total' ? colX(3) : colX(COL[col]);
  const y = col === 'total' ? F.totalTop + 20 : rowY(row);
  const points: number[] = [];
  for (let i = 0; i < id; i++) points.push(x - 4 + (i % 8), y - 4 + (i % 8));
  return { color: '#000', width: 2, points };
}
const reader = () => vi.fn<ReadPieces>(async (pieces) => pieces.map((p) => [said.get(p.strokes[0].length / 2) ?? '']));

describe('computePrinted', () => {
  it('prints Tutarı where Miktar and Birim fiyatı are written, and the sum', async () => {
    const page = [write(0, 'qty', '2'), write(0, 'item', 'Musluk'), write(0, 'price', '150'), write(1, 'qty', '3'), write(1, 'item', 'Dirsek'), write(1, 'price', '12,50')];
    const p = await computePrinted(page, 8, reader(), new Map());
    expect(p.amounts).toEqual({ 0: 30000, 1: 3750 });
    expect(p.total).toBe(33750);
  });

  it('leaves a row he priced himself alone, but counts it in the sum', async () => {
    const page = [write(0, 'qty', '2'), write(0, 'price', '150'), write(0, 'amount', '300'), write(1, 'qty', '1'), write(1, 'price', '40')];
    const p = await computePrinted(page, 8, reader(), new Map());
    expect(p.amounts).toEqual({ 1: 4000 });
    expect(p.total).toBe(34000);
  });

  it('prints no sum while a row has no amount, or when he wrote TOPLAM himself', async () => {
    const noPrice = await computePrinted([write(0, 'qty', '2'), write(0, 'price', '150'), write(1, 'item', 'Vana')], 8, reader(), new Map());
    expect(noPrice.amounts).toEqual({ 0: 30000 });
    expect(noPrice.total).toBeNull();
    const ownTotal = await computePrinted([write(0, 'qty', '2'), write(0, 'price', '150'), write(0, 'total', '300')], 8, reader(), new Map());
    expect(ownTotal.amounts).toEqual({ 0: 30000 });
    expect(ownTotal.total).toBeNull();
  });

  it('prints nothing for a row it cannot read, and no sum then', async () => {
    const p = await computePrinted([write(0, 'qty', 'iki'), write(0, 'price', '150'), write(1, 'amount', '80')], 8, reader(), new Map());
    expect(p.amounts).toEqual({});
    expect(p.total).toBeNull();
  });

  it('prints no sum when a row he wrote in full does not add up', async () => {
    const p = await computePrinted([write(0, 'qty', '2'), write(0, 'price', '150'), write(0, 'amount', '250'), write(1, 'qty', '1'), write(1, 'price', '40')], 8, reader(), new Map());
    expect(p.amounts).toEqual({ 1: 4000 });
    expect(p.total).toBeNull();
  });

  it('reads only the cells written since the last time', async () => {
    const cache = new Map<string, string[]>();
    const read = reader();
    const first = [write(0, 'qty', '2'), write(0, 'price', '150')];
    await computePrinted(first, 8, read, cache);
    expect(read.mock.calls[0][0]).toHaveLength(2);
    const p = await computePrinted([...first, write(1, 'qty', '1'), write(1, 'price', '40')], 8, read, cache);
    expect(read.mock.calls[1][0]).toHaveLength(2);
    expect(p.total).toBe(34000);
  });
});

describe('stillPrinted', () => {
  it('keeps a row while it is unchanged, drops it once he writes the amount, and hides a stale sum', async () => {
    const page = [write(0, 'qty', '2'), write(0, 'price', '150'), write(1, 'qty', '1'), write(1, 'price', '40')];
    const p = await computePrinted(page, 8, reader(), new Map());
    expect(stillPrinted(p, page, 8)).toEqual({ amounts: { 0: 30000, 1: 4000 }, total: 34000 });
    const more = [...page, write(2, 'qty', '5')];
    expect(stillPrinted(p, more, 8)).toEqual({ amounts: { 0: 30000, 1: 4000 }, total: null });
    const own = [...page, write(1, 'amount', '40')];
    expect(stillPrinted(p, own, 8)).toEqual({ amounts: { 0: 30000 }, total: null });
    const totalByHand = [...page, write(0, 'total', '340')];
    expect(stillPrinted(p, totalByHand, 8).total).toBeNull();
  });

  it('drops a row whose numbers were erased', async () => {
    const qty = write(0, 'qty', '2');
    const page = [qty, write(0, 'price', '150')];
    const p = await computePrinted(page, 8, reader(), new Map());
    expect(stillPrinted(p, page.slice(1), 8).amounts).toEqual({});
  });
});

describe('printed on the form', () => {
  it('writes the amounts right-aligned in Tutarı and the sum in TOPLAM', () => {
    const svg = printedSvg({ amounts: { 0: 30000, 2: 1250 }, total: 31250 }, { fonts: PDF_FONTS, format: (k) => String(k / 100) });
    expect(svg.match(/<text /g)).toHaveLength(3);
    expect(svg).toContain('>300</text>');
    expect(svg).toContain('>12.5</text>');
    expect(svg).toContain('font-weight="bold" font-size="13"');
    expect(svg).toContain('text-anchor="end"');
    // The form itself is unchanged by it.
    expect(formSvg({ shop: ['Dükkan'], date: '05.12.2026', fonts: PDF_FONTS })).not.toContain('31250');
  });

  it('skips rows outside the table', () => {
    expect(printedSvg({ amounts: { 9: 100 }, total: null }, { fonts: PDF_FONTS, rows: 8, format: String })).toBe('');
  });

  it('keeps nothing when nothing was printed', () => {
    expect(toStored({ amounts: {}, total: null })).toBeUndefined();
    expect(toStored({ amounts: { 1: 5 }, total: null })).toEqual({ amounts: { 1: 5 }, total: null });
  });
});
