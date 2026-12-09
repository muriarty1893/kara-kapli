import { describe, expect, it } from 'vitest';
import { BackupError, entriesToCsv, listLocalBackups, localBackupName, makeBackup, readBackup } from './backup';
import type { Category, Entry, LedgerData, Party } from './types';

const party: Party = { id: 'p1', name: 'Ahmet; "Usta"', phone: '', kind: 'musteri', note: '', createdAt: 1, updatedAt: 1, deletedAt: null };
const cat: Category = { id: 'c1', name: 'Satış', kind: 'gelir', createdAt: 1, updatedAt: 1, deletedAt: null };
const entry: Entry = {
  id: 'e1', createdAt: 1, updatedAt: 1, deletedAt: null, type: 'veresiye', amount: 123456, date: '2026-12-01',
  categoryId: 'c1', partyId: 'p1', method: null, kdvRate: 20, note: 'çivi, vida', chequeId: null,
};
const data: LedgerData = { entries: [entry], parties: [party], cheques: [], categories: [cat], products: [], accounts: [], stockCounts: [], handwritten: [] };

describe('backup', () => {
  it('round-trips through JSON', () => {
    const file = JSON.parse(JSON.stringify(makeBackup(data, 'Yıldız Hırdavat')));
    const back = readBackup(file);
    expect(back.data).toEqual(data);
    expect(back.businessName).toBe('Yıldız Hırdavat');
  });

  it('refuses files from elsewhere with a readable message', () => {
    expect(() => readBackup({ foo: 1 })).toThrow(BackupError);
    expect(() => readBackup({ foo: 1 })).toThrow('Hesap Defteri yedeği değil');
  });

  it('refuses a corrupt record and names the section', () => {
    const bad = makeBackup({ ...data, entries: [{ ...entry, amount: 12.5 }] }, '');
    expect(() => readBackup(JSON.parse(JSON.stringify(bad)))).toThrow('hareketler');
  });

  it('refuses backups from a newer version', () => {
    const newer = { ...makeBackup(data, ''), version: 99 };
    expect(() => readBackup(newer)).toThrow('daha yeni');
  });
});

describe('backup stock counts', () => {
  const sc = { id: 's1', createdAt: 1, updatedAt: 1, deletedAt: null, productId: 'v1', qty: 12.5, date: '2026-12-01', note: '' };
  const withCounts: LedgerData = { ...data, stockCounts: [sc] };

  it('round-trips stock counts', () => {
    expect(readBackup(JSON.parse(JSON.stringify(makeBackup(withCounts, 'Murat')))).data.stockCounts).toEqual([sc]);
  });

  it('a version 3 file restores with no counts', () => {
    const v3 = JSON.parse(JSON.stringify({ ...makeBackup(withCounts, ''), version: 3 }));
    delete v3.data.stockCounts;
    expect(readBackup(v3).data.stockCounts).toEqual([]);
  });

  it('rejects a count with negative qty', () => {
    const bad = JSON.parse(JSON.stringify(makeBackup({ ...data, stockCounts: [{ ...sc, qty: -1 }] }, '')));
    expect(() => readBackup(bad)).toThrow(BackupError);
  });
});

describe('backup handwritten receipts', () => {
  const h = { id: 'h1', createdAt: 1, updatedAt: 1, deletedAt: null, date: '2026-12-05', shop: ['İnter Musluk Mahmut'], ink: '1:b!a.!b.12', sentAt: 5 };
  const withReceipts: LedgerData = { ...data, handwritten: [h] };

  it('round-trips them', () => {
    expect(readBackup(JSON.parse(JSON.stringify(makeBackup(withReceipts, '')))).data.handwritten).toEqual([h]);
  });

  it('a version 4 file restores with none', () => {
    const v4 = JSON.parse(JSON.stringify({ ...makeBackup(withReceipts, ''), version: 4 }));
    delete v4.data.handwritten;
    expect(readBackup(v4).data.handwritten).toEqual([]);
  });

  it('rejects one without its writing', () => {
    const bad = JSON.parse(JSON.stringify(makeBackup({ ...data, handwritten: [{ ...h, ink: 3 as unknown as string }] }, '')));
    expect(() => readBackup(bad)).toThrow(BackupError);
  });
});

describe('csv', () => {
  it('writes Excel-friendly Turkish CSV', () => {
    const csv = entriesToCsv([entry], new Map([[party.id, party]]), new Map([[cat.id, cat]]));
    expect(csv.startsWith('﻿')).toBe(true);
    const [, row] = csv.slice(1).trim().split('\r\n');
    expect(row).toBe('01.12.2026;Veresiye satış;Satış;"Ahmet; ""Usta""";;1234,56;20;205,76;çivi, vida;');
  });
});

describe('backups kept on the phone (yedekler/)', () => {
  it('names a backup with the date and the time, so a second one the same day is a new file', () => {
    expect(localBackupName('katilmadan-once', new Date(2026, 11, 9, 7, 5))).toBe('katilmadan-once-2026-12-09-0705.json');
    expect(localBackupName('geri-getirmeden-once', new Date(2026, 11, 9, 18, 30))).toBe('geri-getirmeden-once-2026-12-09-1830.json');
  });

  it('lists the app\'s backups newest first with a readable Turkish date', () => {
    const list = listLocalBackups([
      'katilmadan-once-2026-12-09-0705.json',
      'notlar.txt',
      'geri-getirmeden-once-2026-12-10-1830.json',
      'katilmadan-once-2026-12-08.json',
      'katilmadan-once-2026-12-09-1200.json',
    ]);
    expect(list.map((b) => b.name)).toEqual([
      'geri-getirmeden-once-2026-12-10-1830.json',
      'katilmadan-once-2026-12-09-1200.json',
      'katilmadan-once-2026-12-09-0705.json',
      'katilmadan-once-2026-12-08.json',
    ]);
    expect(list[0]).toMatchObject({ label: '10 Aralık 2026, 18:30', sub: 'Defterimi geri getirmeden önceki defter' });
    expect(list[2]).toMatchObject({ label: '9 Aralık 2026, 07:05', sub: 'Dükkâna katılmadan önceki defter' });
    expect(list[3]!.label).toBe('8 Aralık 2026');
  });

  it('an empty folder lists nothing', () => {
    expect(listLocalBackups([])).toEqual([]);
  });
});
