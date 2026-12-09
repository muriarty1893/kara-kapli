import * as SQLite from 'expo-sqlite';
import { mergeShopSettings, SHOP_RECORD_ID, shopSettingsWire, takeRemote, toWire } from './sync';
import type { SyncPort, WireRecord } from './sync';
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

// While on, every record write is marked dirty so the next sync sends it. Task 6 turns this on and off.
let tracking = false;
let onChange: (() => void) | undefined;

export function setTracking(on: boolean, onChangeCb?: () => void) {
  tracking = on;
  onChange = on ? onChangeCb : undefined;
}
export const isTracking = () => tracking;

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
    const cols = await d.getAllAsync<{ name: string }>('PRAGMA table_info(records)');
    if (!cols.some((c) => c.name === 'dirty')) await d.execAsync('ALTER TABLE records ADD COLUMN dirty INTEGER NOT NULL DEFAULT 0');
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

async function put(d: SQLite.SQLiteDatabase, store: RecordStore, r: { id: string; updatedAt: number }, dirty = tracking) {
  await d.runAsync(
    'INSERT OR REPLACE INTO records (store, id, data, updated_at, dirty) VALUES (?, ?, ?, ?, ?)',
    store,
    r.id,
    JSON.stringify(r),
    r.updatedAt,
    dirty ? 1 : 0,
  );
}

export async function putRecord<S extends RecordStore>(store: S, value: RecordOf<S>) {
  await put(await db(), store, value);
  if (tracking) onChange?.();
}

export async function putMany<S extends RecordStore>(store: S, values: RecordOf<S>[]) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    for (const v of values) await put(d, store, v);
  });
  if (tracking) onChange?.();
}

export async function deleteMany(store: RecordStore, ids: string[]) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    for (const id of ids) await d.runAsync('DELETE FROM records WHERE store = ? AND id = ?', store, id);
  });
}

/** `shared` says a shop-wide key changed: the shop record is then marked for the next sync. */
export async function saveSettings(s: Settings, shared = false) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(s));
    if (shared) await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'shopDirty', '1');
  });
  if (shared && tracking) onChange?.();
}

export async function getMeta(key: string): Promise<string | null> {
  const d = await db();
  const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
  return row ? row.value : null;
}

export async function setMeta(key: string, value: string | null) {
  const d = await db();
  if (value === null) await d.runAsync('DELETE FROM meta WHERE key = ?', key);
  else await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
}

/** Marks every record, and the shop settings, for sending (first sync after turning cloud on). */
export async function markAllDirty() {
  const d = await db();
  await d.withTransactionAsync(async () => {
    await d.runAsync('UPDATE records SET dirty = 1');
    const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'settings');
    if (row) {
      const s = { ...(JSON.parse(row.value) as Settings), sharedUpdatedAt: Date.now() };
      await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(s));
      await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'shopDirty', '1');
    }
  });
}

/** Replaces every record in one transaction, so a failed restore leaves the old data intact. Rows are written clean. */
export async function replaceAll(data: LedgerData, settings: Settings) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    await d.runAsync('DELETE FROM records');
    for (const store of STORES) {
      for (const r of data[store] ?? []) await put(d, store, r, false);
    }
    await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(settings));
  });
}

async function readSettings(d: SQLite.SQLiteDatabase): Promise<Settings | null> {
  const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'settings');
  return row ? (JSON.parse(row.value) as Settings) : null;
}

/** The SQLite side of SyncPort. Follows the same rules as memoryPort in sync.ts, which is what the tests cover. */
export function syncPort(): SyncPort {
  return {
    async getDirty() {
      const d = await db();
      const rows = await d.getAllAsync<{ store: RecordStore; data: string }>('SELECT store, data FROM records WHERE dirty = 1');
      const out: WireRecord[] = [];
      for (const r of rows) {
        const w = toWire(r.store, JSON.parse(r.data));
        if (w) out.push(w);
      }
      if ((await getMeta('shopDirty')) === '1') {
        const s = await readSettings(d);
        const w = s && shopSettingsWire(s);
        if (w) out.push(w);
      }
      return out;
    },
    async markClean(sent) {
      const d = await db();
      await d.withTransactionAsync(async () => {
        for (const w of sent) {
          if (w.store === 'shop') {
            if (w.id !== SHOP_RECORD_ID) continue;
            const s = await readSettings(d);
            if (s?.sharedUpdatedAt === w.updatedAt) await d.runAsync('DELETE FROM meta WHERE key = ?', 'shopDirty');
            continue;
          }
          await d.runAsync('UPDATE records SET dirty = 0 WHERE store = ? AND id = ? AND updated_at = ?', w.store, w.id, w.updatedAt);
        }
      });
    },
    async applyRemote(recs) {
      const d = await db();
      let n = 0;
      await d.withTransactionAsync(async () => {
        for (const w of recs) {
          if (w.store === 'shop') {
            if (w.id !== SHOP_RECORD_ID) continue;
            const local = (await readSettings(d)) ?? ({} as Settings);
            const known = local.sharedUpdatedAt;
            const dirty = ((await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'shopDirty'))?.value ?? '') === '1';
            if (!takeRemote(known == null ? undefined : { updatedAt: known, dirty }, w)) continue;
            const merged = mergeShopSettings({ ...local, sharedUpdatedAt: undefined }, w);
            if (!merged) continue;
            await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(merged));
            await d.runAsync('DELETE FROM meta WHERE key = ?', 'shopDirty');
            n++;
            continue;
          }
          const cur = await d.getFirstAsync<{ updated_at: number; dirty: number }>(
            'SELECT updated_at, dirty FROM records WHERE store = ? AND id = ?',
            w.store,
            w.id,
          );
          if (!takeRemote(cur ? { updatedAt: cur.updated_at, dirty: cur.dirty === 1 } : undefined, w)) continue;
          await d.runAsync('INSERT OR REPLACE INTO records (store, id, data, updated_at, dirty) VALUES (?, ?, ?, ?, 0)', w.store, w.id, w.data, w.updatedAt);
          n++;
        }
      });
      return n;
    },
    async getCursor() {
      return Number((await getMeta('cursor')) ?? 0);
    },
    async setCursor(n) {
      await setMeta('cursor', String(n));
    },
  };
}
