import type { ISODate } from './types';

export const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];
export const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parses YYYY-MM-DD as a local date at noon (noon keeps DST shifts from moving the day). */
export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function todayISO(now = new Date()): ISODate {
  return toISO(now);
}

export function addDays(s: ISODate, days: number): ISODate {
  const d = fromISO(s);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86_400_000);
}

export function monthKey(s: ISODate): string {
  return s.slice(0, 7);
}

export function monthRange(year: number, month0: number): [ISODate, ISODate] {
  const first = new Date(year, month0, 1, 12);
  const last = new Date(year, month0 + 1, 0, 12);
  return [toISO(first), toISO(last)];
}

/** Monday-based week containing `s`. */
export function weekRange(s: ISODate): [ISODate, ISODate] {
  const d = fromISO(s);
  const dow = (d.getDay() + 6) % 7; // 0 = Pazartesi
  const start = addDays(s, -dow);
  return [start, addDays(start, 6)];
}

/** "1 Aralık 2026" */
export function formatDate(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Time of day of a moment: "14:05". */
export function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "01.12.2026", the form Turkish documents use. */
export function formatDateNumeric(s: ISODate): string {
  const [y, m, d] = s.split('-');
  return `${d}.${m}.${y}`;
}

/** "Bugün", "Dün", "Yarın", "28 Kasım Cumartesi", or with year when not this year. */
export function formatDayHeading(s: ISODate, today = todayISO()): string {
  const diff = daysBetween(today, s);
  if (diff === 0) return 'Bugün';
  if (diff === -1) return 'Dün';
  if (diff === 1) return 'Yarın';
  const d = fromISO(s);
  const sameYear = s.slice(0, 4) === today.slice(0, 4);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()} ${WEEKDAYS[d.getDay()]}`;
}

/** Short form for list rows: "Bugün", "Dün", "28 Kas", "28 Kas 2025". */
export function formatShort(s: ISODate, today = todayISO()): string {
  const diff = daysBetween(today, s);
  if (diff === 0) return 'Bugün';
  if (diff === -1) return 'Dün';
  if (diff === 1) return 'Yarın';
  const d = fromISO(s);
  const sameYear = s.slice(0, 4) === today.slice(0, 4);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()}`;
}

/** "3 gün kaldı", "Bugün", "Yarın", "2 gün geçti". */
export function dueText(due: ISODate, today = todayISO()): string {
  const diff = daysBetween(today, due);
  if (diff === 0) return 'Vadesi bugün';
  if (diff === 1) return 'Vadesi yarın';
  if (diff > 1) return `${diff} gün kaldı`;
  if (diff === -1) return 'Vadesi dün geçti';
  return `${-diff} gün geçti`;
}

/** "az önce", "5 dk önce", "3 sa önce", "2 gün önce" for a past moment in ms. */
export function relativeTime(then: number, now = Date.now()): string {
  const mins = Math.floor(Math.max(0, now - then) / 60_000);
  if (mins < 1) return 'az önce';
  if (mins < 60) return `${mins} dk önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} sa önce`;
  return `${Math.floor(hours / 24)} gün önce`;
}
