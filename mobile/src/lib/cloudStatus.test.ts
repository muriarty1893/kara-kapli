import { describe, expect, it } from 'vitest';
import type { CloudStatus } from './cloudCore';
import { cloudStatusLines, isCloudStale } from './cloudStatus';

const NOW = 1_000_000_000_000;
const base: CloudStatus = { state: 'idle', lastSyncAt: NOW - 120_000, pending: 0, oversize: 0, message: null, enrolledAt: NOW - 10 * 86_400_000, shopId: 'shop1' };
const st = (o: Partial<CloudStatus>): CloudStatus => ({ ...base, ...o });

describe('cloudStatusLines', () => {
  it('is empty when off', () => {
    expect(cloudStatusLines(st({ state: 'off', lastSyncAt: null, enrolledAt: null }), NOW)).toEqual([]);
  });
  it('shows last save time', () => {
    expect(cloudStatusLines(st({}), NOW)).toEqual(['Buluta kaydedildi · 2 dk önce']);
  });
  it('removed: exactly one line', () => {
    expect(cloudStatusLines(st({ state: 'removed', message: 'Bu telefon buluttan çıkarıldı' }), NOW)).toEqual(['Bu telefon buluttan çıkarıldı']);
  });
  it('offline: exactly the brief line', () => {
    expect(cloudStatusLines(st({ state: 'offline', pending: 2, message: 'İnternet yok, bağlanınca gönderilecek' }), NOW)).toEqual([
      'İnternet yok, bağlanınca gönderilecek',
    ]);
  });
  it('error shows its message', () => {
    expect(cloudStatusLines(st({ state: 'error', message: 'Uygulamayı güncelleyin' }), NOW)).toEqual(['Uygulamayı güncelleyin']);
  });
  it('pending line', () => {
    expect(cloudStatusLines(st({ pending: 3 }), NOW)).toEqual(['Gönderilmeyi bekleyen 3 kayıt']);
  });
  it('oversize line is added', () => {
    expect(cloudStatusLines(st({ oversize: 2 }), NOW)).toEqual(['Buluta kaydedildi · 2 dk önce', '2 elle fiş buluta sığmadı, bu telefonda duruyor']);
  });
  it('never synced', () => {
    expect(cloudStatusLines(st({ lastSyncAt: null }), NOW)).toEqual(['Henüz buluta kaydedilmedi']);
    expect(cloudStatusLines(st({ lastSyncAt: null, pending: 1 }), NOW)).toEqual(['Gönderilmeyi bekleyen 1 kayıt', 'Henüz buluta kaydedilmedi']);
  });
});

describe('isCloudStale', () => {
  it('off is never stale', () => {
    expect(isCloudStale(st({ state: 'off', lastSyncAt: null, enrolledAt: null }), NOW)).toBe(false);
  });
  it('uses lastSyncAt', () => {
    expect(isCloudStale(st({ lastSyncAt: NOW - 25 * 3_600_000 }), NOW)).toBe(true);
    expect(isCloudStale(st({ lastSyncAt: NOW - 23 * 3_600_000 }), NOW)).toBe(false);
  });
  it('falls back to enrolledAt when never synced', () => {
    expect(isCloudStale(st({ lastSyncAt: null, enrolledAt: NOW - 2 * 86_400_000 }), NOW)).toBe(true);
    expect(isCloudStale(st({ lastSyncAt: null, enrolledAt: NOW - 3_600_000 }), NOW)).toBe(false);
  });
  it('nothing to go on is not stale', () => {
    expect(isCloudStale(st({ lastSyncAt: null, enrolledAt: null }), NOW)).toBe(false);
  });
});
