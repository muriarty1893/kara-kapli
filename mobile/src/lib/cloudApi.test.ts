import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloudError, createCloudApi } from './cloudApi';

const make = (fetchImpl: (url: string, init: RequestInit) => Promise<Response>, token: string | null = 'tok') =>
  createCloudApi({ baseUrl: 'https://x.test', appBuild: 42, fetch: fetchImpl as unknown as typeof fetch, deviceToken: async () => token });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('cloudApi', () => {
  it('sends device token and app build', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const api = make(async (url, init) => {
      seen = { url, init };
      return json(200, { accepted: 1, rejected: [] });
    });
    await api.push([{ store: 'entries', id: 'a', data: '{}', updatedAt: 1, deleted: false }]);
    const h = seen!.init.headers as Record<string, string>;
    expect(seen!.url).toBe('https://x.test/v1/sync/push');
    expect(h.Authorization).toBe('Bearer tok');
    expect(h['X-App-Build']).toBe('42');
    expect(seen!.init.method).toBe('POST');
  });

  it('setPushToken PUTs the FCM token with the device token', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const api = make(async (url, init) => {
      seen = { url, init };
      return new Response(null, { status: 204 });
    });
    await api.setPushToken('t');
    expect(seen!.url).toBe('https://x.test/v1/devices/me/push');
    expect(seen!.init.method).toBe('PUT');
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(seen!.init.body as string)).toEqual({ token: 't' });
  });

  it('pull puts since in the query', async () => {
    let url = '';
    const api = make(async (u) => {
      url = u;
      return json(200, { records: [], cursor: 7, more: false });
    });
    expect((await api.pull(7)).cursor).toBe(7);
    expect(url).toBe('https://x.test/v1/sync/pull?since=7');
  });

  it('createShop sends the Google token, not the device token', async () => {
    let init: RequestInit = {};
    const api = make(async (_u, i) => {
      init = i;
      return json(201, { shopId: 's', deviceId: 'd', token: 't' });
    });
    expect((await api.createShop('gid', 'Telefon')).token).toBe('t');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer gid');
    expect(JSON.parse(init.body as string)).toEqual({ label: 'Telefon' });
  });

  it('maps update_required to CloudError', async () => {
    const api = make(async () => json(426, { error: 'update_required' }));
    await expect(api.pull(0)).rejects.toMatchObject({ status: 426, code: 'update_required' });
    await expect(api.pull(0)).rejects.toBeInstanceOf(CloudError);
  });

  it('passes unknown codes through and maps non-JSON bodies to http_<status>', async () => {
    await expect(make(async () => json(500, { error: 'server_error' })).pull(0)).rejects.toMatchObject({ status: 500, code: 'server_error' });
    await expect(make(async () => new Response('<html>', { status: 502 })).pull(0)).rejects.toMatchObject({ status: 502, code: 'http_502' });
  });

  it('a rejected fetch becomes offline', async () => {
    const api = make(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(api.pull(0)).rejects.toMatchObject({ status: 0, code: 'offline' });
  });

  it('no device token is unauthorized without a request', async () => {
    let called = false;
    const api = make(async () => {
      called = true;
      return json(200, {});
    }, null);
    await expect(api.pull(0)).rejects.toMatchObject({ code: 'unauthorized' });
    expect(called).toBe(false);
  });

  it('delete endpoints accept 204', async () => {
    const urls: string[] = [];
    const api = make(async (u, i) => {
      urls.push(`${i.method} ${u}`);
      return new Response(null, { status: 204 });
    });
    await api.removeDevice('d1');
    await api.deleteShop();
    expect(urls).toEqual(['DELETE https://x.test/v1/devices/d1', 'DELETE https://x.test/v1/shop']);
  });

  it('recover sends the Google token with label and optional shopId', async () => {
    const seen: { auth: string; body: unknown; url: string }[] = [];
    const api = make(async (u, i) => {
      seen.push({ url: u, auth: (i.headers as Record<string, string>).Authorization!, body: JSON.parse(i.body as string) });
      return json(201, { shopId: 's', deviceId: 'd', token: 't' });
    });
    expect(await api.recover('gid', 'Tel')).toEqual({ shopId: 's', deviceId: 'd', token: 't' });
    await api.recover('gid', 'Tel', 's2');
    expect(seen).toEqual([
      { url: 'https://x.test/v1/recover', auth: 'Bearer gid', body: { label: 'Tel' } },
      { url: 'https://x.test/v1/recover', auth: 'Bearer gid', body: { label: 'Tel', shopId: 's2' } },
    ]);
  });

  it('recover choose_shop carries the shop list', async () => {
    const shops = [{ id: 'a', createdAt: 1, devices: 2 }];
    const api = make(async () => json(409, { error: 'choose_shop', shops }));
    await expect(api.recover('gid', 'Tel')).rejects.toMatchObject({ status: 409, code: 'choose_shop', body: { shops } });
  });
});

describe('cloudApi timeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a stalled request gives up after 30 s as offline and aborts the fetch', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const api = make((_u, i) => {
      signal = i.signal ?? undefined;
      return new Promise<Response>(() => {}); // never settles, ignores the signal
    });
    let settled = false;
    const p = api.pull(0).finally(() => {
      settled = true;
    });
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).rejects.toMatchObject({ status: 0, code: 'offline' });
    expect(signal?.aborted).toBe(true);
  });

  it('a body that never finishes also times out', async () => {
    vi.useFakeTimers();
    const api = make(async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) }) as unknown as Response);
    const p = api.pull(0);
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(p).rejects.toMatchObject({ status: 0, code: 'offline' });
  });

  it('a finished request leaves no timer behind', async () => {
    vi.useFakeTimers();
    const api = make(async () => json(200, { records: [], cursor: 0, more: false }));
    await api.pull(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
