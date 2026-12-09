// Phone-side client for the sync server. No React Native or expo imports.
import type { WireRecord } from './sync';

export class CloudError extends Error {
  status: number;
  code: string;
  /** The parsed JSON error body, when there was one (e.g. `shops` on `choose_shop`). */
  body?: Record<string, unknown>;
  constructor(status: number, code: string, body?: Record<string, unknown>) {
    super(`${status} ${code}`);
    this.name = 'CloudError';
    this.status = status;
    this.code = code;
    if (body) this.body = body;
  }
}

/** A whole request (connect, send, read the body) gives up after this long. Android's client has no timeout. */
export const REQUEST_TIMEOUT_MS = 30_000;

export interface RecoverShop {
  id: string;
  createdAt: number;
  devices: number;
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
  /** Back into a shop this Google account is a member of. 404 not_found; 409 choose_shop with body.shops. */
  recover(googleIdToken: string, label: string, shopId?: string): Promise<Enrolled>;
  invite(): Promise<{ code: string; expiresAt: number }>;
  devices(): Promise<{ devices: DeviceInfo[] }>;
  removeDevice(id: string): Promise<void>;
  deleteShop(): Promise<void>;
  push(recs: WireRecord[]): Promise<PushResult>;
  pull(since: number): Promise<PullResult>;
  /** This phone's FCM token, so the server can wake it when another phone pushes. null forgets it. */
  setPushToken(token: string | null): Promise<void>;
}

export function createCloudApi(o: {
  baseUrl: string;
  appBuild: number;
  fetch: typeof fetch;
  deviceToken(): Promise<string | null>;
}): CloudApi {
  async function request<T>(path: string, init: RequestInit, signal: AbortSignal): Promise<T> {
    let res: Response;
    try {
      res = await o.fetch(o.baseUrl + path, { ...init, signal });
    } catch {
      throw new CloudError(0, 'offline');
    }
    if (!res.ok) {
      let code = `http_${res.status}`;
      let body: Record<string, unknown> | undefined;
      try {
        const j = (await res.json()) as Record<string, unknown>;
        if (typeof j.error === 'string') {
          code = j.error;
          body = j;
        }
      } catch {
        // non-JSON body keeps the http_<status> code
      }
      throw new CloudError(res.status, code, body);
    }
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new CloudError(res.status, `http_${res.status}`);
    }
  }

  async function call<T>(method: string, path: string, bearer: string | null, body?: unknown): Promise<T> {
    if (bearer == null) throw new CloudError(401, 'unauthorized');
    const headers: Record<string, string> = { Authorization: `Bearer ${bearer}`, 'X-App-Build': String(o.appBuild) };
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    // The deadline does not rely on fetch honouring the abort: a half-open connection may never settle.
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ctrl.abort();
        reject(new CloudError(0, 'offline'));
      }, REQUEST_TIMEOUT_MS);
    });
    try {
      return await Promise.race([request<T>(path, init, ctrl.signal), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  const device = async <T>(method: string, path: string, body?: unknown) => call<T>(method, path, await o.deviceToken(), body);

  return {
    createShop: (g, label) => call('POST', '/v1/shops', g, { label }),
    join: (g, code, label) => call('POST', '/v1/join', g, { code, label }),
    recover: (g, label, shopId) => call('POST', '/v1/recover', g, shopId === undefined ? { label } : { label, shopId }),
    invite: () => device('POST', '/v1/invites'),
    devices: () => device('GET', '/v1/devices'),
    removeDevice: (id) => device('DELETE', `/v1/devices/${encodeURIComponent(id)}`),
    deleteShop: () => device('DELETE', '/v1/shop'),
    push: (records) => device('POST', '/v1/sync/push', { records }),
    pull: (since) => device('GET', `/v1/sync/pull?since=${since}`),
    setPushToken: (token) => device('PUT', '/v1/devices/me/push', { token }),
  };
}
