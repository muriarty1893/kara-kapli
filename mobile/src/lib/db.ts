import * as SQLite from 'expo-sqlite';
import { createMutex } from './mutex';
import { MAX_RECORD_BYTES, mergeShopSettings, nextStamp, sameShopRecord, SHARED_SETTINGS_KEYS, SHOP_RECORD_ID, shopSettingsWire, takeRemote, toWire } from './sync';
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
// One connection is shared by the app and the background sync, and a transaction is just BEGIN/COMMIT on it,
// so every write goes through this lock (and never calls another locked function from inside).
const lock = createMutex();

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

/** Reads under the write lock, so it never sees half of a transaction or of a sync's apply. */
export async function loadAll(): Promise<LedgerData & { settings: Settings | null }> {
  const d = await db();
  const { rows, meta } = await lock(async () => ({
    rows: await d.getAllAsync<{ store: RecordStore; data: string }>('SELECT store, data FROM records'),
    meta: await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'settings'),
  }));
  const out: LedgerData = { entries: [], parties: [], cheques: [], categories: [], products: [], accounts: [], stockCounts: [], handwritten: [] };
  for (const r of rows) (out[r.store] as unknown[] | undefined)?.push(JSON.parse(r.data));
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
  const d = await db();
  await lock(() => put(d, store, value));
  if (tracking) onChange?.();
}

export async function putMany<S extends RecordStore>(store: S, values: RecordOf<S>[]) {
  const d = await db();
  await lock(() =>
    d.withTransactionAsync(async () => {
      for (const v of values) await put(d, store, v);
    }),
  );
  if (tracking) onChange?.();
}

export async function deleteMany(store: RecordStore, ids: string[]) {
  const d = await db();
  await lock(() =>
    d.withTransactionAsync(async () => {
      for (const id of ids) await d.runAsync('DELETE FROM records WHERE store = ? AND id = ?', store, id);
    }),
  );
}

async function readSettings(d: SQLite.SQLiteDatabase): Promise<Settings | null> {
  const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'settings');
  return row ? (JSON.parse(row.value) as Settings) : null;
}

/**
 * Applies only the patch's keys to the stored settings and returns the merged object. Re-reading inside the
 * lock means a sync that changed other keys (sharedUpdatedAt, a pulled shop name) is never reverted.
 * `shared` marks the shop record for the next sync. `fallback` is used when nothing is stored yet.
 */
export async function patchSettings(patch: Partial<Settings>, shared = false, fallback?: Settings): Promise<Settings> {
  const d = await db();
  const merged = await lock(async () => {
    const cur = (await readSettings(d)) ?? fallback ?? ({} as Settings);
    const next = { ...cur, ...patch };
    if (patch.sharedStamps) {
      const stamps: Record<string, number> = {};
      for (const k of SHARED_SETTINGS_KEYS) {
        if ((cur as unknown as Record<string, unknown>)[k] === undefined) continue;
        const own = cur.sharedStamps?.[k];
        const stamp = typeof own === 'number' && Number.isFinite(own) ? own : cur.sharedUpdatedAt;
        if (typeof stamp === 'number' && Number.isFinite(stamp)) stamps[k] = stamp;
      }
      const touched = Object.keys(patch.sharedStamps);
      let stamp: number;
      if (shared) {
        const wanted =
          typeof patch.sharedUpdatedAt === 'number' && Number.isFinite(patch.sharedUpdatedAt) ? patch.sharedUpdatedAt : Date.now();
        stamp =
          typeof cur.sharedUpdatedAt === 'number' && Number.isFinite(cur.sharedUpdatedAt)
            ? nextStamp(cur.sharedUpdatedAt, wanted)
            : wanted;
        next.sharedUpdatedAt = Math.max(wanted, cur.sharedUpdatedAt ?? stamp, stamp);
      } else {
        stamp = 0;
        for (const k of touched) stamps[k] = patch.sharedStamps[k]!;
      }
      if (shared) for (const k of touched) stamps[k] = stamp;
      next.sharedStamps = stamps;
    } else if (shared && typeof patch.sharedUpdatedAt === 'number' && typeof cur.sharedUpdatedAt === 'number') {
      next.sharedUpdatedAt = Math.max(patch.sharedUpdatedAt, cur.sharedUpdatedAt);
    }
    await d.withTransactionAsync(async () => {
      await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(next));
      if (shared) await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'shopDirty', '1');
    });
    return next;
  });
  if (shared && tracking) onChange?.();
  return merged;
}

export async function getMeta(key: string): Promise<string | null> {
  const d = await db();
  const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
  return row ? row.value : null;
}

export async function setMeta(key: string, value: string | null) {
  const d = await db();
  await lock(async () => {
    if (value === null) await d.runAsync('DELETE FROM meta WHERE key = ?', key);
    else await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
  });
}

/** Marks every record for sending; with `includeShared` also stamps and marks the shop's shared settings. */
export async function markAllDirty(includeShared = true) {
  const d = await db();
  await lock(() =>
    d.withTransactionAsync(async () => {
      await d.runAsync('UPDATE records SET dirty = 1');
      if (!includeShared) return;
      const cur = await readSettings(d);
      if (cur) {
        await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify({ ...cur, sharedUpdatedAt: Date.now(), sharedStamps: undefined }));
        await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'shopDirty', '1');
      }
    }),
  );
}

/** Replaces every record in one transaction, so a failed restore leaves the old data intact. Rows are written clean. */
export async function replaceAll(data: LedgerData, settings: Settings) {
  const d = await db();
  await lock(() =>
    d.withTransactionAsync(async () => {
      await d.runAsync('DELETE FROM records');
      for (const store of STORES) {
        for (const r of data[store] ?? []) await put(d, store, r, false);
      }
      await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(settings));
    }),
  );
}

/** The SQLite side of SyncPort. Follows the same rules as memoryPort in sync.ts, which is what the tests cover. */
export function syncPort(): SyncPort {
  return {
    async getDirty() {
      const d = await db();
      const rows = await d.getAllAsync<{ store: RecordStore; data: string }>(
        'SELECT store, data FROM records WHERE dirty = 1 OR (store = ? AND LENGTH(CAST(data AS BLOB)) > ?)',
        'handwritten',
        MAX_RECORD_BYTES,
      );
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
    // markClean, applyRemote and setCursor check tracking inside the lock: once cloud is left (or the phone
    // is wiped), a sync still in flight writes nothing; a write already holding the lock finishes first.
    async markClean(sent) {
      const d = await db();
      await lock(async () => {
        if (!tracking) return;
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
      });
    },
    async applyRemote(recs) {
      const d = await db();
      let n = 0;
      await lock(async () => {
        if (!tracking) return;
        await d.withTransactionAsync(async () => {
          for (const w of recs) {
            if (w.store === 'shop') {
              if (w.id !== SHOP_RECORD_ID) continue;
              const stored = await readSettings(d);
              // Our own push coming back: not counted, nothing rewritten.
              if (sameShopRecord(stored, w)) {
                await d.runAsync('DELETE FROM meta WHERE key = ?', 'shopDirty');
                continue;
              }
              const local = stored ?? ({} as Settings);
              const known = local.sharedUpdatedAt;
              const dirty = ((await d.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'shopDirty'))?.value ?? '') === '1';
              if (!takeRemote(known == null ? undefined : { updatedAt: known, dirty }, w)) continue;
              const base = dirty ? local : { ...local, sharedUpdatedAt: undefined, sharedStamps: undefined };
              const merged = mergeShopSettings(base, w);
              if (!merged) continue;
              await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'settings', JSON.stringify(merged));
              if (!dirty) await d.runAsync('DELETE FROM meta WHERE key = ?', 'shopDirty');
              n++;
              continue;
            }
            // `same` compares in SQLite, so a big ink record is not read into JS just to compare it.
            const cur = await d.getFirstAsync<{ updated_at: number; dirty: number; same: number }>(
              'SELECT updated_at, dirty, data = ? AS same FROM records WHERE store = ? AND id = ?',
              w.data,
              w.store,
              w.id,
            );
            // Identical data (it carries updatedAt): our own push coming back. Clean, not counted.
            if (cur?.same === 1) {
              if (cur.dirty === 1) await d.runAsync('UPDATE records SET dirty = 0 WHERE store = ? AND id = ?', w.store, w.id);
              continue;
            }
            if (!takeRemote(cur ? { updatedAt: cur.updated_at, dirty: cur.dirty === 1 } : undefined, w)) continue;
            await d.runAsync('INSERT OR REPLACE INTO records (store, id, data, updated_at, dirty) VALUES (?, ?, ?, ?, 0)', w.store, w.id, w.data, w.updatedAt);
            n++;
          }
        });
      });
      return n;
    },
    async getCursor() {
      return Number((await getMeta('cursor')) ?? 0);
    },
    async setCursor(n) {
      const d = await db();
      await lock(async () => {
        if (tracking) await d.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'cursor', String(n));
      });
    },
  };
}
