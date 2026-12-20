import { authDevice } from './auth';
import { notifyShop } from './fcm';
import { fail, json } from './http';
import type { Handler } from './index';

export interface WireRecord {
  store: string;
  id: string;
  data: string;
  updatedAt: number;
  deleted: boolean;
}

const STORES = new Set([
  'entries', 'parties', 'cheques', 'categories', 'products', 'accounts', 'stockCounts', 'handwritten', 'shop',
]);
const MAX_BODY_BYTES = 1_500_000;
const MAX_RECORD_BYTES = 1_000_000;
const MAX_RECORDS = 200;
const PAGE = 200;
const CLOCK_SLACK_MS = 300_000;
const SHOP_QUOTA_BYTES = 50_000_000;

// Bytes this push adds to the shop: for every row that will be accepted (new, or strictly newer than the stored
// one), its data size minus the size of the row it replaces. ?1 = shop id, ?3 = the accepted rows as JSON.
// Must be evaluated before the upsert runs. Two copies of one id in a push both count (an upper bound).
const DELTA_SQL = `coalesce((
  SELECT sum(length(CAST(j.value->>'data' AS BLOB)) - coalesce(length(CAST(r.data AS BLOB)), 0))
    FROM json_each(?3) AS j
    LEFT JOIN records r ON r.shop_id = ?1 AND r.store = j.value->>'store' AND r.id = j.value->>'id'
   WHERE r.id IS NULL OR j.value->>'updatedAt' > r.updated_at), 0)`;

const utf8 = new TextEncoder();

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function finiteNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/**
 * Shared shop settings change key by key (theme on one phone, shop name on another). Each key carries its own
 * stamp in `_stamps`; a missing stamp falls back to the record's updatedAt, which is how older app versions work.
 * Returns null when the incoming record is not mergeable JSON.
 */
function mergeShopData(
  existingData: string,
  existingUpdatedAt: number,
  incomingData: string,
  incomingUpdatedAt: number,
): { data: string; updatedAt: number } | null {
  let existing: unknown;
  let incoming: unknown;
  try {
    existing = JSON.parse(existingData);
    incoming = JSON.parse(incomingData);
  } catch {
    return null;
  }
  if (!isObject(existing) || !isObject(incoming)) return null;

  const existingStampsRaw = isObject(existing._stamps) ? existing._stamps : null;
  const incomingStampsRaw = isObject(incoming._stamps) ? incoming._stamps : null;
  const existingKeys = Object.keys(existing).filter((k) => k !== '_stamps');
  const incomingKeys = Object.keys(incoming).filter((k) => k !== '_stamps');
  const stamps: Record<string, number> = {};
  const merged: Record<string, unknown> = {};
  let changed = false;
  let lastMergedKey: string | null = null;

  for (const k of existingKeys) {
    merged[k] = existing[k];
    lastMergedKey = k;
    const stamp = finiteNumber(existingStampsRaw?.[k]) ?? existingUpdatedAt;
    stamps[k] = stamp;
  }
  for (const k of incomingKeys) {
    const incomingStamp = finiteNumber(incomingStampsRaw?.[k]) ?? incomingUpdatedAt;
    const hadKey = Object.prototype.hasOwnProperty.call(existing, k) && k !== '_stamps';
    const existingStamp = hadKey ? (finiteNumber(existingStampsRaw?.[k]) ?? existingUpdatedAt) : -Infinity;
    if (!hadKey || incomingStamp > existingStamp) {
      merged[k] = incoming[k];
      stamps[k] = incomingStamp;
      changed = true;
      lastMergedKey = k;
    }
  }
  if (!changed) return { data: existingData, updatedAt: incomingUpdatedAt };
  if (lastMergedKey === null) return null;
  // Preserve key order so an unchanged round-trip has identical JSON, while always placing `_stamps` last.
  const orderedStamps: Record<string, number> = {};
  for (const k of Object.keys(merged)) orderedStamps[k] = stamps[k] ?? existingUpdatedAt;
  merged._stamps = orderedStamps;
  return {
    data: JSON.stringify(merged),
    // A key can be newer than another phone's whole record; make this write win the generic `>` upsert.
    updatedAt: Math.max(incomingUpdatedAt, existingUpdatedAt + 1),
  };
}

function isWireRecord(r: unknown): r is WireRecord {
  if (typeof r !== 'object' || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.store === 'string' &&
    typeof o.id === 'string' &&
    typeof o.data === 'string' &&
    typeof o.updatedAt === 'number' &&
    Number.isFinite(o.updatedAt) &&
    typeof o.deleted === 'boolean'
  );
}

export const push: Handler = async (req, env, deps, _params, waiter) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');

  const text = await req.text();
  if (utf8.encode(text).byteLength > MAX_BODY_BYTES) return fail(413, 'too_large');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, 'bad_request');
  }
  const records = (body as { records?: unknown } | null)?.records;
  if (!Array.isArray(records) || !records.every(isWireRecord)) return fail(400, 'bad_request');
  if (records.length > MAX_RECORDS) return fail(413, 'too_large');

  const maxTime = deps.now() + CLOCK_SLACK_MS;
  const rejected: { store: string; id: string; reason: 'too_large' | 'bad_store' }[] = [];
  const ok: { store: string; id: string; data: string; updatedAt: number; deleted: number }[] = [];
  for (const r of records) {
    if (!STORES.has(r.store)) rejected.push({ store: r.store, id: r.id, reason: 'bad_store' });
    else if (utf8.encode(r.data).byteLength > MAX_RECORD_BYTES) rejected.push({ store: r.store, id: r.id, reason: 'too_large' });
    else ok.push({ store: r.store, id: r.id, data: r.data, updatedAt: Math.min(r.updatedAt, maxTime), deleted: r.deleted ? 1 : 0 });
  }
  if (ok.length === 0) return json({ accepted: 0, rejected });
  const settings = ok.find((r) => r.store === 'shop' && r.id === 'settings');
  if (settings) {
    const prev = await env.DB.prepare(
      "SELECT data, updated_at FROM records WHERE shop_id = ? AND store = 'shop' AND id = 'settings'",
    )
      .bind(ctx.shopId)
      .first<{ data: string; updated_at: number }>();
    if (prev) {
      const merged = mergeShopData(prev.data, prev.updated_at, settings.data, settings.updatedAt);
      if (merged) {
        settings.data = merged.data;
        settings.updatedAt = merged.updatedAt;
      }
    }
  }
  const okJson = JSON.stringify(ok);

  // Quota: refuse a push that would grow the shop past SHOP_QUOTA_BYTES. Shrinking pushes always pass.
  const q = await env.DB.prepare(`SELECT bytes, ${DELTA_SQL} AS delta FROM shops WHERE id = ?1`)
    .bind(ctx.shopId, ok.length, okJson)
    .first<{ bytes: number; delta: number }>();
  if (q && q.delta > 0 && q.bytes + q.delta > SHOP_QUOTA_BYTES) return fail(413, 'quota');

  // One batch of two statements (one transaction): reserve seq numbers and count the bytes, then upsert every
  // row from one JSON parameter. A row only replaces the stored one when its updated_at is strictly newer.
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE shops SET seq = seq + ?2, bytes = bytes + ${DELTA_SQL} WHERE id = ?1`).bind(
      ctx.shopId,
      ok.length,
      okJson,
    ),
    env.DB
      .prepare(
        `INSERT INTO records (shop_id, store, id, data, updated_at, deleted, seq)
         SELECT ?1, j.value->>'store', j.value->>'id', j.value->>'data', j.value->>'updatedAt', j.value->>'deleted',
                (SELECT seq FROM shops WHERE id = ?1) - ?2 + j.key + 1
         FROM json_each(?3) AS j WHERE true
         ON CONFLICT (shop_id, store, id) DO UPDATE SET
           data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq
         WHERE excluded.updated_at > records.updated_at`,
      )
      .bind(ctx.shopId, ok.length, okJson),
  ]);
  const accepted = results[1]!.meta.changes;
  // The other phones pull at once instead of on their next poll. Not awaited: the phone gets its answer now.
  if (accepted > 0) waiter.waitUntil(notifyShop(env, deps, ctx.shopId, ctx.deviceId));
  return json({ accepted, rejected });
};

export const pull: Handler = async (req, env, deps) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');

  const raw = new URL(req.url).searchParams.get('since') ?? '0';
  const since = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(since)) return fail(400, 'bad_request');

  const { results } = await env.DB
    .prepare(
      `SELECT store, id, data, updated_at AS updatedAt, deleted, seq FROM records
       WHERE shop_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
    )
    .bind(ctx.shopId, since, PAGE + 1)
    .all<{ store: string; id: string; data: string; updatedAt: number; deleted: number; seq: number }>();
  const more = results.length > PAGE;
  const page = results.slice(0, PAGE).map((r) => ({ ...r, deleted: r.deleted === 1 }));
  return json({ records: page, cursor: page.length ? page[page.length - 1]!.seq : since, more });
};
