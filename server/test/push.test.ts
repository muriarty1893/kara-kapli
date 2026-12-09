import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeHandler } from '../src/index';
import { seedDevice, testDeps } from './helpers';

const e = { ...env, MIN_APP_BUILD: '1', GOOGLE_CLIENT_ID: 'test-client-id' };

const put = (bearer: string, body: unknown) =>
  makeHandler(testDeps)(
    new Request('https://x/v1/devices/me/push', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${bearer}`, 'X-App-Build': '1', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    e,
  );

const tokenOf = async (id: string) =>
  (await env.DB.prepare('SELECT push_token FROM devices WHERE id = ?').bind(id).first<{ push_token: string | null }>())?.push_token;

describe('PUT /v1/devices/me/push', () => {
  beforeEach(async () => {
    await env.DB.batch(['devices', 'shops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
    await seedDevice(env, { token: 'tok-1', deviceId: 'd1' });
    await seedDevice(env, { token: 'tok-2', deviceId: 'd2', shopId: 's2', sub: 'g2' });
  });

  it('stores the token', async () => {
    const r = await put('tok-1', { token: 'fcm-a' });
    expect(r.status).toBe(204);
    expect(await tokenOf('d1')).toBe('fcm-a');
  });

  it('clears it with null', async () => {
    await put('tok-1', { token: 'fcm-a' });
    const r = await put('tok-1', { token: null });
    expect(r.status).toBe(204);
    expect(await tokenOf('d1')).toBeNull();
  });

  it('rejects a token over 4096 characters or of the wrong type', async () => {
    const long = await put('tok-1', { token: 'x'.repeat(4097) });
    expect(long.status).toBe(400);
    expect(await long.json()).toEqual({ error: 'bad_request' });
    expect((await put('tok-1', { token: 5 })).status).toBe(400);
    expect((await put('tok-1', {})).status).toBe(400);
    expect((await put('tok-1', { token: 'x'.repeat(4096) })).status).toBe(204);
  });

  it('needs a device token', async () => {
    expect((await put('nope', { token: 'fcm-a' })).status).toBe(401);
  });

  it('moves a token off any other device row', async () => {
    await put('tok-1', { token: 'fcm-x' });
    await put('tok-2', { token: 'fcm-x' });
    expect(await tokenOf('d1')).toBeNull();
    expect(await tokenOf('d2')).toBe('fcm-x');
  });
});
