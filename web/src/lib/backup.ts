import { ENTRY_META } from './ledger';
import { formatNumber, kdvOfGross } from './money';
import { formatDateNumeric } from './dates';
import type { Category, Cheque, Entry, LedgerData, Party } from './types';

export const BACKUP_APP = 'kara-kapli';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  businessName: string;
  data: LedgerData;
}

export function makeBackup(data: LedgerData, businessName: string, now = new Date()): BackupFile {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), businessName, data };
}

export class BackupError extends Error {}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown) => typeof x === 'string';
const isKurus = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;
const isDate = (x: unknown) => isStr(x) && /^\d{4}-\d{2}-\d{2}$/.test(x as string);
const baseOk = (r: Record<string, unknown>) =>
  isStr(r.id) && Number.isFinite(r.createdAt) && Number.isFinite(r.updatedAt) && (r.deletedAt === null || Number.isFinite(r.deletedAt));

function check<T>(list: unknown, name: string, ok: (r: Record<string, unknown>) => boolean): T[] {
  if (!Array.isArray(list)) throw new BackupError(`Yedek dosyasında "${name}" bölümü eksik.`);
  list.forEach((r, i) => {
    if (!isObj(r) || !baseOk(r) || !ok(r)) throw new BackupError(`Yedek dosyası bozuk: ${name} içinde ${i + 1}. kayıt okunamadı.`);
  });
  return list as T[];
}

/** Validates a parsed backup and returns its data. Throws BackupError with a message he can read. */
export function readBackup(raw: unknown): BackupFile {
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError('Bu dosya Kara Kaplı yedeği değil.');
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    throw new BackupError('Bu yedek daha yeni bir sürümle alınmış. Uygulamayı güncelleyip tekrar deneyin.');
  }
  const d = raw.data;
  if (!isObj(d)) throw new BackupError('Yedek dosyası bozuk: veri bölümü yok.');
  const data: LedgerData = {
    entries: check<Entry>(d.entries, 'hareketler', (r) => isStr(r.type) && r.type as string in ENTRY_META && isKurus(r.amount) && isDate(r.date)),
    parties: check<Party>(d.parties, 'kişiler', (r) => isStr(r.name) && (r.kind === 'musteri' || r.kind === 'tedarikci')),
    cheques: check<Cheque>(d.cheques, 'çek ve senetler', (r) => isKurus(r.amount) && isDate(r.dueDate)),
    categories: check<Category>(d.categories, 'kategoriler', (r) => isStr(r.name) && (r.kind === 'gelir' || r.kind === 'gider')),
  };
  return {
    app: BACKUP_APP,
    version: raw.version,
    exportedAt: isStr(raw.exportedAt) ? (raw.exportedAt as string) : '',
    businessName: isStr(raw.businessName) ? (raw.businessName as string) : '',
    data,
  };
}

const METHOD_LABEL = { nakit: 'Nakit', kart: 'Kart', havale: 'Havale/EFT' } as const;

function csvCell(v: string): string {
  return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * CSV for an accountant or Excel: semicolon-separated, decimal comma, UTF-8 BOM so Turkish
 * characters open correctly in Excel. Cancelled records are listed with Durum = İptal.
 */
export function entriesToCsv(entries: Entry[], parties: Map<string, Party>, categories: Map<string, Category>): string {
  const header = ['Tarih', 'Tür', 'Kategori', 'Kişi', 'Ödeme', 'Tutar (₺)', 'KDV %', 'KDV tutarı (₺)', 'Not', 'Durum'];
  const rows = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((e) => [
      formatDateNumeric(e.date),
      ENTRY_META[e.type].verb,
      (e.categoryId && categories.get(e.categoryId)?.name) || '',
      (e.partyId && parties.get(e.partyId)?.name) || '',
      e.method ? METHOD_LABEL[e.method] : '',
      formatNumber(e.amount, true).replace(/\./g, ''),
      e.kdvRate ? String(e.kdvRate) : '',
      e.kdvRate ? formatNumber(kdvOfGross(e.amount, e.kdvRate), true).replace(/\./g, '') : '',
      e.note,
      e.deletedAt ? 'İptal' : '',
    ]);
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

/** Hands a file to the phone's share sheet (WhatsApp, Drive, e-posta) or downloads it. */
export async function shareOrDownload(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return 'shared';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
