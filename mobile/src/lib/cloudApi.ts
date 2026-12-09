// Phone-side client for the sync server. No React Native or expo imports.
import type { WireRecord } from './sync';

export class CloudError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(`${status} ${code}`);
    this.name = 'CloudError';
    this.status = status;
    this.code = code;
  }
}

export interface DeviceInfo {
  id: string;
  label: string;
  name: string;
  email: string;
  lastSeen: number;
  self: boolean;
}

export interface PushResult {
  accepted: number;
  rejected: { store: string; id: string; reason: 'too_large' | 'bad_store' }[];
}

export interface PullResult {
  records: (WireRecord & { seq: number })[];
  cursor: number;
  more: boolean;
}

export interface Enrolled {
  shopId: string;
  deviceId: string;
  token: string;
}

export interface CloudApi {
  createShop(googleIdToken: string, label: string): Promise<Enrolled>;
  join(googleIdToken: string, code: string, label: string): Promise<Enrolled>;
  invite(): Promise<{ code: string; expiresAt: number }>;
  devices(): Promise<{ devices: DeviceInfo[] }>;
  removeDevice(id: string): Promise<void>;
  deleteShop(): Promise<void>;
  push(recs: WireRecord[]): Promise<PushResult>;
  pull(since: number): Promise<PullResult>;
}

export function createCloudApi(o: {
  baseUrl: string;
  appBuild: number;
  fetch: typeof fetch;
  deviceToken(): Promise<string | null>;
}): CloudApi {
  async function call<T>(method: string, path: string, bearer: string | null, body?: unknown): Promise<T> {
    if (bearer == null) throw new CloudError(401, 'unauthorized');
    const headers: Record<string, string> = { Authorization: `Bearer ${bearer}`, 'X-App-Build': String(o.appBuild) };
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await o.fetch(o.baseUrl + path, init);
    } catch {
      throw new CloudError(0, 'offline');
    }
    if (!res.ok) {
      let code = `http_${res.status}`;
      try {
        const j = (await res.json()) as { error?: unknown };
        if (typeof j.error === 'string') code = j.error;
      } catch {
        // non-JSON body keeps the http_<status> code
      }
      throw new CloudError(res.status, code);
    }
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new CloudError(res.status, `http_${res.status}`);
    }
  }

  const device = async <T>(method: string, path: string, body?: unknown) => call<T>(method, path, await o.deviceToken(), body);

  return {
    createShop: (g, label) => call('POST', '/v1/shops', g, { label }),
    join: (g, code, label) => call('POST', '/v1/join', g, { code, label }),
    invite: () => device('POST', '/v1/invites'),
    devices: () => device('GET', '/v1/devices'),
    removeDevice: (id) => device('DELETE', `/v1/devices/${encodeURIComponent(id)}`),
    deleteShop: () => device('DELETE', '/v1/shop'),
    push: (records) => device('POST', '/v1/sync/push', { records }),
    pull: (since) => device('GET', `/v1/sync/pull?since=${since}`),
  };
}
