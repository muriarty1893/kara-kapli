import type { CloudStatus } from './cloudCore';
import { relativeTime } from './dates';

const DAY = 86_400_000;

/** Plain-Turkish status lines for the Bulut screen and settings row. Empty when cloud is off. */
export function cloudStatusLines(s: CloudStatus, now = Date.now()): string[] {
  if (s.state === 'off') return [];
  const lines: string[] = [];
  if (s.state === 'removed') lines.push('Bu telefon buluttan çıkarıldı');
  else if (s.state === 'offline') lines.push('İnternet yok, bağlanınca gönderilecek');
  else if (s.state === 'error') lines.push(s.message ?? 'Bir sorun oldu, tekrar deneyin');
  else {
    if (s.pending > 0) lines.push(`Gönderilmeyi bekleyen ${s.pending} kayıt`);
    if (s.lastSyncAt !== null) {
      if (s.pending === 0) lines.push(`Buluta kaydedildi · ${relativeTime(s.lastSyncAt, now)}`);
    } else lines.push('Henüz buluta kaydedilmedi');
  }
  if (s.oversize > 0) lines.push(`${s.oversize} elle fiş buluta sığmadı, bu telefonda duruyor`);
  return lines;
}

/** Cloud is on but nothing has reached it for over a day (counted from joining if it never synced). */
export function isCloudStale(s: CloudStatus, now = Date.now()): boolean {
  if (s.state === 'off') return false;
  const last = s.lastSyncAt ?? s.enrolledAt;
  return last !== null && now - last > DAY;
}
