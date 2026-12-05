import { describe, expect, it } from 'vitest';
import type { ReadLine, ReadReceipt } from './inkRead';
import { interpret } from './inkInterpret';
import type { Party } from './types';

const party = (id: string, name: string, kind: Party['kind'] = 'musteri') => ({ id, name, kind, deletedAt: null }) as Party;
const parties = [party('p1', 'Ahmet Yılmaz'), party('p2', 'Hasan Usta'), party('s1', 'Boya Toptan', 'tedarikci')];
const products = [
  { id: 'm', name: 'Musluk' },
  { id: 'd', name: 'Dirsek 1/2' },
];

const line = (row: number, qty: string, item: string, price: string, amount: string, n: Partial<ReadLine> = {}): ReadLine => {
  const num = (t: string) => (t === '' ? null : Number(t));
  const kurus = (t: string) => (t === '' ? null : Number(t) * 100);
  return { row, qty: num(qty), item, price: kurus(price), amount: kurus(amount), raw: { qty, item, price, amount }, state: 'ok', ...n };
};
const receipt = (name: string, lines: ReadLine[], total: number | null, problems: string[] = []): ReadReceipt => ({
  name,
  lines,
  writtenTotal: total === null ? null : total * 100,
  total: lines.reduce((s, l) => s + (l.amount ?? 0), 0),
  problems,
});

describe('interpret', () => {
  it('reads every line as a sale to the matched customer', () => {
    const m = interpret(receipt('Ahmet Yılmaz', [line(0, '2', 'Musluk', '150', '300'), line(1, '4', 'Dirsek', '25', '100')], 400), parties, products);
    expect(m.partyId).toBe('p1');
    expect(m.lines.map((l) => [l.kind, l.productId])).toEqual([['satis', 'm'], ['satis', 'd']]);
    expect(m.sold).toBe(40000);
    expect(m.marks).toEqual([]);
  });

  it('takes "nakit", "kart" or a name on a line as a payment, and "iade" as a return', () => {
    const m = interpret(
      receipt('Hasan Usta', [
        line(0, '2', 'Musluk', '150', '300'),
        line(1, '1', 'Musluk iade', '150', '150'),
        line(2, '', 'nakit', '', '100'),
        line(3, 'kart', '', '', '50'),
        line(4, '', 'Hasan', '', '20'),
      ], 150),
      parties,
      products,
    );
    expect(m.lines.map((l) => [l.kind, l.method, l.item, l.productId])).toEqual([
      ['satis', null, 'Musluk', 'm'],
      ['iade', null, 'musluk', 'm'],
      ['tahsilat', 'nakit', '', null],
      ['tahsilat', 'kart', '', null],
      ['tahsilat', 'nakit', '', null],
    ]);
    expect(m.sold).toBe(15000);
    expect(m.paid).toBe(17000);
    expect(m.marks).toEqual([]); // TOPLAM 150 = sold
  });

  it('accepts TOPLAM written as what is left after a payment', () => {
    const m = interpret(receipt('Ahmet Yılmaz', [line(0, '2', 'Musluk', '150', '300'), line(1, '', 'nakit', '', '100')], 200), parties, products);
    expect(m.marks).toEqual([]);
  });

  it('marks an unknown customer without creating one, and sums that do not fit', () => {
    const m = interpret(receipt('Mehmet Kaya', [line(0, '2', 'Musluk', '150', '250', { state: 'check' })], 999), parties, products);
    expect(m.partyId).toBeNull();
    expect(m.marks).toEqual(['"Mehmet Kaya" kayıtlı müşterilerde yok', '1. satır tutmuyor ya da okunamadı', 'TOPLAM satırların toplamını tutmuyor']);
  });

  it('takes a customer from part of the name, but marks it', () => {
    const m = interpret(receipt('Ahmet Bey', [line(0, '1', 'Musluk', '150', '150')], 150), parties, products);
    expect(m.partyId).toBe('p1');
    expect(m.marks).toEqual(['"Ahmet Bey", Ahmet Yılmaz olarak alındı']);
  });

  it('does not match a supplier as the customer, and marks a missing name', () => {
    expect(interpret(receipt('Boya Toptan', [line(0, '1', 'Musluk', '150', '150')], null), parties, products).partyId).toBeNull();
    expect(interpret(receipt('', [line(0, '1', 'Musluk', '150', '150')], null), parties, products).marks).toEqual(['Müşteri adı yazılmamış ya da okunamadı']);
  });
});

describe('interpret, close names', () => {
  it('marks a name that fits two customers and takes neither', () => {
    const m = interpret(receipt('Ahmet Usta', [line(0, '1', 'Musluk', '150', '150')], 150), parties, products);
    expect(m.partyId).toBeNull();
    expect(m.marks).toEqual(['"Ahmet Usta" birden çok müşteriye benziyor']);
  });
});

describe('interpret, Turkish letters', () => {
  it('matches a name written or read without Turkish marks, fully', () => {
    const m = interpret(receipt('AHMET YILMAZ', [line(0, '1', 'Musluk', '150', '150')], 150), parties, products);
    expect(m.partyId).toBe('p1');
    expect(interpret(receipt('Ahmet Yilmaz', [line(0, '1', 'Musluk', '150', '150')], 150), parties, products).marks).toEqual([]);
  });
});
