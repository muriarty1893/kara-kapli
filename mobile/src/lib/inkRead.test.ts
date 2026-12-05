import { describe, expect, it } from 'vitest';
import { formLayout, type Stroke } from './handwritten';
import { amountOf, assemble, fieldAt, fieldsOf, pieceOf, qtyOf } from './inkRead';

const F = formLayout();

const at = (x: number, y: number): Stroke => ({ color: '#000', width: 2, points: [x - 3, y - 5, x + 3, y + 5] });
const rowY = (r: number) => F.bodyTop + r * F.rowH + F.rowH / 2;
const colX = (c: number) => (F.cols[c] + F.cols[c + 1]) / 2;

describe('fieldAt', () => {
  it('finds the name line, the table cells and TOPLAM', () => {
    expect(fieldAt(200, 135)).toEqual({ kind: 'name' });
    expect(fieldAt(colX(0), rowY(0))).toEqual({ kind: 'cell', row: 0, col: 'qty' });
    expect(fieldAt(colX(1), rowY(3))).toEqual({ kind: 'cell', row: 3, col: 'item' });
    expect(fieldAt(colX(3), rowY(7))).toEqual({ kind: 'cell', row: 7, col: 'amount' });
    expect(fieldAt(colX(3), F.totalTop + 20)).toEqual({ kind: 'total' });
  });

  it('ignores the header, the signature and the word "Sayın"', () => {
    expect(fieldAt(200, 40)).toBeNull();
    expect(fieldAt(80, F.totalTop + 30)).toBeNull();
    expect(fieldAt(F.margin + 10, 135)).toBeNull();
  });
});

describe('fieldsOf / pieceOf', () => {
  it('groups strokes by field in reading order and moves them to the field corner', () => {
    const fields = fieldsOf([at(colX(3), F.totalTop + 20), at(colX(2), rowY(1)), at(200, 135), at(colX(0), rowY(1)), at(colX(0), rowY(1) + 2)]);
    expect(fields.map((f) => f.id)).toEqual([
      { kind: 'name' },
      { kind: 'cell', row: 1, col: 'qty' },
      { kind: 'cell', row: 1, col: 'price' },
      { kind: 'total' },
    ]);
    expect(fields[1].strokes).toHaveLength(2);
    const piece = pieceOf(fields[1]);
    expect(piece.width).toBe(F.cols[1] - F.cols[0]);
    expect(piece.height).toBe(F.rowH);
    expect(piece.strokes[0][0]).toBeCloseTo(colX(0) - 3 - F.cols[0], 1);
    expect(piece.strokes[0][1]).toBeCloseTo(F.rowH / 2 - 5, 1);
  });
});

describe('reading numbers', () => {
  it('reads amounts the Turkish way, loosely when asked', () => {
    expect(amountOf('1.250')).toBe(125000);
    expect(amountOf('12,50')).toBe(1250);
    expect(amountOf('250 TL')).toBe(25000);
    expect(amountOf('l5O')).toBeNull();
    expect(amountOf('l5O', true)).toBe(15000);
  });

  it('reads quantities with a unit written after them', () => {
    expect(qtyOf('2')).toBe(2);
    expect(qtyOf('2,5')).toBe(2.5);
    expect(qtyOf('12 ad')).toBe(12);
    expect(qtyOf('3m')).toBe(3);
    expect(qtyOf('x4')).toBe(4);
    expect(qtyOf('boru')).toBeNull();
    expect(qtyOf('Z', true)).toBe(2);
  });
});

describe('assemble', () => {
  const fieldsFor = (cells: [number, number][], extra: Stroke[] = []) => fieldsOf([...cells.map(([r, c]) => at(colX(c), rowY(r))), ...extra]);

  it('takes the candidates that make the row add up', () => {
    const fields = fieldsFor([[0, 0], [0, 1], [0, 2], [0, 3]], [at(colX(3), F.totalTop + 20)]);
    const r = assemble(fields, [['2'], ['Musluk'], ['150', '750'], ['1500', '1.500'], ['1500']], { autoCalc: false });
    expect(r.lines[0]).toMatchObject({ qty: 2, item: 'Musluk', price: 75000, amount: 150000, state: 'ok' });
    expect(r.writtenTotal).toBe(150000);
    expect(r.problems).toEqual([]);
  });

  it('works out a missing amount only when auto-calculation is on', () => {
    const fields = fieldsFor([[0, 0], [0, 1], [0, 2]]);
    const on = assemble(fields, [['3'], ['Dirsek'], ['40']], { autoCalc: true });
    expect(on.lines[0]).toMatchObject({ amount: 12000, state: 'filled' });
    expect(on.total).toBe(12000);
    const off = assemble(fields, [['3'], ['Dirsek'], ['40']], { autoCalc: false });
    expect(off.lines[0].state).toBe('check');
    expect(off.problems).toHaveLength(1);
  });

  it('accepts a row with only an amount', () => {
    const r = assemble(fieldsFor([[2, 1], [2, 3]]), [['Tamir'], ['300']], { autoCalc: true });
    expect(r.lines[0]).toMatchObject({ qty: 1, price: 30000, amount: 30000, state: 'ok' });
  });

  it('flags a total that does not match the rows and a row that does not add up', () => {
    const fields = fieldsFor([[0, 0], [0, 2], [0, 3]], [at(colX(3), F.totalTop + 20), at(200, 135)]);
    const r = assemble(fields, [['Ahmet Usta'], ['2'], ['100'], ['250'], ['900']], { autoCalc: true });
    expect(r.name).toBe('Ahmet Usta');
    expect(r.lines[0].state).toBe('check');
    expect(r.problems).toEqual(['1. satır tutmuyor ya da okunamadı', 'TOPLAM satırların toplamını tutmuyor']);
  });
});
