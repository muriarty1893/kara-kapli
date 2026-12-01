import { describe, expect, it } from 'vitest';
import { amountToWordsTR, formatNumber, formatSigned, formatTL, kdvOfGross, kdvOfNet, numberToWordsTR, parseAmount, toInputValue } from './money';

describe('parseAmount', () => {
  it.each([
    ['1250', 125000],
    ['1.250', 125000],
    ['1.250,50', 125050],
    ['1250,5', 125050],
    ['1250.5', 125050],
    ['12.50', 1250],
    ['0,99', 99],
    [',5', 50],
    ['1.234.567', 123456700],
    ['1,234.56', 123456],
    ['₺ 250', 25000],
    ['250 TL', 25000],
    ['  7 500 ', 750000],
    ['0', 0],
  ])('%s → %i kuruş', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it.each(['', 'abc', '-5', '1,2,3', '12,345', '1.23.4', '1,999', '0.500', '1.250,505', '12a'])('rejects %s', (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe('formatting', () => {
  it('groups thousands with dots and hides zero kuruş', () => {
    expect(formatNumber(125000)).toBe('1.250');
    expect(formatNumber(125050)).toBe('1.250,50');
    expect(formatNumber(5)).toBe('0,05');
    expect(formatNumber(100000000)).toBe('1.000.000');
    expect(formatNumber(125000, true)).toBe('1.250,00');
  });

  it('puts ₺ after the number with a no-break space', () => {
    expect(formatTL(125000)).toBe('1.250 ₺');
  });

  it('signs amounts with a real minus', () => {
    expect(formatSigned(500)).toBe('+5 ₺');
    expect(formatSigned(-500)).toBe('−5 ₺');
    expect(formatNumber(-125000)).toBe('−1.250');
  });

  it('round-trips through the editable input form', () => {
    for (const k of [0, 5, 99, 100, 125050, 123456700]) {
      expect(parseAmount(toInputValue(k))).toBe(k);
    }
  });
});

describe('Turkish words', () => {
  it.each([
    [0, 'sıfır'],
    [1, 'bir'],
    [10, 'on'],
    [11, 'on bir'],
    [100, 'yüz'],
    [101, 'yüz bir'],
    [200, 'iki yüz'],
    [1000, 'bin'],
    [1250, 'bin iki yüz elli'],
    [2000, 'iki bin'],
    [11000, 'on bir bin'],
    [100000, 'yüz bin'],
    [101000, 'yüz bir bin'],
    [1000000, 'bir milyon'],
    [1001001, 'bir milyon bin bir'],
    [2500000000, 'iki milyar beş yüz milyon'],
  ])('%i → %s', (n, words) => {
    expect(numberToWordsTR(n)).toBe(words);
  });

  it('writes lira and kuruş like a cheque', () => {
    expect(amountToWordsTR(125050)).toBe('bin iki yüz elli lira elli kuruş');
    expect(amountToWordsTR(75)).toBe('yetmiş beş kuruş');
    expect(amountToWordsTR(0)).toBe('sıfır lira');
  });
});

describe('KDV', () => {
  it('extracts KDV from a gross amount', () => {
    expect(kdvOfGross(12000, 20)).toBe(2000);
    expect(kdvOfGross(11000, 10)).toBe(1000);
    expect(kdvOfGross(10100, 1)).toBe(100);
    expect(kdvOfGross(10000, 0)).toBe(0);
  });
  it('adds KDV to a net amount', () => {
    expect(kdvOfNet(10000, 20)).toBe(2000);
    expect(kdvOfNet(999, 10)).toBe(100);
  });
});
