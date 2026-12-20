import { describe, expect, it } from 'vitest';
import { chunkForPush, loadStable, memoryPort, mergeShopSettings, nextStamp, shopSettingsWire, syncOnce, takeRemote, toWire, utf8Length } from './sync';
import { decodeInk, encodeInk, INKS } from './handwritten';
import type { PullResult, PushResult } from './cloudApi';
import type { SyncPort, WireRecord } from './sync';
import type { Settings } from './types';

type Row = { id: string; updatedAt: number; dirty: boolean };

function fakePort(rows: Record<string, Row>) {
  let cursor = 0;
  const cursors: number[] = [];
  const port: SyncPort = {
    async getDirty() {
      return Object.values(rows).filter((r) => r.dirty).map((r) => ({ store: 'entries', id: r.id, data: '{}', updatedAt: r.updatedAt, deleted: false }));
    },
    async markClean(sent) {
      for (const s of sent) {
        const r = rows[s.id];
        if (r && r.updatedAt === s.updatedAt) r.dirty = false;
      }
    },
    async applyRemote(recs) {
      let n = 0;
      for (const w of recs) {
        const local = rows[w.id];
        if (takeRemote(local && { updatedAt: local.updatedAt, dirty: local.dirty }, w)) {
          rows[w.id] = { id: w.id, updatedAt: w.updatedAt, dirty: false };
          n++;
        }
      }
      return n;
    },
    async getCursor() {
      return cursor;
    },
    async setCursor(n) {
      cursor = n;
      cursors.push(n);
    },
  };
  return { port, cursors };
}

const wire = (id: string, updatedAt: number, dataLen = 2): WireRecord => ({ store: 'entries', id, data: 'x'.repeat(dataLen), updatedAt, deleted: false });

describe('toWire', () => {
  it('demo records are not sent', () => {
    expect(toWire('entries', { id: 'a', updatedAt: 1, deletedAt: null, demo: true })).toBeNull();
  });
  it('marks deleted from deletedAt', () => {
    expect(toWire('entries', { id: 'a', updatedAt: 1, deletedAt: 5 })?.deleted).toBe(true);
    const w = toWire('entries', { id: 'a', updatedAt: 1, deletedAt: null });
    expect(w?.deleted).toBe(false);
    expect(w?.store).toBe('entries');
    expect(JSON.parse(w!.data).id).toBe('a');
  });
});

describe('takeRemote', () => {
  it('newer and equal remote win, older loses', () => {
    expect(takeRemote(undefined, wire('a', 1))).toBe(true);
    expect(takeRemote({ updatedAt: 5, dirty: true }, wire('a', 6))).toBe(true);
    expect(takeRemote({ updatedAt: 5, dirty: true }, wire('a', 5))).toBe(true);
    expect(takeRemote({ updatedAt: 5, dirty: true }, wire('a', 4))).toBe(false);
  });
  it('a clean local row with a future timestamp takes an older remote', () => {
    expect(takeRemote({ updatedAt: 9_999_999_999_999, dirty: false }, wire('a', 4))).toBe(true);
  });
});

describe('syncOnce', () => {
  it('merges a days-old offline edit', async () => {
    const rows: Record<string, Row> = { X: { id: 'X', updatedAt: 5, dirty: true }, Y: { id: 'Y', updatedAt: 1, dirty: false } };
    const { port } = fakePort(rows);
    const pushed: WireRecord[] = [];
    const api = {
      async push(recs: WireRecord[]) {
        pushed.push(...recs);
        // He edits X again while the push is in flight, so X is dirty at 6 when the pull arrives.
        rows.X.updatedAt = 6;
        rows.X.dirty = true;
        return { accepted: recs.length, rejected: [] };
      },
      async pull() {
        return { records: [{ ...wire('X', 3), seq: 1 }, { ...wire('Y', 9), seq: 2 }], cursor: 2, more: false };
      },
    };
    const res = await syncOnce(port, api);
    expect(rows.X.updatedAt).toBe(6);
    expect(rows.X.dirty).toBe(true);
    expect(pushed.map((p) => p.id)).toEqual(['X']);
    await syncOnce(port, api);
    expect(pushed.map((p) => p.updatedAt)).toEqual([5, 6]);
    expect(rows.Y.updatedAt).toBe(9);
    expect(res.pushed).toBe(1);
  });

  it('edit during push stays dirty', async () => {
    const rows: Record<string, Row> = { X: { id: 'X', updatedAt: 5, dirty: true } };
    const { port } = fakePort(rows);
    const api = {
      async push(recs: WireRecord[]) {
        rows.X.updatedAt = 7;
        rows.X.dirty = true;
        return { accepted: recs.length, rejected: [] };
      },
      async pull() {
        return { records: [], cursor: 0, more: false };
      },
    };
    await syncOnce(port, api);
    const dirty = await port.getDirty();
    expect(dirty).toHaveLength(1);
    expect(dirty[0].updatedAt).toBe(7);
  });

  it('oversize record is skipped and reported', async () => {
    const rows: Record<string, Row> = {
      A: { id: 'A', updatedAt: 1, dirty: true },
      B: { id: 'B', updatedAt: 1, dirty: true },
      BIG: { id: 'BIG', updatedAt: 1, dirty: true },
    };
    const { port } = fakePort(rows);
    const orig = port.getDirty;
    port.getDirty = async () => (await orig()).map((w) => (w.id === 'BIG' ? { ...w, data: 'x'.repeat(1_000_001) } : w));
    const pushed: string[] = [];
    const api = {
      async push(recs: WireRecord[]) {
        pushed.push(...recs.map((r) => r.id));
        return { accepted: recs.length, rejected: [] };
      },
      async pull() {
        return { records: [], cursor: 0, more: false };
      },
    };
    const res = await syncOnce(port, api);
    expect(res.oversize).toBe(1);
    expect(pushed.sort()).toEqual(['A', 'B']);
    expect(rows.BIG.dirty).toBe(true);
  });

  it('server rejections are marked clean and counted as oversize', async () => {
    const rows: Record<string, Row> = { A: { id: 'A', updatedAt: 1, dirty: true }, B: { id: 'B', updatedAt: 1, dirty: true } };
    const { port } = fakePort(rows);
    const api = {
      async push() {
        return { accepted: 1, rejected: [{ store: 'entries', id: 'B', reason: 'too_large' as const }] };
      },
      async pull() {
        return { records: [], cursor: 0, more: false };
      },
    };
    const res = await syncOnce(port, api);
    expect(res.oversize).toBe(1);
    expect(res.pushed).toBe(1);
    expect(await port.getDirty()).toHaveLength(0);
  });

  it('cursor advances page by page', async () => {
    const { port, cursors } = fakePort({});
    const seen: number[] = [];
    const api = {
      async push() {
        return { accepted: 0, rejected: [] };
      },
      async pull(since: number) {
        seen.push(since);
        return since === 0
          ? { records: [{ ...wire('a', 1), seq: 3 }], cursor: 3, more: true }
          : { records: [{ ...wire('b', 1), seq: 5 }], cursor: 5, more: false };
      },
    };
    const res = await syncOnce(port, api);
    expect(seen).toEqual([0, 3]);
    expect(cursors).toEqual([3, 5]);
    expect(res.pulled).toBe(2);
  });
});

describe('shop settings', () => {
  const base = {
    businessName: 'Eski', textSize: 'normal', theme: 'dark', autoTotals: true, pinHash: 'h', pinSalt: 's', lastBackupAt: null, onboarded: true,
    shop: { name: 'Dükkan' }, productGroups: ['a'],
  } as unknown as Settings;

  it('is not sent until sharedUpdatedAt is set', () => {
    expect(shopSettingsWire(base)).toBeNull();
    const w = shopSettingsWire({ ...base, sharedUpdatedAt: 4 });
    expect(w?.store).toBe('shop');
    expect(w?.id).toBe('settings');
    expect(w?.updatedAt).toBe(4);
    const shared = JSON.parse(w!.data);
    expect(shared).toEqual({
      businessName: 'Eski',
      shop: { name: 'Dükkan' },
      productGroups: ['a'],
      textSize: 'normal',
      theme: 'dark',
      autoTotals: true,
      _stamps: { businessName: 4, shop: 4, productGroups: 4, textSize: 4, theme: 4, autoTotals: 4 },
    });
  });

  it('sends a per-key stamp and falls back to sharedUpdatedAt for keys without one', () => {
    const w = shopSettingsWire({ ...base, sharedUpdatedAt: 4, sharedStamps: { theme: 9 } });
    expect(JSON.parse(w!.data)._stamps).toEqual({
      businessName: 4,
      shop: 4,
      productGroups: 4,
      textSize: 4,
      theme: 9,
      autoTotals: 4,
    });
  });

  it('merges only shared keys, including theme, text size and auto totals', () => {
    const local = { ...base, sharedUpdatedAt: 1 };
    const remote: WireRecord = {
      store: 'shop',
      id: 'settings',
      data: JSON.stringify({ businessName: 'Yeni', theme: 'light', textSize: 'buyuk', autoTotals: false, productGroups: ['b'], pinHash: 'evil' }),
      updatedAt: 2,
      deleted: false,
    };
    const m = mergeShopSettings(local, remote)!;
    expect(m.businessName).toBe('Yeni');
    expect(m.productGroups).toEqual(['b']);
    expect(m.shop).toEqual({ name: 'Dükkan' });
    expect(m.theme).toBe('light');
    expect(m.textSize).toBe('buyuk');
    expect(m.autoTotals).toBe(false);
    expect(m.pinHash).toBe('h');
    expect(m.sharedUpdatedAt).toBe(2);
    expect(m.sharedStamps).toEqual({ businessName: 2, shop: 1, productGroups: 2, textSize: 2, theme: 2, autoTotals: 2 });
  });

  it('merges different keys from two phones using their own stamps', () => {
    const local = {
      ...base,
      businessName: 'Yerel',
      theme: 'sistem',
      autoTotals: true,
      sharedUpdatedAt: 200,
      sharedStamps: { businessName: 200, shop: 50, productGroups: 50, textSize: 50, theme: 50, autoTotals: 50 },
    } as Settings;
    const remote: WireRecord = {
      store: 'shop',
      id: 'settings',
      data: JSON.stringify({
        businessName: 'Sunucu',
        theme: 'koyu',
        shop: { name: 'Dükkan' },
        productGroups: ['a'],
        textSize: 'normal',
        autoTotals: true,
        _stamps: { businessName: 50, theme: 200, shop: 50, productGroups: 50, textSize: 50, autoTotals: 50 },
      }),
      updatedAt: 201,
      deleted: false,
    };
    const m = mergeShopSettings(local, remote)!;
    expect(m.businessName).toBe('Yerel');
    expect(m.theme).toBe('koyu');
    expect(m.sharedStamps).toEqual({ businessName: 200, shop: 50, productGroups: 50, textSize: 50, theme: 200, autoTotals: 50 });
    expect(m.sharedUpdatedAt).toBe(201);
  });

  it('keeps local when it is newer', () => {
    const remote: WireRecord = { store: 'shop', id: 'settings', data: '{}', updatedAt: 1, deleted: false };
    expect(mergeShopSettings({ ...base, sharedUpdatedAt: 2 }, remote)).toBeNull();
  });
});

describe('chunkForPush', () => {
  it('respects 200 and 1.2 MB measured on the push body', () => {
    const recs: WireRecord[] = [];
    for (let i = 0; i < 450; i++) recs.push(wire('s' + i, 1));
    for (let i = 0; i < 30; i++) recs.push(wire('m' + i, 1, 300_000));
    const { chunks, oversize } = chunkForPush(recs);
    expect(oversize).toHaveLength(0);
    expect(chunks.flat()).toHaveLength(480);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(200);
      expect(utf8Length(JSON.stringify({ records: c }))).toBeLessThanOrEqual(1_200_000);
    }
  });
  it('skips live demo records but keeps demo tombstones', () => {
    expect(toWire('entries', { id: 'a', updatedAt: 1, deletedAt: null, demo: true })).toBeNull();
    expect(toWire('entries', { id: 'a', updatedAt: 2, deletedAt: 5, demo: true })).toMatchObject({
      store: 'entries',
      id: 'a',
      updatedAt: 2,
      deleted: true,
    });
  });
  it('sends a record over 1,000,000 bytes to oversize, counting UTF-8 bytes', () => {
    const big = wire('big', 1, 1_000_001);
    const wide = { ...wire('wide', 1, 0), data: 'ş'.repeat(500_001) }; // 1,000,002 bytes
    const { chunks, oversize } = chunkForPush([big, wide, wire('ok', 1)]);
    expect(oversize.map((r) => r.id)).toEqual(['big', 'wide']);
    expect(chunks.flat().map((r) => r.id)).toEqual(['ok']);
  });
  it('utf8Length counts multi-byte characters', () => {
    expect(utf8Length('ş')).toBe(2);
    expect(utf8Length('a€😀')).toBe(1 + 3 + 4);
  });
});

describe('oversize handwritten receipts', () => {
  function hugeReceipt() {
    const points: number[] = [];
    for (let i = 0; i < 525_000; i++) points.push(i % 2, i % 2);
    return {
      id: 'h1',
      createdAt: 1,
      updatedAt: 5,
      deletedAt: null,
      date: '2026-01-01',
      shop: ['Dükkan'],
      ink: encodeInk([{ color: INKS.mavi, width: 2.2, points }]),
      sentAt: 0,
      rows: 8,
    };
  }

  it('thins ink so an old oversized receipt can be pushed and keeps its ends', () => {
    const receipt = hugeReceipt();
    expect(utf8Length(JSON.stringify(receipt))).toBeGreaterThan(1_000_000);
    const w = toWire('handwritten', receipt)!;
    expect(utf8Length(w.data)).toBeLessThanOrEqual(1_000_000);
    const out = decodeInk(JSON.parse(w.data).ink);
    expect(out).toHaveLength(1);
    expect(out[0]!.points.slice(0, 2)).toEqual([0, 0]);
    expect(out[0]!.points.slice(-2)).toEqual([1, 1]);
  });

  it('picks up a clean oversized local receipt once so it gets repaired', async () => {
    const receipt = hugeReceipt();
    const m = memoryPort({
      rows: [{ store: 'handwritten', id: receipt.id, data: JSON.stringify(receipt), updatedAt: receipt.updatedAt, dirty: false }],
    });
    const dirty = await m.getDirty();
    expect(dirty).toHaveLength(1);
    expect(utf8Length(dirty[0]!.data)).toBeLessThanOrEqual(1_000_000);
  });
});

describe('memoryPort (reference rules for db.syncPort)', () => {
  const rec = (id: string, updatedAt: number, extra: Record<string, unknown> = {}) => JSON.stringify({ id, updatedAt, createdAt: 1, ...extra });
  const w = (id: string, updatedAt: number, extra: Record<string, unknown> = {}): WireRecord => ({ store: 'entries', id, data: rec(id, updatedAt, extra), updatedAt, deleted: false });
  const settings = {
    businessName: 'Eski', textSize: 'buyuk', theme: 'dark', pinHash: 'h', pinSalt: 's', lastBackupAt: null, onboarded: true,
    shop: { name: 'Dükkan' }, productGroups: ['a'],
  } as unknown as Settings;

  it('applyRemote keeps a newer dirty local row', async () => {
    const m = memoryPort({ rows: [{ store: 'entries', id: 'X', data: rec('X', 9, { note: 'yerel' }), updatedAt: 9, dirty: true }] });
    expect(await m.applyRemote([w('X', 4, { note: 'sunucu' })])).toBe(0);
    const row = m.state.rows.get('entries/X')!;
    expect(row.updatedAt).toBe(9);
    expect(row.dirty).toBe(true);
    expect(JSON.parse(row.data).note).toBe('yerel');
  });

  it('applyRemote takes remote over a clean newer local row', async () => {
    const m = memoryPort({ rows: [{ store: 'entries', id: 'X', data: rec('X', 9, { note: 'yerel' }), updatedAt: 9, dirty: false }] });
    expect(await m.applyRemote([w('X', 4, { note: 'sunucu' })])).toBe(1);
    const row = m.state.rows.get('entries/X')!;
    expect(row.updatedAt).toBe(4);
    expect(row.dirty).toBe(false);
    expect(JSON.parse(row.data).note).toBe('sunucu');
  });

  it('applyRemote applies a shop settings record and keeps per-phone keys', async () => {
    const m = memoryPort({ settings: { ...settings, sharedUpdatedAt: 1 } });
    const shop: WireRecord = { store: 'shop', id: 'settings', data: JSON.stringify({ businessName: 'Yeni', productGroups: ['b'], theme: 'light', pinHash: 'evil' }), updatedAt: 5, deleted: false };
    expect(await m.applyRemote([shop])).toBe(1);
    expect(m.state.settings?.businessName).toBe('Yeni');
    expect(m.state.settings?.productGroups).toEqual(['b']);
    expect(m.state.settings?.theme).toBe('light');
    expect(m.state.settings?.textSize).toBe('buyuk');
    expect(m.state.settings?.pinHash).toBe('h');
    expect(m.state.settings?.sharedUpdatedAt).toBe(5);
    expect(m.state.shopDirty).toBe(false);
    expect(m.state.rows.size).toBe(0);
  });

  it('applyRemote keeps a dirty newer shop record but takes remote over a clean newer one', async () => {
    const shop: WireRecord = { store: 'shop', id: 'settings', data: JSON.stringify({ businessName: 'Sunucu' }), updatedAt: 3, deleted: false };
    const dirty = memoryPort({ settings: { ...settings, sharedUpdatedAt: 9 }, shopDirty: true });
    expect(await dirty.applyRemote([shop])).toBe(0);
    expect(dirty.state.settings?.businessName).toBe('Eski');
    expect(dirty.state.shopDirty).toBe(true);
    const clean = memoryPort({ settings: { ...settings, sharedUpdatedAt: 9 } });
    expect(await clean.applyRemote([shop])).toBe(1);
    expect(clean.state.settings?.businessName).toBe('Sunucu');
    expect(clean.state.settings?.sharedUpdatedAt).toBe(3);
  });

  it('markClean clears shopDirty only for the sent sharedUpdatedAt', async () => {
    const m = memoryPort({ settings: { ...settings, sharedUpdatedAt: 7 }, shopDirty: true });
    const sent = (await m.getDirty()).find((x) => x.store === 'shop')!;
    m.state.settings = { ...m.state.settings!, sharedUpdatedAt: 8 }; // edited during the push
    await m.markClean([sent]);
    expect(m.state.shopDirty).toBe(true);
    m.state.settings = { ...m.state.settings!, sharedUpdatedAt: 7 };
    await m.markClean([sent]);
    expect(m.state.shopDirty).toBe(false);
  });

  it('getDirty skips demo rows and includes the shop record when shopDirty', async () => {
    const m = memoryPort({
      rows: [
        { store: 'entries', id: 'A', data: rec('A', 2), updatedAt: 2, dirty: true },
        { store: 'entries', id: 'D', data: rec('D', 2, { demo: true }), updatedAt: 2, dirty: true },
        { store: 'entries', id: 'C', data: rec('C', 2), updatedAt: 2, dirty: false },
        { store: 'parties', id: 'P', data: rec('P', 3, { deletedAt: 3 }), updatedAt: 3, dirty: true },
      ],
      settings: { ...settings, sharedUpdatedAt: 6 },
      shopDirty: true,
    });
    const got = await m.getDirty();
    expect(got.map((x) => `${x.store}/${x.id}`).sort()).toEqual(['entries/A', 'parties/P', 'shop/settings']);
    expect(got.find((x) => x.id === 'P')?.deleted).toBe(true);
    m.state.shopDirty = false;
    expect((await m.getDirty()).some((x) => x.store === 'shop')).toBe(false);
  });

  it('markClean leaves a row edited during the push dirty', async () => {
    const m = memoryPort({ rows: [{ store: 'entries', id: 'A', data: rec('A', 2), updatedAt: 2, dirty: true }] });
    const sent = await m.getDirty();
    m.state.rows.set('entries/A', { store: 'entries', id: 'A', data: rec('A', 3), updatedAt: 3, dirty: true });
    await m.markClean(sent);
    expect(m.state.rows.get('entries/A')?.dirty).toBe(true);
  });

  it('cursor round-trips', async () => {
    const m = memoryPort();
    await m.setCursor(12);
    expect(await m.getCursor()).toBe(12);
  });
});

/** The server's merge rule in memory: strictly newer wins, every accepted write gets the next seq. */
function fakeServer() {
  const rows = new Map<string, WireRecord & { seq: number }>();
  let seq = 0;
  return {
    rows,
    async push(recs: WireRecord[]): Promise<PushResult> {
      let accepted = 0;
      for (const r of recs) {
        const key = `${r.store}/${r.id}`;
        const cur = rows.get(key);
        if (cur && r.updatedAt <= cur.updatedAt) continue;
        rows.set(key, { ...r, seq: ++seq });
        accepted++;
      }
      return { accepted, rejected: [] };
    },
    async pull(since: number): Promise<PullResult> {
      const records = [...rows.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
      return { records, cursor: records.length ? records[records.length - 1]!.seq : since, more: false };
    },
  };
}

describe('nextStamp (monotonic edit stamps)', () => {
  it('a new record gets the clock', () => {
    expect(nextStamp(undefined, 1000)).toBe(1000);
    expect(nextStamp(null, 1000)).toBe(1000);
  });
  it('an existing record gets the clock when it is ahead of the old stamp', () => {
    expect(nextStamp(500, 1000)).toBe(1000);
  });
  it('a stamp from a faster clock is exceeded by one', () => {
    expect(nextStamp(5000, 1000)).toBe(5001);
    expect(nextStamp(1000, 1000)).toBe(1001);
  });

  it('a later edit on a phone whose clock is behind still wins on both phones', async () => {
    const T = 1_800_000_000_000;
    const server = fakeServer();
    const rec = (note: string, updatedAt: number) => JSON.stringify({ id: 'X', createdAt: 1, updatedAt, note });
    // Phone A's clock is 3 minutes fast; it saves X.
    const a = memoryPort({ rows: [{ store: 'entries', id: 'X', data: rec('A', T + 180_000), updatedAt: T + 180_000, dirty: true }] });
    await syncOnce(a, server);
    const b = memoryPort();
    await syncOnce(b, server);
    // A minute later (B's clock: T + 60 s) the cashier on B corrects X.
    const prev = JSON.parse(b.state.rows.get('entries/X')!.data) as { updatedAt: number };
    const stamp = nextStamp(prev.updatedAt, T + 60_000);
    b.state.rows.set('entries/X', { store: 'entries', id: 'X', data: rec('B', stamp), updatedAt: stamp, dirty: true });
    await syncOnce(b, server);
    await syncOnce(a, server);
    const note = (m: typeof a) => JSON.parse(m.state.rows.get('entries/X')!.data).note;
    expect(note(b)).toBe('B');
    expect(note(a)).toBe('B');
    expect(JSON.parse(server.rows.get('entries/X')!.data).note).toBe('B');
  });
});

describe('echoes of this phone\'s own pushes', () => {
  const rec = (id: string, updatedAt: number) => JSON.stringify({ id, updatedAt, createdAt: 1 });
  const settings = { businessName: 'Dükkan', shop: { name: 'D' }, productGroups: [], pinHash: 'h' } as unknown as Settings;

  it('a pushed record coming back on the pull is not counted as pulled', async () => {
    const server = fakeServer();
    const m = memoryPort({ rows: [{ store: 'entries', id: 'A', data: rec('A', 5), updatedAt: 5, dirty: true }] });
    const r = await syncOnce(m, server);
    expect(r.pushed).toBe(1);
    expect(r.pulled).toBe(0);
    expect(m.state.rows.get('entries/A')!.dirty).toBe(false);
  });

  it('an identical row is not counted and a dirty identical row just gets clean', async () => {
    const w: WireRecord = { store: 'entries', id: 'A', data: rec('A', 5), updatedAt: 5, deleted: false };
    const clean = memoryPort({ rows: [{ store: 'entries', id: 'A', data: rec('A', 5), updatedAt: 5, dirty: false }] });
    expect(await clean.applyRemote([w])).toBe(0);
    const dirty = memoryPort({ rows: [{ store: 'entries', id: 'A', data: rec('A', 5), updatedAt: 5, dirty: true }] });
    expect(await dirty.applyRemote([w])).toBe(0);
    expect(dirty.state.rows.get('entries/A')!.dirty).toBe(false);
    // a real change is still counted
    expect(await clean.applyRemote([{ ...w, data: rec('A', 6), updatedAt: 6 }])).toBe(1);
  });

  it('an identical shop record is not counted and clears shopDirty', async () => {
    const s = { ...settings, sharedUpdatedAt: 7 };
    const echo = shopSettingsWire(s)!;
    const m = memoryPort({ settings: s, shopDirty: true });
    expect(await m.applyRemote([echo])).toBe(0);
    expect(m.state.shopDirty).toBe(false);
    expect(m.state.settings).toEqual(s);
    expect(await m.applyRemote([{ ...echo, data: JSON.stringify({ businessName: 'Yeni' }), updatedAt: 8 }])).toBe(1);
  });
});

describe('loadStable (reload never drops a save made while it reads)', () => {
  it('returns the first read when nothing changed meanwhile', async () => {
    let gen = 0;
    const load = async () => 'snap';
    expect(await loadStable(load, () => gen)).toBe('snap');
  });

  it('reads again when a write happened during the read', async () => {
    let gen = 0;
    let reads = 0;
    const load = async () => {
      reads++;
      if (reads === 1) gen++; // a save landed while the first read ran
      return `snap${reads}`;
    };
    expect(await loadStable(load, () => gen)).toBe('snap2');
    expect(reads).toBe(2);
  });

  it('gives up after 3 reads that all raced a write', async () => {
    let gen = 0;
    let reads = 0;
    const load = async () => {
      reads++;
      gen++;
      return reads;
    };
    expect(await loadStable(load, () => gen)).toBeNull();
    expect(reads).toBe(3);
  });
});
