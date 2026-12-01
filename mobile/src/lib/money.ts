import type { Kurus } from './types';

const MAX_KURUS = 99_999_999_999_99; // 99 milyar ₺: far beyond any shop, still a safe integer

/**
 * Reads what a Turkish user types into an amount field and returns kuruş.
 * Accepts "1.234,56", "1234,56", "1234.56", "1.234", "12,5", "₺ 250", "250 TL".
 * Returns null for anything that is not a non-negative amount with at most 2 decimals.
 * Works on the string only: no floating point ever touches the value.
 */
export function parseAmount(input: string): Kurus | null {
  let s = input.trim().replace(/₺|tl|TL|Tl/g, '').replace(/[\s ]/g, '');
  if (s === '') return null;
  if (!/^[0-9.,]+$/.test(s)) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string;
  let fracPart = '';

  if (lastComma >= 0 && lastDot >= 0) {
    // Both present: whichever comes last is the decimal separator.
    const dec = lastComma > lastDot ? ',' : '.';
    const thou = dec === ',' ? '.' : ',';
    const [i, f, ...rest] = s.split(dec);
    if (rest.length > 0) return null;
    if (!validGrouping(i, thou)) return null;
    intPart = i.split(thou).join('');
    fracPart = f;
  } else if (lastComma >= 0) {
    // Only commas: Turkish decimal comma. "1,234,567" style grouping is treated as grouping.
    const parts = s.split(',');
    if (parts.length === 2) {
      [intPart, fracPart] = parts;
    } else if (validGrouping(s, ',')) {
      intPart = parts.join('');
    } else {
      return null;
    }
  } else if (lastDot >= 0) {
    // Only dots: "1.234" and "1.234.567" are thousands; "12.5" and "12.50" are decimals.
    const parts = s.split('.');
    const looksGrouped = parts.length === 2 && parts[1].length === 3 && parts[0].length > 0 && parts[0] !== '0';
    if (parts.length > 2 || looksGrouped) {
      if (!validGrouping(s, '.')) return null;
      intPart = parts.join('');
    } else {
      [intPart, fracPart] = parts;
    }
  } else {
    intPart = s;
  }

  if (intPart === '') intPart = '0';
  if (!/^\d+$/.test(intPart) || (fracPart !== '' && !/^\d{1,2}$/.test(fracPart))) return null;

  const lira = Number(intPart.replace(/^0+(?=\d)/, ''));
  const kurus = Number((fracPart + '00').slice(0, 2));
  const total = lira * 100 + kurus;
  if (!Number.isSafeInteger(total) || total > MAX_KURUS) return null;
  return total;
}

function validGrouping(s: string, sep: string): boolean {
  const groups = s.split(sep);
  if (groups.length === 1) return true;
  if (groups[0].length < 1 || groups[0].length > 3) return false;
  return groups.slice(1).every((g) => g.length === 3);
}

function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "1.234,56" or "1.234" (kuruş hidden when zero unless `cents` is set). No currency sign. */
export function formatNumber(k: Kurus, cents = false): string {
  const abs = Math.abs(k);
  const lira = Math.trunc(abs / 100);
  const kr = abs % 100;
  const sign = k < 0 ? '−' : '';
  const tail = kr !== 0 || cents ? ',' + String(kr).padStart(2, '0') : '';
  return sign + groupThousands(lira) + tail;
}

/** "1.234,56 ₺" */
export function formatTL(k: Kurus, cents = false): string {
  return formatNumber(k, cents) + ' ₺';
}

/** "+1.234 ₺" / "−1.234 ₺" so direction never depends on colour alone. */
export function formatSigned(k: Kurus): string {
  if (k === 0) return formatTL(0);
  return (k > 0 ? '+' : '−') + formatTL(Math.abs(k));
}

/** Value for an editable amount field: "1234,5" style, no grouping, so editing is predictable. */
export function toInputValue(k: Kurus | null): string {
  if (k === null) return '';
  const lira = Math.trunc(k / 100);
  const kr = k % 100;
  if (kr === 0) return String(lira);
  return `${lira},${String(kr).padStart(2, '0')}`;
}

const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
const SCALES = ['', 'bin', 'milyon', 'milyar', 'trilyon'];

function threeDigits(n: number): string[] {
  const words: string[] = [];
  const h = Math.trunc(n / 100);
  const t = Math.trunc((n % 100) / 10);
  const o = n % 10;
  if (h > 0) {
    if (h > 1) words.push(ONES[h]);
    words.push('yüz');
  }
  if (t > 0) words.push(TENS[t]);
  if (o > 0) words.push(ONES[o]);
  return words;
}

/** 1250 → "bin iki yüz elli" (Turkish says "bin", never "bir bin", and "yüz", never "bir yüz"). */
export function numberToWordsTR(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) return '';
  if (n === 0) return 'sıfır';
  const groups: number[] = [];
  let rest = n;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.trunc(rest / 1000);
  }
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    if (i === 1 && g === 1) {
      words.push('bin');
      continue;
    }
    words.push(...threeDigits(g));
    if (SCALES[i]) words.push(SCALES[i]);
  }
  return words.join(' ');
}

/** 125050 → "bin iki yüz elli lira elli kuruş", the way an amount is written out on a cheque. */
export function amountToWordsTR(k: Kurus): string {
  if (!Number.isSafeInteger(k) || k < 0) return '';
  const lira = Math.trunc(k / 100);
  const kr = k % 100;
  if (lira === 0 && kr === 0) return 'sıfır lira';
  const parts: string[] = [];
  if (lira > 0) parts.push(`${numberToWordsTR(lira)} lira`);
  if (kr > 0) parts.push(`${numberToWordsTR(kr)} kuruş`);
  return parts.join(' ');
}

/** Share of a KDV-inclusive amount that is KDV, rounded to the kuruş. */
export function kdvOfGross(gross: Kurus, rate: number): Kurus {
  if (rate <= 0) return 0;
  return Math.round((gross * rate) / (100 + rate));
}

/** KDV to add on top of a net amount, rounded to the kuruş. */
export function kdvOfNet(net: Kurus, rate: number): Kurus {
  if (rate <= 0) return 0;
  return Math.round((net * rate) / 100);
}
