import { env } from 'cloudflare:workers';
import { exportPKCS8, generateKeyPair } from 'jose';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetFcmCache } from '../src/fcm';
import { makeHandler, type Deps } from '../src/index';
import { seedDevice, testDeps } from './helpers';

const { privateKey } = await generateKeyPair('RS256', { extractable: true });
const SERVICE_ACCOUNT = JSON.stringify({
  project_id: 'p1',
  client_email: 'fcm@p1.iam.gserviceaccount.com',
  private_key: await exportPKCS8(privateKey),
});
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://fcm.googleapis.com/v1/projects/p1/messages:send';

type Call = { url: string; auth: string | null; body: string };
let calls: Call[];
/** Per FCM token: the status and body the send endpoint answers with. Default 200 {}. */
let sendReply: Record<string, { status: number; body: unknown }>;

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const body = typeof init?.body === 'string' ? init.body : '';
  calls.push({ url, auth: new Headers(init?.headers).get('Authorization'), body });
  if (url === TOKEN_URL) return Response.json({ access_token: 'at-1', expires_in: 3600 });
  const token = (JSON.parse(body) as { message: { token: string } }).message.token;
  const r = sendReply[token] ?? { status: 200, body: {} };
  return Response.json(r.body, { status: r.status });
};
const deps: Deps = { ...testDeps, fetch: fakeFetch };

async function push(token: string, records: { id: string; updatedAt: number }[], withSecret = true) {
  const waits: Promise<unknown>[] = [];
  const e = { ...env, MIN_APP_BUILD: '1', GOOGLE_CLIENT_ID: 'x', FCM_SERVICE_ACCOUNT: withSecret ? SERVICE_ACCOUNT : undefined };
  const r = await makeHandler(deps)(
    new Request('https://x/v1/sync/push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'X-App-Build': '1', 'content-type': 'application/json' },
      body: JSON.stringify({
        records: records.map((x) => ({ store: 'entries', id: x.id, data: `{"id":"${x.id}"}`, updatedAt: x.updatedAt, deleted: false })),
      }),
    }),
    e,
    { waitUntil: (p) => void waits.push(p) },
  );
  await Promise.all(waits);
  return r;
}

const sends = () => calls.filter((c) => c.url === SEND_URL);
const sentTokens = () => sends().map((c) => (JSON.parse(c.body) as { message: { token: string } }).message.token).sort();
const pushToken = async (id: string) =>
  (await env.DB.prepare('SELECT push_token FROM devices WHERE id = ?').bind(id).first<{ push_token: string | null }>())?.push_token;

beforeEach(async () => {
  calls = [];
  sendReply = {};
  resetFcmCache();
  await env.DB.batch(['records', 'devices', 'members', 'shops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await seedDevice(env, { token: 'tA', deviceId: 'A' });
  await seedDevice(env, { token: 'tB', deviceId: 'B' });
  await seedDevice(env, { token: 'tC', deviceId: 'C' });
  await seedDevice(env, { token: 'tD', deviceId: 'D', revoked: true });
  await seedDevice(env, { token: 'tE', deviceId: 'E' });
  await seedDevice(env, { token: 'tF', deviceId: 'F', shopId: 'other' });
  const set = env.DB.prepare('UPDATE devices SET push_token = ? WHERE id = ?');
  await env.DB.batch([set.bind('fa', 'A'), set.bind('fb', 'B'), set.bind('fc', 'C'), set.bind('fd', 'D'), set.bind('ff', 'F')]);
});

describe('FCM wake-up after a push', () => {
  it('pings the shop\'s other active phones with a data-only message', async () => {
    const r = await push('tA', [{ id: '1', updatedAt: 100 }]);
    expect(r.status).toBe(200);
    expect(sentTokens()).toEqual(['fb', 'fc']);
    for (const c of sends()) {
      expect(c.auth).toBe('Bearer at-1');
      const token = (JSON.parse(c.body) as { message: { token: string } }).message.token;
      expect(JSON.parse(c.body)).toEqual({
        message: { token, data: { t: 'sync' }, android: { priority: 'HIGH', collapse_key: 'sync', ttl: '600s' } },
      });
    }
  });

  it('sends nothing when no record was accepted', async () => {
    await push('tA', [{ id: '1', updatedAt: 100 }]);
    calls = [];
    const r = await push('tB', [{ id: '1', updatedAt: 50 }]);
    expect(await r.json()).toMatchObject({ accepted: 0 });
    expect(calls).toEqual([]);
  });

  it('reuses the access token across pushes', async () => {
    await push('tA', [{ id: '1', updatedAt: 100 }]);
    await push('tA', [{ id: '2', updatedAt: 100 }]);
    expect(calls.filter((c) => c.url === TOKEN_URL)).toHaveLength(1);
    expect(sends()).toHaveLength(4);
  });

  it('forgets a token FCM calls unregistered or invalid', async () => {
    sendReply.fb = { status: 404, body: { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } } };
    sendReply.fc = { status: 400, body: { error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'INVALID_ARGUMENT' }] } } };
    await push('tA', [{ id: '1', updatedAt: 100 }]);
    expect(await pushToken('B')).toBeNull();
    expect(await pushToken('C')).toBeNull();
    expect(await pushToken('A')).toBe('fa');
  });

  it('keeps tokens and answers the phone when FCM fails', async () => {
    sendReply.fb = { status: 500, body: { error: { status: 'INTERNAL' } } };
    const r = await push('tA', [{ id: '1', updatedAt: 100 }]);
    expect(r.status).toBe(200);
    expect(await pushToken('B')).toBe('fb');
  });

  it('does nothing without the service account secret', async () => {
    await push('tA', [{ id: '1', updatedAt: 100 }], false);
    expect(calls).toEqual([]);
  });
});
