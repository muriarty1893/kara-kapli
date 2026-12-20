import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeHandler } from '../src/index';
import { seedDevice, TEST_NOW, testDeps } from './helpers';

const e = { ...env, MIN_APP_BUILD: '1', GOOGLE_CLIENT_ID: 'test-client-id' };

const call = (method: string, path: string, token: string, body?: unknown) =>
  makeHandler(testDeps)(
    new Request(`https://x${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'X-App-Build': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
    e,
  );

type Rec = { store: string; id: string; data: string; updatedAt: number; deleted: boolean };
type Pulled = Rec & { seq: number };

const rec = (id: string, over: Partial<Rec> = {}): Rec => ({
  store: 'entries',
  id,
  data: `{"id":"${id}"}`,
  updatedAt: 100,
  deleted: false,
  ...over,
});

const push = async (token: string, records: Rec[]) => {
  const r = await call('POST', '/v1/sync/push', token, { records });
  return { status: r.status, body: (await r.json()) as { accepted: number; rejected: { store: string; id: string; reason: string }[] } };
};
const pull = async (token: string, since = 0) => {
  const r = await call('GET', `/v1/sync/pull?since=${since}`, token);
  expect(r.status).toBe(200);
  return (await r.json()) as { records: Pulled[]; cursor: number; more: boolean };
};

beforeEach(async () => {
  await env.DB.batch(
    ['join_attempts', 'records', 'invites', 'devices', 'members', 'shops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  await seedDevice(e, { token: 'tokA', shopId: 'A', deviceId: 'dA' });
  await seedDevice(e, { token: 'tokB', shopId: 'B', deviceId: 'dB' });
});

describe('sync', () => {
  it('push then pull round-trips records', async () => {
    const p = await push('tokA', [rec('1'), rec('2', { deleted: false }), rec('3', { store: 'parties' })]);
    expect(p.body).toEqual({ accepted: 3, rejected: [] });
    const r = await pull('tokA');
    expect(r.records).toHaveLength(3);
    const seqs = r.records.map((x) => x.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(new Set(seqs).size).toBe(3);
    expect(r.cursor).toBe(seqs[2]);
    expect(r.more).toBe(false);
    expect(r.records[0]).toMatchObject({ store: 'entries', id: '1', data: '{"id":"1"}', updatedAt: 100, deleted: false });
    expect(r.records[2]!.store).toBe('parties');
  });

  it('older push does not overwrite newer', async () => {
    await push('tokA', [rec('1', { updatedAt: 200, data: '{"v":200}' })]);
    const p = await push('tokA', [rec('1', { updatedAt: 100, data: '{"v":100}' })]);
    expect(p.body.accepted).toBe(0);
    const r = await pull('tokA');
    expect(r.records).toHaveLength(1);
    expect(r.records[0]).toMatchObject({ updatedAt: 200, data: '{"v":200}' });
  });

  it('tie keeps the server copy', async () => {
    await push('tokA', [rec('1', { data: '{"v":"first"}' })]);
    const p = await push('tokA', [rec('1', { data: '{"v":"second"}' })]);
    expect(p.body.accepted).toBe(0);
    expect((await pull('tokA')).records[0]!.data).toBe('{"v":"first"}');
  });

  it('newer push overwrites and moves seq forward', async () => {
    await push('tokA', [rec('1', { updatedAt: 100 })]);
    const before = (await pull('tokA')).records[0]!.seq;
    const p = await push('tokA', [rec('1', { updatedAt: 300, data: '{"v":3}' })]);
    expect(p.body.accepted).toBe(1);
    const r = await pull('tokA', before);
    expect(r.records).toHaveLength(1);
    expect(r.records[0]).toMatchObject({ updatedAt: 300, data: '{"v":3}' });
  });

  it('future updatedAt is clamped', async () => {
    await push('tokA', [rec('1', { updatedAt: TEST_NOW + 365 * 86_400_000 })]);
    expect((await pull('tokA')).records[0]!.updatedAt).toBe(TEST_NOW + 300_000);
  });

  it('oversize record rejected', async () => {
    const big = rec('big', { data: 'x'.repeat(1_000_001) });
    const p = await push('tokA', [rec('1'), big, rec('2')]);
    expect(p.status).toBe(200);
    expect(p.body.accepted).toBe(2);
    expect(p.body.rejected).toEqual([{ store: 'entries', id: 'big', reason: 'too_large' }]);
    expect((await pull('tokA')).records).toHaveLength(2);
  });

  it('record size is measured in UTF-8 bytes', async () => {
    const p = await push('tokA', [rec('t', { data: 'ş'.repeat(500_001) })]);
    expect(p.body.rejected).toEqual([{ store: 'entries', id: 't', reason: 'too_large' }]);
  });

  it('unknown store rejected', async () => {
    const p = await push('tokA', [rec('1', { store: 'nope' }), rec('2')]);
    expect(p.body.accepted).toBe(1);
    expect(p.body.rejected).toEqual([{ store: 'nope', id: '1', reason: 'bad_store' }]);
  });

  it('body over 200 records or 1.5 MB gives 413', async () => {
    const many = Array.from({ length: 201 }, (_, i) => rec(String(i)));
    const a = await push('tokA', many);
    expect(a.status).toBe(413);
    expect(a.body).toEqual({ error: 'too_large' } as never);
    const b = await call('POST', '/v1/sync/push', 'tokA', 'x'.repeat(1_500_001));
    expect(b.status).toBe(413);
  });

  it('malformed body gives 400', async () => {
    expect((await call('POST', '/v1/sync/push', 'tokA', '{nope')).status).toBe(400);
    expect((await call('POST', '/v1/sync/push', 'tokA', { records: [{ store: 'entries' }] })).status).toBe(400);
  });

  it('requires a device token', async () => {
    expect((await call('GET', '/v1/sync/pull?since=0', 'wrong')).status).toBe(401);
    expect((await call('POST', '/v1/sync/push', 'wrong', { records: [] })).status).toBe(401);
  });

  it('shops are isolated', async () => {
    await push('tokA', [rec('1', { data: '{"o":"A"}', updatedAt: 100 })]);
    await push('tokB', [rec('1', { data: '{"o":"B"}', updatedAt: 500 })]);
    const a = await pull('tokA');
    expect(a.records).toHaveLength(1);
    expect(a.records[0]!.data).toBe('{"o":"A"}');
    await push('tokA', [rec('1', { data: '{"o":"A2"}', updatedAt: 900 })]);
    const b = await pull('tokB');
    expect(b.records).toHaveLength(1);
    expect(b.records[0]).toMatchObject({ data: '{"o":"B"}', updatedAt: 500 });
  });

  it('pull pages at 200', async () => {
    const all = Array.from({ length: 250 }, (_, i) => rec(`r${i}`));
    await push('tokA', all.slice(0, 125));
    await push('tokA', all.slice(125));
    const p1 = await pull('tokA');
    expect(p1.records).toHaveLength(200);
    expect(p1.more).toBe(true);
    expect(p1.cursor).toBe(p1.records[199]!.seq);
    const p2 = await pull('tokA', p1.cursor);
    expect(p2.records).toHaveLength(50);
    expect(p2.more).toBe(false);
  });

  it('pull after cursor returns only newer changes', async () => {
    await push('tokA', [rec('1'), rec('2')]);
    const first = await pull('tokA');
    await push('tokA', [rec('3')]);
    const r = await pull('tokA', first.cursor);
    expect(r.records.map((x) => x.id)).toEqual(['3']);
    const none = await pull('tokA', r.cursor);
    expect(none.records).toEqual([]);
    expect(none.cursor).toBe(r.cursor);
    expect(none.more).toBe(false);
  });

  it('deleted flag round-trips', async () => {
    await push('tokA', [rec('1', { deleted: true }), rec('2', { deleted: false })]);
    const r = await pull('tokA');
    expect(r.records.map((x) => x.deleted)).toEqual([true, false]);
  });

  it('empty push is fine', async () => {
    expect((await push('tokA', [])).body).toEqual({ accepted: 0, rejected: [] });
  });

  it('shared settings merge different keys from concurrent phones', async () => {
    const settings = (data: Record<string, unknown>, updatedAt: number): Rec => ({
      store: 'shop',
      id: 'settings',
      data: JSON.stringify({ ...data, _stamps: data._stamps }),
      updatedAt,
      deleted: false,
    });
    await push('tokA', [
      settings({ businessName: 'Eski', theme: 'sistem', _stamps: { businessName: 50, theme: 50 } }, 50),
    ]);
    const a = await push('tokA', [
      settings({ businessName: 'Eski', theme: 'koyu', _stamps: { businessName: 50, theme: 200 } }, 200),
    ]);
    expect(a.body.accepted).toBe(1);
    await seedDevice(e, { token: 'tokA2', shopId: 'A', deviceId: 'dA2' });
    // B edited only the name, offline, with an older overall timestamp.
    const b = await push('tokA2', [
      settings({ businessName: 'Yeni', theme: 'sistem', _stamps: { businessName: 100, theme: 50 } }, 100),
    ]);
    expect(b.body.accepted).toBe(1);
    const r = await pull('tokA');
    const row = r.records.find((x) => x.store === 'shop' && x.id === 'settings')!;
    const data = JSON.parse(row.data);
    expect(data.businessName).toBe('Yeni');
    expect(data.theme).toBe('koyu');
    expect(data._stamps).toEqual({ businessName: 100, theme: 200 });
    expect(row.updatedAt).toBe(201); // forced past A's row so every phone pulls the merged record
  });

  it('shared settings keep existing keys missing from an older client push', async () => {
    const put = (data: Record<string, unknown>, updatedAt: number) =>
      push('tokA', [{ store: 'shop', id: 'settings', data: JSON.stringify(data), updatedAt, deleted: false }]);
    await put({ businessName: 'Eski', theme: 'koyu', _stamps: { businessName: 100, theme: 150 } }, 150);
    const p = await put({ businessName: 'Yeni' }, 200); // old app: no _stamps and no theme
    expect(p.body.accepted).toBe(1);
    const row = (await pull('tokA')).records.find((x) => x.store === 'shop' && x.id === 'settings')!;
    const data = JSON.parse(row.data);
    expect(data.businessName).toBe('Yeni');
    expect(data.theme).toBe('koyu');
  });

  it('shared settings do not let a stale key overwrite a newer one', async () => {
    const put = (data: Record<string, unknown>, updatedAt: number) =>
      push('tokA', [{ store: 'shop', id: 'settings', data: JSON.stringify(data), updatedAt, deleted: false }]);
    await put({ businessName: 'Yeni', _stamps: { businessName: 200 } }, 200);
    const p = await put({ businessName: 'Eski', _stamps: { businessName: 100 } }, 100);
    expect(p.body.accepted).toBe(0);
    const row = (await pull('tokA')).records.find((x) => x.store === 'shop' && x.id === 'settings')!;
    expect(JSON.parse(row.data).businessName).toBe('Yeni');
  });
});

describe('storage quota', () => {
  const bytes = async (shop: string) =>
    (await env.DB.prepare('SELECT bytes FROM shops WHERE id = ?').bind(shop).first<{ bytes: number }>())!.bytes;

  it('tracks stored bytes: new rows add, replacements swap, refused rows do not count', async () => {
    await push('tokA', [rec('1', { data: 'aaaa', updatedAt: 100 }), rec('2', { data: 'çç', updatedAt: 100 })]);
    expect(await bytes('A')).toBe(4 + 4); // 'ç' is two UTF-8 bytes
    await push('tokA', [rec('1', { data: 'aaaaaaaaaa', updatedAt: 200 })]);
    expect(await bytes('A')).toBe(10 + 4);
    await push('tokA', [rec('1', { data: 'x'.repeat(50), updatedAt: 150 })]); // older: refused
    expect(await bytes('A')).toBe(14);
    expect(await bytes('B')).toBe(0);
  });

  it('push past 50,000,000 bytes is refused with 413 quota and stores nothing', async () => {
    await env.DB.prepare('UPDATE shops SET bytes = ? WHERE id = ?').bind(50_000_000 - 10, 'A').run();
    const r = await call('POST', '/v1/sync/push', 'tokA', { records: [rec('1', { data: 'x'.repeat(11) })] });
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: 'quota' });
    expect((await pull('tokA')).records).toHaveLength(0);
    expect(await bytes('A')).toBe(50_000_000 - 10);
    // exactly at the limit is still fine
    const ok = await push('tokA', [rec('1', { data: 'x'.repeat(10) })]);
    expect(ok.status).toBe(200);
    expect(ok.body.accepted).toBe(1);
    expect(await bytes('A')).toBe(50_000_000);
  });

  it('a shop at its quota can still shrink a record', async () => {
    await push('tokA', [rec('1', { data: 'x'.repeat(100), updatedAt: 100 })]);
    await env.DB.prepare('UPDATE shops SET bytes = ? WHERE id = ?').bind(50_000_000, 'A').run();
    const r = await push('tokA', [rec('1', { data: 'x', updatedAt: 200, deleted: true })]);
    expect(r.status).toBe(200);
    expect(await bytes('A')).toBe(50_000_000 - 99);
  });
});
