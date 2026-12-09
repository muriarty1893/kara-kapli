import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { authDevice, verifyGoogleToken } from '../src/auth';
import { makeHandler } from '../src/index';
import { googleToken, seedDevice, TEST_AUD, testDeps } from './helpers';

const now = 1_800_000_000_000;

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM devices'), env.DB.prepare('DELETE FROM shops')]);
});

describe('verifyGoogleToken', () => {
  it('accepts a valid Google token', async () => {
    const u = await verifyGoogleToken(await googleToken(), TEST_AUD, testDeps.jwks);
    expect(u).toEqual({ sub: 'g1', email: 'a@b.c', name: 'Ali' });
  });
  it('accepts the bare accounts.google.com issuer', async () => {
    const t = await googleToken({ iss: 'accounts.google.com' });
    expect(await verifyGoogleToken(t, TEST_AUD, testDeps.jwks)).not.toBeNull();
  });
  it('rejects wrong audience', async () => {
    expect(await verifyGoogleToken(await googleToken({ aud: 'other' }), TEST_AUD, testDeps.jwks)).toBeNull();
  });
  it('rejects expired', async () => {
    const t = await googleToken({ exp: Math.floor(Date.now() / 1000) - 3600 });
    expect(await verifyGoogleToken(t, TEST_AUD, testDeps.jwks)).toBeNull();
  });
  it('rejects wrong issuer', async () => {
    const t = await googleToken({ iss: 'https://evil.example' });
    expect(await verifyGoogleToken(t, TEST_AUD, testDeps.jwks)).toBeNull();
  });
  it('rejects garbage', async () => {
    expect(await verifyGoogleToken('not-a-jwt', TEST_AUD, testDeps.jwks)).toBeNull();
  });
});

describe('authDevice', () => {
  const req = (auth?: string) =>
    new Request('https://x/v1/sync', { headers: auth ? { Authorization: auth } : {} });

  it('rejects unknown, revoked and missing tokens', async () => {
    await seedDevice(env, { token: 'dead', revoked: true });
    expect(await authDevice(req('Bearer nope'), env, now)).toBeNull();
    expect(await authDevice(req('Bearer dead'), env, now)).toBeNull();
    expect(await authDevice(req(), env, now)).toBeNull();
  });
  it('accepts a live token and updates last_seen', async () => {
    await seedDevice(env, { token: 'tok' });
    expect(await authDevice(req('Bearer tok'), env, now)).toEqual({ deviceId: 'd1', shopId: 's1', sub: 'g1' });
    const row = await env.DB.prepare('SELECT last_seen FROM devices WHERE id = ?').bind('d1').first<{ last_seen: number }>();
    expect(row!.last_seen).toBe(now);
  });
  it('throttles last_seen writes to once per 10 minutes', async () => {
    await seedDevice(env, { token: 'tok' });
    const seen = async () =>
      (await env.DB.prepare('SELECT last_seen FROM devices WHERE id = ?').bind('d1').first<{ last_seen: number }>())!.last_seen;
    await authDevice(req('Bearer tok'), env, now);
    await authDevice(req('Bearer tok'), env, now + 599_000);
    expect(await seen()).toBe(now);
    await authDevice(req('Bearer tok'), env, now + 601_000);
    expect(await seen()).toBe(now + 601_000);
  });
});

describe('router', () => {
  const handle = makeHandler(testDeps);
  const e = { ...env, MIN_APP_BUILD: '15' };
  const call = (build?: string) =>
    handle(new Request('https://x/v1/anything', { headers: build ? { 'X-App-Build': build } : {} }), e);

  it('old app build gets 426', async () => {
    const r = await call('14');
    expect(r.status).toBe(426);
    expect(await r.json()).toEqual({ error: 'update_required' });
  });
  it('missing build header counts as 0', async () => {
    expect((await call()).status).toBe(426);
  });
  it('unknown route gives 404 not_found', async () => {
    const r = await call('15');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'not_found' });
  });
});
