import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeHandler, type Deps } from '../src/index';
import { googleToken, TEST_NOW, testDeps } from './helpers';

const e = { ...env, MIN_APP_BUILD: '1', GOOGLE_CLIENT_ID: 'test-client-id' };

const call = (
  method: string,
  path: string,
  bearer: string,
  body?: unknown,
  deps: Deps = testDeps,
) =>
  makeHandler(deps)(
    new Request(`https://x${path}`, {
      method,
      headers: { Authorization: `Bearer ${bearer}`, 'X-App-Build': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    e,
  );

type Created = { shopId: string; deviceId: string; token: string };

async function createShop(sub = 'g1', label = 'Tel 1'): Promise<Created> {
  const r = await call('POST', '/v1/shops', await googleToken({ sub, name: `N-${sub}`, email: `${sub}@x.y` }), { label });
  expect(r.status).toBe(201);
  return r.json();
}

async function invite(token: string, deps: Deps = testDeps): Promise<string> {
  const r = await call('POST', '/v1/invites', token, undefined, deps);
  expect(r.status).toBe(201);
  return ((await r.json()) as { code: string }).code;
}

const join = async (sub: string, code: string, label = 'Tel 2', deps: Deps = testDeps) =>
  call('POST', '/v1/join', await googleToken({ sub, name: `N-${sub}`, email: `${sub}@x.y` }), { code, label }, deps);

const devices = async (token: string) =>
  (await (await call('GET', '/v1/devices', token)).json()) as {
    devices: { id: string; label: string; name: string; email: string; lastSeen: number; self: boolean }[];
  };

beforeEach(async () => {
  await env.DB.batch(
    ['join_attempts', 'records', 'invites', 'devices', 'members', 'shops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
});

describe('shops', () => {
  it('create shop returns a working token', async () => {
    const c = await createShop();
    const { devices: list } = await devices(c.token);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: c.deviceId, label: 'Tel 1', name: 'N-g1', email: 'g1@x.y', self: true });
  });

  it('bad Google token cannot create a shop', async () => {
    const r = await call('POST', '/v1/shops', 'garbage', { label: 'x' });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: 'unauthorized' });
  });

  it('a Google account already in a shop cannot create another by accident', async () => {
    const a = await createShop('g1');
    const r = await call('POST', '/v1/shops', await googleToken({ sub: 'g1', name: 'N-g1', email: 'g1@x.y' }), { label: 'Tel 2' });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({
      error: 'already_member',
      shops: [{ id: a.shopId, createdAt: TEST_NOW, devices: 1 }],
    });
    const n = await env.DB.prepare('SELECT count(*) AS n FROM shops').first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('oversize label is trimmed to 60 characters', async () => {
    const c = await createShop('g1', '  ' + 'a'.repeat(100));
    const { devices: list } = await devices(c.token);
    expect(list[0]!.label).toBe('a'.repeat(60));
    const c2 = await createShop('g2', 'b'.repeat(100));
    expect((await devices(c2.token)).devices[0]!.label).toBe('b'.repeat(60));
  });
});

describe('invites and join', () => {
  it('invite then join adds a second device', async () => {
    const a = await createShop();
    const code = await invite(a.token);
    const r = await join('g2', code);
    expect(r.status).toBe(201);
    const b = (await r.json()) as Created;
    expect(b.shopId).toBe(a.shopId);
    const { devices: list } = await devices(b.token);
    expect(list).toHaveLength(2);
    expect(list.filter((d) => d.self).map((d) => d.id)).toEqual([b.deviceId]);
    expect(list.map((d) => d.name).sort()).toEqual(['N-g1', 'N-g2']);
  });

  it('a member joining again just gets a new device', async () => {
    const a = await createShop();
    const r = await join('g1', await invite(a.token));
    expect(r.status).toBe(201);
    expect((await devices(a.token)).devices).toHaveLength(2);
    const m = await env.DB.prepare('SELECT count(*) AS n FROM members WHERE shop_id = ?').bind(a.shopId).first<{ n: number }>();
    expect(m!.n).toBe(1);
  });

  it('invite is single use', async () => {
    const a = await createShop();
    const code = await invite(a.token);
    expect((await join('g2', code)).status).toBe(201);
    const r = await join('g3', code);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'invite_invalid' });
  });

  it('invite expires after 10 minutes', async () => {
    const a = await createShop();
    const code = await invite(a.token);
    const later: Deps = { ...testDeps, now: () => TEST_NOW + 600_001 };
    const r = await join('g2', code, 'x', later);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'invite_invalid' });
  });

  it('invite is still valid just inside 10 minutes', async () => {
    const a = await createShop();
    const code = await invite(a.token);
    const later: Deps = { ...testDeps, now: () => TEST_NOW + 599_000 };
    expect((await join('g2', code, 'x', later)).status).toBe(201);
  });

  it('join is rate limited', async () => {
    for (let i = 0; i < 10; i++) expect((await join('g2', `bad${i}`)).status).toBe(404);
    const r = await join('g2', 'bad10');
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: 'rate_limited' });
    // other accounts are unaffected; an hour later the account is free again
    expect((await join('g3', 'bad')).status).toBe(404);
    const later: Deps = { ...testDeps, now: () => TEST_NOW + 3_600_001 };
    expect((await join('g2', 'bad', 'x', later)).status).toBe(404);
  });

  it('join with a bad Google token is 401', async () => {
    const r = await call('POST', '/v1/join', 'garbage', { code: 'x', label: 'y' });
    expect(r.status).toBe(401);
  });
});

describe('devices', () => {
  it('removed device gets 401', async () => {
    const a = await createShop();
    const b = (await (await join('g2', await invite(a.token))).json()) as Created;
    const r = await call('DELETE', `/v1/devices/${b.deviceId}`, a.token);
    expect(r.status).toBe(204);
    expect((await call('GET', '/v1/devices', b.token)).status).toBe(401);
    expect((await devices(a.token)).devices).toHaveLength(1);
  });

  it('cannot remove a device of another shop', async () => {
    const a = await createShop('g1');
    const b = await createShop('g2');
    const r = await call('DELETE', `/v1/devices/${b.deviceId}`, a.token);
    expect(r.status).toBe(404);
    expect((await call('GET', '/v1/devices', b.token)).status).toBe(200);
  });

  it('unknown device id is 404', async () => {
    const a = await createShop();
    expect((await call('DELETE', '/v1/devices/nope', a.token)).status).toBe(404);
  });

  it('invites need a device token', async () => {
    expect((await call('POST', '/v1/invites', 'nope')).status).toBe(401);
  });
});

describe('delete shop', () => {
  it('delete shop removes everything', async () => {
    const a = await createShop();
    const b = (await (await join('g2', await invite(a.token))).json()) as Created;
    await invite(a.token);
    await env.DB.prepare("INSERT INTO records (shop_id, store, id, data, updated_at, deleted, seq) VALUES (?, 'entries', 'r1', '{}', 1, 0, 1)")
      .bind(a.shopId)
      .run();
    const r = await call('DELETE', '/v1/shop', a.token);
    expect(r.status).toBe(204);
    expect((await call('GET', '/v1/devices', a.token)).status).toBe(401);
    expect((await call('GET', '/v1/devices', b.token)).status).toBe(401);
    for (const t of ['records', 'members', 'devices', 'invites']) {
      const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${t} WHERE shop_id = ?`).bind(a.shopId).first<{ n: number }>();
      expect(row!.n, t).toBe(0);
    }
  });

  it('delete shop leaves other shops alone', async () => {
    const a = await createShop('g1');
    const b = await createShop('g2');
    await call('DELETE', '/v1/shop', a.token);
    expect((await call('GET', '/v1/devices', b.token)).status).toBe(200);
  });
});

const recover = async (sub: string, body: Record<string, unknown> = { label: 'Yeni tel' }) =>
  call('POST', '/v1/recover', await googleToken({ sub, name: `N-${sub}`, email: `${sub}@x.y` }), body);

describe('recover', () => {
  it('no membership is 404', async () => {
    await createShop('g1');
    const r = await recover('g9');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'not_found' });
  });

  it('one shop: a member gets a new working device', async () => {
    const a = await createShop('g1');
    const r = await recover('g1');
    expect(r.status).toBe(201);
    const b = (await r.json()) as Created;
    expect(b.shopId).toBe(a.shopId);
    expect(b.deviceId).not.toBe(a.deviceId);
    const { devices: list } = await devices(b.token);
    expect(list).toHaveLength(2);
    expect(list.find((d) => d.self)).toMatchObject({ id: b.deviceId, label: 'Yeni tel', name: 'N-g1' });
  });

  it('removing another account\'s last phone locks it out of recover', async () => {
    const a = await createShop('g1');
    const b = (await (await join('g2', await invite(a.token))).json()) as Created;
    expect((await call('DELETE', `/v1/devices/${b.deviceId}`, a.token)).status).toBe(204);
    const r = await recover('g2');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'not_found' });
    expect((await recover('g2', { label: 'x', shopId: a.shopId })).status).toBe(404);
    // the owner is untouched
    expect((await recover('g1')).status).toBe(201);
  });

  it('removing another account\'s phone while it has another active phone keeps membership', async () => {
    const a = await createShop('g1');
    const b1 = (await (await join('g2', await invite(a.token), 'B1')).json()) as Created;
    expect((await join('g2', await invite(a.token), 'B2')).status).toBe(201);
    expect((await call('DELETE', `/v1/devices/${b1.deviceId}`, a.token)).status).toBe(204);
    const r = await recover('g2');
    expect(r.status).toBe(201);
    expect(((await r.json()) as Created).shopId).toBe(a.shopId);
  });

  it('removing your own phone keeps you able to recover', async () => {
    const a = await createShop('g1');
    const b = (await (await join('g2', await invite(a.token))).json()) as Created;
    expect((await call('DELETE', `/v1/devices/${b.deviceId}`, b.token)).status).toBe(204);
    const r = await recover('g2');
    expect(r.status).toBe(201);
    expect(((await r.json()) as Created).shopId).toBe(a.shopId);
  });

  it('a locked-out account can come back only through a fresh invite', async () => {
    const a = await createShop('g1');
    const b = (await (await join('g2', await invite(a.token))).json()) as Created;
    await call('DELETE', `/v1/devices/${b.deviceId}`, a.token);
    expect((await recover('g2')).status).toBe(404);
    const back = await join('g2', await invite(a.token));
    expect(back.status).toBe(201);
    expect((await recover('g2')).status).toBe(201);
    const { devices: list } = await devices(a.token);
    expect(list.find((d) => d.label === 'Tel 2')).toMatchObject({ name: 'N-g2', email: 'g2@x.y' });
  });

  it('works after every device of the shop was removed (own removals)', async () => {
    const a = await createShop('g1');
    expect((await call('DELETE', `/v1/devices/${a.deviceId}`, a.token)).status).toBe(204);
    const r = await recover('g1');
    expect(r.status).toBe(201);
    const b = (await r.json()) as Created;
    expect(b.shopId).toBe(a.shopId);
    expect((await devices(b.token)).devices).toHaveLength(1);
  });

  it('a member of shop A cannot recover into shop B', async () => {
    await createShop('g1');
    const b = await createShop('g2');
    const r = await recover('g1', { label: 'x', shopId: b.shopId });
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'not_found' });
    expect((await devices(b.token)).devices).toHaveLength(1);
  });

  it('a deleted shop cannot be recovered', async () => {
    const a = await createShop('g1');
    expect((await call('DELETE', '/v1/shop', a.token)).status).toBe(204);
    expect((await recover('g1')).status).toBe(404);
    expect((await recover('g1', { label: 'x', shopId: a.shopId })).status).toBe(404);
  });

  it('two shops: 409 with the list, then success with shopId', async () => {
    const a = await createShop('g1');
    const later: Deps = { ...testDeps, now: () => TEST_NOW + 5_000 };
    const other = await createShop('g2');
    const r2 = await join('g1', await invite(other.token), 'Tel 2', later);
    expect(r2.status).toBe(201);
    const r = await recover('g1');
    expect(r.status).toBe(409);
    const body = (await r.json()) as { error: string; shops: { id: string; createdAt: number; devices: number }[] };
    expect(body.error).toBe('choose_shop');
    expect(body.shops.map((s) => s.id).sort()).toEqual([a.shopId, other.shopId].sort());
    expect(body.shops.find((s) => s.id === other.shopId)).toEqual({ id: other.shopId, createdAt: TEST_NOW, devices: 2 });
    expect(body.shops.find((s) => s.id === a.shopId)).toEqual({ id: a.shopId, createdAt: TEST_NOW, devices: 1 });
    const ok = await recover('g1', { label: 'x', shopId: a.shopId });
    expect(ok.status).toBe(201);
    const got = (await ok.json()) as Created;
    expect(got.shopId).toBe(a.shopId);
    expect((await devices(got.token)).devices).toHaveLength(2);
  });

  it('bad Google token is 401, missing label is 400', async () => {
    await createShop('g1');
    expect((await call('POST', '/v1/recover', 'garbage', { label: 'x' })).status).toBe(401);
    expect((await recover('g1', {})).status).toBe(400);
    expect((await recover('g1', { label: 'x', shopId: 5 })).status).toBe(400);
  });
});

describe('router', () => {
  it('a throwing handler gives JSON 500', async () => {
    const bad = { ...e, DB: undefined as unknown as D1Database };
    const r = await makeHandler(testDeps)(
      new Request('https://x/v1/devices', { headers: { Authorization: 'Bearer x', 'X-App-Build': '1' } }),
      bad,
    );
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'server_error' });
  });

  it('a throwing handler is logged without the token', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const bad = { ...e, DB: undefined as unknown as D1Database };
      await makeHandler(testDeps)(
        new Request('https://x/v1/devices', { headers: { Authorization: 'Bearer secret-tok', 'X-App-Build': '1' } }),
        bad,
      );
      expect(spy).toHaveBeenCalled();
      const logged = spy.mock.calls.flat().map((x) => String(x instanceof Error ? x.stack ?? x.message : x)).join(' ');
      expect(logged).toContain('GET /v1/devices');
      expect(logged).not.toContain('secret-tok');
    } finally {
      spy.mockRestore();
    }
  });
});
