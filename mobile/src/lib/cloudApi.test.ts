import { describe, expect, it } from 'vitest';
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
});
