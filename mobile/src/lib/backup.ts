import { ENTRY_META } from './ledger';
import { formatNumber, kdvOfGross } from './money';
import { formatDate, formatDateNumeric } from './dates';
import type { Account, Category, Cheque, Entry, HandwrittenReceipt, LedgerData, Party, Product, ShopInfo, StockCount } from './types';

export const BACKUP_APP = 'kara-kapli';
/** 2 added products, 3 extra bank accounts, 4 stock counts, 5 handwritten receipts. Older files still restore, with those lists empty. */
export const BACKUP_VERSION = 5;

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  businessName: string;
  /** Shop details for statements and receipts; absent in files made before 1.3. */
  shop?: ShopInfo;
  data: LedgerData;
}

export function makeBackup(data: LedgerData, businessName: string, shop?: ShopInfo, now = new Date()): BackupFile {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), businessName, ...(shop ? { shop } : {}), data };
}

export class BackupError extends Error {}

/** Folder under the app's documents directory where the app keeps its own safety backups. */
export const LOCAL_BACKUP_DIR = 'yedekler/';

/** Why the app wrote a safety backup before replacing the books. */
export type LocalBackupKind = 'katilmadan-once' | 'geri-getirmeden-once';

const KIND_TEXT: Record<LocalBackupKind, string> = {
  'katilmadan-once': 'Dükkâna katılmadan önceki defter',
  'geri-getirmeden-once': 'Defterimi geri getirmeden önceki defter',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** "katilmadan-once-2026-12-09-0705.json": local date and time, so a second backup the same day is a new file. */
export function localBackupName(kind: LocalBackupKind, at: Date): string {
  return `${kind}-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.json`;
}

export interface LocalBackup {
  name: string;
  /** "9 Aralık 2026, 07:05" (date only for files from before the time was in the name). */
  label: string;
  sub: string;
}

/** The app's backups among the file names of yedekler/, newest first. Other files are left out. */
export function listLocalBackups(names: string[]): LocalBackup[] {
  const found: { b: LocalBackup; key: string }[] = [];
  for (const name of names) {
    const m = /^(katilmadan-once|geri-getirmeden-once)-(\d{4}-\d{2}-\d{2})(?:-(\d{2})(\d{2}))?\.json$/.exec(name);
    if (!m) continue;
    const [, kind, date, hh, mm] = m as unknown as [string, LocalBackupKind, string, string | undefined, string | undefined];
    const label = hh && mm ? `${formatDate(date)}, ${hh}:${mm}` : formatDate(date);
    found.push({ b: { name, label, sub: KIND_TEXT[kind] }, key: `${date}-${hh ?? '00'}${mm ?? '00'}-${name}` });
  }
  return found.sort((x, y) => (x.key < y.key ? 1 : x.key > y.key ? -1 : 0)).map((f) => f.b);
}

const SHOP_KEYS = ['name', 'phone', 'address', 'taxOffice', 'taxNumber', 'fax', 'website', 'email'] as const;

/** Keeps only known text fields, so a hand-edited file cannot put odd values into settings. */
function parseShop(x: unknown): ShopInfo | undefined {
  if (!isObj(x)) return undefined;
  const out = {} as ShopInfo;
  for (const k of SHOP_KEYS) out[k] = isStr(x[k]) ? (x[k] as string) : '';
  return out;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown) => typeof x === 'string';
const isKurus = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;
/** Tutar and TOPLAM printed on a handwritten receipt: amounts by row number, and the sum or null. */
const isPrinted = (x: unknown) => {
  const p = x as { amounts?: unknown; total?: unknown } | null;
  if (!p || typeof p !== 'object' || !p.amounts || typeof p.amounts !== 'object') return false;
  return Object.entries(p.amounts).every(([k, v]) => /^\d+$/.test(k) && isKurus(v)) && (p.total === null || isKurus(p.total));
};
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
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError('Bu dosya Hesap Defteri yedeği değil.');
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    throw new BackupError('Bu yedek daha yeni bir sürümle alınmış. Uygulamayı güncelleyip tekrar deneyin.');
  }
  const d = raw.data;
  if (!isObj(d)) throw new BackupError('Yedek dosyası bozuk: veri bölümü yok.');
  const data: LedgerData = {
    entries: check<Entry>(d.entries, 'hareketler', (r) => isStr(r.type) && r.type as string in ENTRY_META && isKurus(r.amount) && isDate(r.date) && (r.handwrittenId == null || isStr(r.handwrittenId))),
    parties: check<Party>(d.parties, 'kişiler', (r) => isStr(r.name) && (r.kind === 'musteri' || r.kind === 'tedarikci')),
    cheques: check<Cheque>(d.cheques, 'çek ve senetler', (r) => isKurus(r.amount) && isDate(r.dueDate)),
    categories: check<Category>(d.categories, 'kategoriler', (r) => isStr(r.name) && (r.kind === 'gelir' || r.kind === 'gider')),
    products: d.products === undefined ? [] : check<Product>(d.products, 'ürünler', (r) => isStr(r.name) && isKurus(r.price)),
    accounts: d.accounts === undefined ? [] : check<Account>(d.accounts, 'banka hesapları', (r) => isStr(r.name)),
    stockCounts:
      d.stockCounts === undefined
        ? []
        : check<StockCount>(d.stockCounts, 'stok sayımları', (r) => isStr(r.productId) && Number.isFinite(r.qty) && (r.qty as number) >= 0 && isDate(r.date)),
    handwritten:
      d.handwritten === undefined
        ? []
        : check<HandwrittenReceipt>(
            d.handwritten,
            'elle yazılan fişler',
            (r) => isStr(r.ink) && isDate(r.date) && Array.isArray(r.shop) && r.shop.every(isStr) && Number.isFinite(r.sentAt) && (r.marks === undefined || (Array.isArray(r.marks) && r.marks.every(isStr))) && (r.rows === undefined || (Number.isInteger(r.rows) && (r.rows as number) >= 1 && (r.rows as number) <= 64)) && (r.printed === undefined || isPrinted(r.printed)),
          ),
  };
  return {
    app: BACKUP_APP,
    version: raw.version,
    exportedAt: isStr(raw.exportedAt) ? (raw.exportedAt as string) : '',
    businessName: isStr(raw.businessName) ? (raw.businessName as string) : '',
    shop: parseShop(raw.shop),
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
