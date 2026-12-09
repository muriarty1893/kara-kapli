// Pure sync rules: no React Native or expo imports, so vitest runs this in node.
import type { CloudApi } from './cloudApi';
import type { RecordStore } from './db';
import type { Settings } from './types';

export type SyncStoreName = RecordStore | 'shop';

/** The shape the server stores and returns. `data` is the record's JSON text. */
export interface WireRecord {
  store: string;
  id: string;
  data: string;
  updatedAt: number;
  deleted: boolean;
}

export const SHARED_SETTINGS_KEYS = ['businessName', 'shop', 'productGroups'] as const;

/** Wire id of the shared-settings record (store 'shop'). */
export const SHOP_RECORD_ID = 'settings';

const MAX_RECORD_BYTES = 1_000_000;

/** UTF-8 byte length without TextEncoder or Buffer (works the same in Hermes and node). */
export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i++;
      } else n += 3;
    } else n += 3;
  }
  return n;
}

export function toWire(
  store: RecordStore,
  r: { id: string; updatedAt: number; deletedAt?: number | null; demo?: boolean },
): WireRecord | null {
  if (r.demo) return null;
  return { store, id: r.id, data: JSON.stringify(r), updatedAt: r.updatedAt, deleted: r.deletedAt != null };
}

export function shopSettingsWire(s: Settings): WireRecord | null {
  if (s.sharedUpdatedAt == null) return null;
  const shared: Record<string, unknown> = {};
  for (const k of SHARED_SETTINGS_KEYS) shared[k] = s[k];
  return { store: 'shop', id: SHOP_RECORD_ID, data: JSON.stringify(shared), updatedAt: s.sharedUpdatedAt, deleted: false };
}

/** Applies only the shared keys of a remote shop record. Null when the local copy is newer. */
export function mergeShopSettings(local: Settings, w: WireRecord): Settings | null {
  if (local.sharedUpdatedAt != null && local.sharedUpdatedAt > w.updatedAt) return null;
  const remote = JSON.parse(w.data) as Record<string, unknown>;
  const out: Settings = { ...local, sharedUpdatedAt: w.updatedAt };
  for (const k of SHARED_SETTINGS_KEYS) {
    if (k in remote) (out as unknown as Record<string, unknown>)[k] = remote[k];
  }
  return out;
}

/**
 * The updatedAt for a save: the clock, but always past the record's previous stamp. A stamp that came from a
 * phone whose clock is ahead must still lose to a later edit here, or the server would refuse that edit.
 */
export function nextStamp(prev: number | null | undefined, now: number): number {
  return prev == null || !Number.isFinite(prev) ? now : Math.max(now, prev + 1);
}

/**
 * Reads until no write happened during the read (`generation` unchanged), at most `tries` times; null when
 * every read raced a write. The caller then keeps what it has: its own state already holds those writes.
 */
export async function loadStable<T>(load: () => Promise<T>, generation: () => number, tries = 3): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const before = generation();
    const snap = await load();
    if (generation() === before) return snap;
  }
  return null;
}

/** The pulled shop record is exactly what this phone has (its own push coming back). */
export function sameShopRecord(local: Settings | null | undefined, w: WireRecord): boolean {
  if (!local || local.sharedUpdatedAt !== w.updatedAt) return false;
  return shopSettingsWire(local)?.data === w.data;
}

export function takeRemote(local: { updatedAt: number; dirty: boolean } | undefined, remote: WireRecord): boolean {
  // A clean row always takes the server copy (the merged truth); only rows with pending local changes are protected.
  return !local || !local.dirty || remote.updatedAt >= local.updatedAt;
}

/**
 * Splits records into push requests. Size is the UTF-8 length of the exact request body, because the
 * server caps the whole body. A record whose data alone is over 1,000,000 bytes goes to `oversize`.
 */
export function chunkForPush(
  recs: WireRecord[],
  maxBytes = 1_200_000,
  maxCount = 200,
): { chunks: WireRecord[][]; oversize: WireRecord[] } {
  const chunks: WireRecord[][] = [];
  const oversize: WireRecord[] = [];
  const envelope = utf8Length('{"records":[]}');
  let cur: WireRecord[] = [];
  let curBytes = envelope;
  for (const r of recs) {
    if (utf8Length(r.data) > MAX_RECORD_BYTES) {
      oversize.push(r);
      continue;
    }
    const size = utf8Length(JSON.stringify(r)) + 1; // +1 for the separating comma
    if (cur.length > 0 && (cur.length >= maxCount || curBytes + size > maxBytes)) {
      chunks.push(cur);
      cur = [];
      curBytes = envelope;
    }
    cur.push(r);
    curBytes += size;
  }
  if (cur.length > 0) chunks.push(cur);
  return { chunks, oversize };
}

export interface SyncPort {
  getDirty(): Promise<WireRecord[]>;
  /** Clears dirty only for rows still at the sent updatedAt, so an edit made during the push stays dirty. */
  markClean(sent: WireRecord[]): Promise<void>;
  applyRemote(recs: WireRecord[]): Promise<number>;
  getCursor(): Promise<number>;
  setCursor(n: number): Promise<void>;
}

export async function syncOnce(
  port: SyncPort,
  api: Pick<CloudApi, 'push' | 'pull'>,
): Promise<{ pushed: number; pulled: number; oversize: number }> {
  const { chunks, oversize: skipped } = chunkForPush(await port.getDirty());
  let pushed = 0;
  let oversize = skipped.length;
  for (const chunk of chunks) {
    const res = await api.push(chunk);
    pushed += res.accepted;
    oversize += res.rejected.filter((x) => x.reason === 'too_large').length;
    // Rejected records are cleaned too: sending them again would fail the same way forever.
    await port.markClean(chunk);
  }
  let pulled = 0;
  let since = await port.getCursor();
  for (;;) {
    const page = await api.pull(since);
    if (page.records.length > 0) pulled += await port.applyRemote(page.records);
    await port.setCursor(page.cursor);
    since = page.cursor;
    if (!page.more) break;
  }
  return { pushed, pulled, oversize };
}

export interface MemRow {
  store: string;
  id: string;
  data: string;
  updatedAt: number;
  dirty: boolean;
}

export interface MemState {
  rows: Map<string, MemRow>;
  settings: Settings | null;
  shopDirty: boolean;
  cursor: number;
}

/**
 * In-memory reference for the SQLite port in db.ts. The two must follow the same rules, and these
 * tests are how those rules are checked (expo-sqlite cannot run under vitest).
 */
export function memoryPort(init: Partial<Omit<MemState, 'rows'>> & { rows?: MemRow[] } = {}): SyncPort & { state: MemState } {
  const state: MemState = {
    rows: new Map((init.rows ?? []).map((r) => [`${r.store}/${r.id}`, r])),
    settings: init.settings ?? null,
    shopDirty: init.shopDirty ?? false,
    cursor: init.cursor ?? 0,
  };
  return {
    state,
    async getDirty() {
      const out: WireRecord[] = [];
      for (const r of state.rows.values()) {
        if (!r.dirty) continue;
        const w = toWire(r.store as RecordStore, JSON.parse(r.data));
        if (w) out.push(w);
      }
      if (state.shopDirty && state.settings) {
        const w = shopSettingsWire(state.settings);
        if (w) out.push(w);
      }
      return out;
    },
    async markClean(sent) {
      for (const w of sent) {
        if (w.store === 'shop') {
          if (w.id === SHOP_RECORD_ID && state.settings?.sharedUpdatedAt === w.updatedAt) state.shopDirty = false;
          continue;
        }
        const r = state.rows.get(`${w.store}/${w.id}`);
        if (r && r.updatedAt === w.updatedAt) r.dirty = false;
      }
    },
    async applyRemote(recs) {
      let n = 0;
      for (const w of recs) {
        if (w.store === 'shop') {
          if (w.id !== SHOP_RECORD_ID) continue;
          const local = state.settings ?? ({} as Settings);
          // Our own push coming back: nothing changes on screen, so it is not counted.
          if (sameShopRecord(state.settings, w)) {
            state.shopDirty = false;
            continue;
          }
          const known = local.sharedUpdatedAt;
          if (!takeRemote(known == null ? undefined : { updatedAt: known, dirty: state.shopDirty }, w)) continue;
          // takeRemote already decided; drop the stamp so mergeShopSettings does not refuse a clean newer copy.
          state.settings = mergeShopSettings({ ...local, sharedUpdatedAt: undefined }, w);
          state.shopDirty = false;
          n++;
          continue;
        }
        const key = `${w.store}/${w.id}`;
        const cur = state.rows.get(key);
        // Identical data (it carries updatedAt): our own push coming back. Clean, not counted, not rewritten.
        if (cur && cur.data === w.data) {
          cur.dirty = false;
          continue;
        }
        if (!takeRemote(cur && { updatedAt: cur.updatedAt, dirty: cur.dirty }, w)) continue;
        state.rows.set(key, { store: w.store, id: w.id, data: w.data, updatedAt: w.updatedAt, dirty: false });
        n++;
      }
      return n;
    },
    async getCursor() {
      return state.cursor;
    },
    async setCursor(n) {
      state.cursor = n;
    },
  };
}
