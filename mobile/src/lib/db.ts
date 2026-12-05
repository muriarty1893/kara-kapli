import * as SQLite from 'expo-sqlite';
import type { Account, Category, Cheque, Entry, HandwrittenReceipt, LedgerData, Party, Product, Settings, StockCount } from './types';

export type RecordStore = 'entries' | 'parties' | 'cheques' | 'categories' | 'products' | 'accounts' | 'stockCounts' | 'handwritten';
export const STORES: RecordStore[] = ['entries', 'parties', 'cheques', 'categories', 'products', 'accounts', 'stockCounts', 'handwritten'];
type RecordOf<S extends RecordStore> = S extends 'entries'
  ? Entry
  : S extends 'parties'
    ? Party
    : S extends 'cheques'
      ? Cheque
      : S extends 'products'
        ? Product
        : S extends 'accounts'
          ? Account
          : S extends 'stockCounts'
            ? StockCount
            : S extends 'handwritten'
              ? HandwrittenReceipt
              : Category;

let dbp: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * One table of JSON records keyed by (store, id), plus a key-value meta table.
 * updated_at is kept as a column so a future sync can query changes since a time.
 */
function db() {
  dbp ??= (async () => {
    const d = await SQLite.openDatabaseAsync('kara-kapli.db');
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS records (
        store TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (store, id)
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    `);
    return d;
  })();
  return dbp;
}

export async function loadAll(): Promise<LedgerData & { settings: Settings | null }> {
  const d = await db();
  const rows = await d.getAllAsync<{ store: RecordStore; data: string }>('SELECT store, data FROM records');
  const out: LedgerData = { entries: [], parties: [], cheques: [], categories: [], products: [], accounts: [], stockCounts: [], handwritten: [] };
  for (const r of rows) (out[r.store] as unknown[] | undefined)?.push(JSON.parse(r.data));
  const meta = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'settings');
  return { ...out, settings: meta ? (JSON.parse(meta.value) as Settings) : null };
}

async function put(d: SQLite.SQLiteDatabase, store: RecordStore, r: { id: string; updatedAt: number }) {
  await d.runAsync(
    'INSERT OR REPLACE INTO records (store, id, data, updated_at) VALUES (?, ?, ?, ?)',
    store,
    r.id,
    JSON.stringify(r),
    r.updatedAt,
  );
}

export async function putRecord<S extends RecordStore>(store: S, value: RecordOf<S>) {
  await put(await db(), store, value);
}

export async function putMany<S extends RecordStore>(store: S, values: RecordOf<S>[]) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    for (const v of values) await put(d, store, v);
  });
}

export async function deleteMany(store: RecordStore, ids: string[]) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    for (const id of ids) await d.runAsync('DELETE FROM records WHERE store = ? AND id = ?', store, id);
  });
}

export async function saveSettings(s: Settings) {
  const d = await db();
  await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(s));
}

/** Replaces every record in one transaction, so a failed restore leaves the old data intact. */
export async function replaceAll(data: LedgerData, settings: Settings) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    await d.runAsync('DELETE FROM records');
    for (const store of STORES) {
      for (const r of data[store] ?? []) await put(d, store, r);
    }
    await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(settings));
  });
}
