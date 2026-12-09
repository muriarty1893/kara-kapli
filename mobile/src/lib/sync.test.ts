import { describe, expect, it } from 'vitest';
import { chunkForPush, memoryPort, mergeShopSettings, shopSettingsWire, syncOnce, takeRemote, toWire, utf8Length } from './sync';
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
    businessName: 'Eski', textSize: 'normal', theme: 'dark', pinHash: null, pinSalt: null, lastBackupAt: null, onboarded: true,
    shop: { name: 'Dükkan' }, productGroups: ['a'],
  } as unknown as Settings;

  it('is not sent until sharedUpdatedAt is set', () => {
    expect(shopSettingsWire(base)).toBeNull();
    const w = shopSettingsWire({ ...base, sharedUpdatedAt: 4 });
    expect(w?.store).toBe('shop');
    expect(w?.id).toBe('settings');
    expect(w?.updatedAt).toBe(4);
    expect(JSON.parse(w!.data).businessName).toBe('Eski');
    expect(JSON.parse(w!.data).theme).toBeUndefined();
  });

  it('merges only shared keys', () => {
    const local = { ...base, sharedUpdatedAt: 1 };
    const remote: WireRecord = { store: 'shop', id: 'settings', data: JSON.stringify({ businessName: 'Yeni', theme: 'light', productGroups: ['b'] }), updatedAt: 2, deleted: false };
    const m = mergeShopSettings(local, remote)!;
    expect(m.businessName).toBe('Yeni');
    expect(m.productGroups).toEqual(['b']);
    expect(m.shop).toEqual({ name: 'Dükkan' });
    expect(m.theme).toBe('dark');
    expect(m.sharedUpdatedAt).toBe(2);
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
    const shop: WireRecord = { store: 'shop', id: 'settings', data: JSON.stringify({ businessName: 'Yeni', productGroups: ['b'], theme: 'light' }), updatedAt: 5, deleted: false };
    expect(await m.applyRemote([shop])).toBe(1);
    expect(m.state.settings?.businessName).toBe('Yeni');
    expect(m.state.settings?.productGroups).toEqual(['b']);
    expect(m.state.settings?.theme).toBe('dark');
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
