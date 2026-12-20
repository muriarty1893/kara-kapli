// Pure sync rules: no React Native or expo imports, so vitest runs this in node.
import type { CloudApi } from './cloudApi';
import type { RecordStore } from './db';
import type { Settings } from './types';
import { decodeInk, encodeInk } from './handwritten';
import type { Stroke } from './handwritten';

export type SyncStoreName = RecordStore | 'shop';

/** The shape the server stores and returns. `data` is the record's JSON text. */
export interface WireRecord {
  store: string;
  id: string;
  data: string;
  updatedAt: number;
  deleted: boolean;
}

export const SHARED_SETTINGS_KEYS = ['businessName', 'shop', 'productGroups', 'textSize', 'theme', 'autoTotals'] as const;

/** Wire id of the shared-settings record (store 'shop'). */
export const SHOP_RECORD_ID = 'settings';

export const MAX_RECORD_BYTES = 1_000_000;
const HANDWRITTEN_FIT_BYTES = 900_000;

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

function scaleInk(strokes: Stroke[], budget: number): Stroke[] {
  const total = strokes.reduce((sum, s) => sum + Math.floor(s.points.length / 2), 0);
  if (budget >= total || total === 0) return strokes;
  const ratio = budget / total;
  return strokes.map((s) => {
    const n = Math.floor(s.points.length / 2);
    if (n <= 2) return s;
    const keep = Math.max(2, Math.min(n, Math.round(n * ratio)));
    if (keep >= n) return s;
    const points: number[] = [];
    for (let j = 0; j < keep; j++) {
      const idx = Math.round((j * (n - 1)) / (keep - 1));
      points.push(s.points[idx * 2], s.points[idx * 2 + 1]);
    }
    return { ...s, points };
  });
}

/** A very long drawing is thinned just enough to fit the server's per-record limit; the paper shape stays. */
function shrinkHandwritten(r: Record<string, unknown>, wire: WireRecord): WireRecord {
  if (typeof r.ink !== 'string' || !r.ink) return wire;
  const strokes = decodeInk(r.ink);
  if (strokes.length === 0) return wire;
  const total = strokes.reduce((sum, s) => sum + Math.floor(s.points.length / 2), 0);
  const min = strokes.reduce((sum, s) => sum + Math.min(2, Math.floor(s.points.length / 2)), 0);
  const make = (budget: number): WireRecord => ({
    ...wire,
    data: JSON.stringify({ ...r, ink: encodeInk(scaleInk(strokes, budget)) }),
  });
  let budget = total;
  let best = wire;
  for (let i = 0; i < 40 && budget >= min; i++) {
    const candidate = make(budget);
    const bytes = utf8Length(candidate.data);
    if (bytes <= HANDWRITTEN_FIT_BYTES) return candidate;
    best = candidate;
    if (budget === min) break;
    const fit = Math.max(0.5, Math.min(0.9, (HANDWRITTEN_FIT_BYTES / bytes) * 0.97));
    const next = Math.floor(budget * fit);
    budget = next < budget ? Math.max(min, next) : budget - 1;
  }
  const empty = make(0);
  if (utf8Length(empty.data) <= HANDWRITTEN_FIT_BYTES || utf8Length(empty.data) < utf8Length(best.data)) return empty;
  return best;
}

export function toWire(
  store: RecordStore,
  r: { id: string; updatedAt: number; deletedAt?: number | null; demo?: boolean },
): WireRecord | null {
  if (r.demo && r.deletedAt == null) return null;
  const wire = { store, id: r.id, data: JSON.stringify(r), updatedAt: r.updatedAt, deleted: r.deletedAt != null };
  if (store === 'handwritten' && utf8Length(wire.data) > MAX_RECORD_BYTES) {
    return shrinkHandwritten(r as Record<string, unknown>, wire);
  }
  return wire;
}

function finiteNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function shopSettingsWire(s: Settings): WireRecord | null {
  if (s.sharedUpdatedAt == null) return null;
  const shared: Record<string, unknown> = {};
  const stamps: Record<string, number> = {};
  for (const k of SHARED_SETTINGS_KEYS) {
    if (s[k] === undefined) continue;
    shared[k] = s[k];
    stamps[k] = finiteNumber(s.sharedStamps?.[k]) ?? s.sharedUpdatedAt;
  }
  shared._stamps = stamps;
  return { store: 'shop', id: SHOP_RECORD_ID, data: JSON.stringify(shared), updatedAt: s.sharedUpdatedAt, deleted: false };
}

/**
 * Applies a remote shop record's shared keys. Each key is compared with its own stamp (`_stamps`, falling back to
 * the record's updatedAt) so two phones editing different settings offline both keep their change. Callers pass a
 * local copy without stamps when it is clean, so the server's copy wins; a dirty local keeps its stamps.
 * Returns null when nothing on this phone changes.
 */
export function mergeShopSettings(local: Settings, w: WireRecord): Settings | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(w.data);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const remote = parsed;
  const remoteStamps = isRecord(remote._stamps) ? remote._stamps : null;
  const localStamps = isRecord(local.sharedStamps) ? local.sharedStamps : null;
  const localOverall = finiteNumber(local.sharedUpdatedAt);
  const out: Settings = { ...local };
  const outStamps: Record<string, number> = {};
  let changed = false;
  for (const k of SHARED_SETTINGS_KEYS) {
    const before = out[k];
    const hasLocal = before !== undefined;
    const localStamp = hasLocal ? (finiteNumber(localStamps?.[k]) ?? localOverall) : undefined;
    if (Object.prototype.hasOwnProperty.call(remote, k)) {
      const remoteStamp = finiteNumber(remoteStamps?.[k]) ?? w.updatedAt;
      if (localStamp == null || remoteStamp >= localStamp) {
        if (!sameValue(before, remote[k])) {
          (out as unknown as Record<string, unknown>)[k] = remote[k];
          changed = true;
        }
        if (remoteStamp !== localStamp) changed = true;
        outStamps[k] = remoteStamp;
      } else {
        outStamps[k] = localStamp;
      }
    } else if (hasLocal) {
      if (localStamp != null) outStamps[k] = localStamp;
      else {
        outStamps[k] = w.updatedAt;
        changed = true;
      }
    }
  }
  const nextUpdated = Math.max(localOverall ?? w.updatedAt, w.updatedAt, ...Object.values(outStamps));
  if (localOverall !== nextUpdated) changed = true;
  if (!changed) return null;
  out.sharedUpdatedAt = nextUpdated;
  out.sharedStamps = outStamps;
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
        const oversizedHandwritten = r.store === 'handwritten' && utf8Length(r.data) > MAX_RECORD_BYTES;
        if (!r.dirty && !oversizedHandwritten) continue;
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
          const wasDirty = state.shopDirty;
          if (!takeRemote(known == null ? undefined : { updatedAt: known, dirty: wasDirty }, w)) continue;
          // A clean phone takes the server copy; a dirty phone merges key by key and keeps its local edits marked.
          const base = wasDirty ? local : { ...local, sharedUpdatedAt: undefined, sharedStamps: undefined };
          const merged = mergeShopSettings(base, w);
          if (!merged) continue;
          state.settings = merged;
          state.shopDirty = wasDirty;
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
