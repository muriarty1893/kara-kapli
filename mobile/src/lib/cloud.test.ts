import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudError } from './cloudApi';
import type { CloudApi } from './cloudApi';
import { CLOUD_TOKEN_KEY, makeCloud, MSG_ALREADY_MEMBER, MSG_NO_SHOP, MSG_QUOTA, MSG_RELINK } from './cloudCore';
import type { CloudDeps } from './cloudCore';
import { memoryPort } from './sync';
import type { MemRow, WireRecord } from './sync';
import type { Entry, LedgerData, Settings } from './types';

const EMPTY: LedgerData = { entries: [], parties: [], cheques: [], categories: [], products: [], accounts: [], stockCounts: [], handwritten: [] };

const SETTINGS: Settings = {
  businessName: 'Eker Ticaret',
  textSize: 'buyuk',
  theme: 'sistem',
  pinHash: 'h',
  pinSalt: 's',
  lastBackupAt: null,
  onboarded: true,
  shopNameSeeded: true,
  shop: { name: 'Eker Ticaret' } as Settings['shop'],
  productGroups: ['Boya'],
};

const entry = (id: string, extra: Partial<Entry> = {}): Entry =>
  ({ id, createdAt: 1, updatedAt: 1, deletedAt: null, kind: 'satis', amount: 100, date: '2026-12-01', ...extra }) as unknown as Entry;

const row = (e: Entry, dirty = false): MemRow => ({ store: 'entries', id: e.id, data: JSON.stringify(e), updatedAt: e.updatedAt, dirty });

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A phone with fake db, store, secure store, files, Google sign-in and server. */
function world(o: { data?: Partial<LedgerData>; rows?: MemRow[]; enrolled?: boolean } = {}) {
  const port = memoryPort({ rows: o.rows ?? [], settings: { ...SETTINGS } });
  const meta = new Map<string, string>();
  const secret = new Map<string, string>();
  let tracking = false;
  // Like db.syncPort(): sync writes do nothing once tracking is off (checked inside the db lock there).
  const mem = { markClean: port.markClean, applyRemote: port.applyRemote, setCursor: port.setCursor };
  port.markClean = async (sent) => {
    if (tracking) await mem.markClean(sent);
  };
  port.applyRemote = async (recs) => (tracking ? mem.applyRemote(recs) : 0);
  port.setCursor = async (n) => {
    if (tracking) await mem.setCursor(n);
  };
  let onChange: (() => void) | undefined;
  let ledger: LedgerData = { ...EMPTY, ...o.data };
  const calls: string[] = [];
  let appListener: ((s: string) => void) | null = null;

  const pushed: WireRecord[] = [];
  const api = {
    createShop: vi.fn(async () => ({ shopId: 'shop1', deviceId: 'dev1', token: 'tok-new' })),
    join: vi.fn(async () => ({ shopId: 'shop1', deviceId: 'dev2', token: 'tok-join' })),
    recover: vi.fn(async (_g: string, _l: string, _s?: string) => ({ shopId: 'shop1', deviceId: 'dev3', token: 'tok-rec' })),
    invite: vi.fn(),
    devices: vi.fn(),
    removeDevice: vi.fn(async () => {
      calls.push('removeDevice');
    }),
    deleteShop: vi.fn(async () => undefined),
    push: vi.fn(async (recs: WireRecord[]) => {
      pushed.push(...recs);
      return { accepted: recs.length, rejected: [] };
    }),
    pull: vi.fn(async (since: number) => ({ records: [] as (WireRecord & { seq: number })[], cursor: since, more: false })),
    setPushToken: vi.fn(async (_t: string | null) => undefined),
  };

  const deps: CloudDeps = {
    api: api as unknown as CloudApi,
    signIn: vi.fn(async () => 'google-id-token'),
    deviceLabel: () => 'Test Telefon',
    secure: {
      get: async (k) => secret.get(k) ?? null,
      set: async (k, v) => {
        secret.set(k, v);
      },
      remove: async (k) => {
        calls.push('removeToken');
        secret.delete(k);
      },
    },
    files: {
      documentDir: 'file:///doc/',
      writeText: vi.fn(async () => undefined),
    },
    db: {
      setTracking: vi.fn((on: boolean, cb?: () => void) => {
        calls.push(`tracking:${on}`);
        tracking = on;
        onChange = on ? cb : undefined;
      }),
      isTracking: () => tracking,
      markAllDirty: vi.fn(async (includeShared = true) => {
        for (const r of port.state.rows.values()) r.dirty = true;
        if (includeShared && port.state.settings) {
          port.state.settings = { ...port.state.settings, sharedUpdatedAt: Date.now() };
          port.state.shopDirty = true;
        }
      }),
      syncPort: () => port,
      getMeta: async (k) => {
        if (k === 'cursor') return String(port.state.cursor);
        if (k === 'shopDirty') return port.state.shopDirty ? '1' : null;
        return meta.get(k) ?? null;
      },
      setMeta: async (k, v) => {
        if (k === 'cursor') port.state.cursor = Number(v ?? 0);
        else if (k === 'shopDirty') port.state.shopDirty = v === '1';
        else if (v === null) meta.delete(k);
        else meta.set(k, v);
      },
      patchSettings: vi.fn(async (patch: Partial<Settings>, shared = false, fallback?: Settings) => {
        const next = { ...(port.state.settings ?? fallback ?? ({} as Settings)), ...patch };
        port.state.settings = next;
        if (shared) port.state.shopDirty = true;
        if (shared && tracking) onChange?.();
        return next;
      }),
    },
    store: {
      reload: vi.fn(async () => undefined),
      getState: () => ({ ...ledger, settings: { ...SETTINGS, ...port.state.settings } }),
      wipeEverything: vi.fn(async () => {
        if (tracking) throw new Error('Önce buluttan ayrılın');
        calls.push('wipe');
        port.state.rows.clear();
        ledger = { ...EMPTY };
      }),
    },
    appState: {
      currentState: 'active',
      addEventListener: (_t, cb) => {
        appListener = cb;
        return { remove: () => (appListener = null) };
      },
    },
  };

  if (o.enrolled) {
    secret.set(CLOUD_TOKEN_KEY, 'tok-old');
    meta.set('cloud', JSON.stringify({ shopId: 'shop1', deviceId: 'dev1' }));
  }

  return {
    deps,
    api,
    port,
    meta,
    secret,
    calls,
    pushed,
    isTracking: () => tracking,
    fireAppState: (s: string) => appListener?.(s),
    triggerChange: () => onChange?.(),
  };
}

describe('cloud', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('join aborts when backup write fails', async () => {
    const w = world({ data: { entries: [entry('e1')] }, rows: [row(entry('e1'))] });
    (w.deps.files.writeText as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('disk full'));
    const cloud = makeCloud(w.deps);
    await expect(cloud.joinShop('CODE')).rejects.toThrow();
    expect(w.api.join).not.toHaveBeenCalled();
    expect(w.deps.db.markAllDirty).not.toHaveBeenCalled();
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
    expect(w.meta.get('cloud')).toBeUndefined();
    expect(w.isTracking()).toBe(false);
    expect(w.port.state.rows.size).toBe(1);
  });

  it('join on an empty phone writes no backup', async () => {
    const w = world({ data: { entries: [entry('d1', { demo: true })] } });
    const cloud = makeCloud(w.deps);
    const res = await cloud.joinShop('CODE');
    expect(res.backupPath).toBeNull();
    expect(w.deps.files.writeText).not.toHaveBeenCalled();
    expect(w.api.join).toHaveBeenCalledWith('google-id-token', 'CODE', 'Test Telefon');
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBe('tok-join');
    expect(JSON.parse(w.meta.get('cloud')!)).toMatchObject({ shopId: 'shop1', deviceId: 'dev2' });
    expect(w.isTracking()).toBe(true);
    expect(w.api.pull).toHaveBeenCalledWith(0);
    expect(w.deps.store.reload).toHaveBeenCalled();
  });

  it('join merges this phone\'s books into the shop instead of wiping them', async () => {
    const w = world({ data: { entries: [entry('e1')] }, rows: [row(entry('e1'))] });
    const cloud = makeCloud(w.deps);
    await cloud.joinShop('CODE');
    expect(w.deps.db.markAllDirty).toHaveBeenCalledWith(false);
    expect(w.pushed.map((r) => `${r.store}/${r.id}`)).toEqual(['entries/e1']);
    expect(w.port.state.rows.has('entries/e1')).toBe(true);
    expect(w.port.state.rows.get('entries/e1')?.dirty).toBe(false);
    expect(w.port.state.settings?.sharedUpdatedAt).toBeUndefined();
    expect(w.port.state.shopDirty).toBe(false);
  });

  it('join on a phone with books writes the backup first', async () => {
    const w = world({ data: { entries: [entry('e1')] }, rows: [row(entry('e1'))] });
    const order: string[] = [];
    (w.deps.files.writeText as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push('backup');
    });
    w.api.join.mockImplementationOnce(async () => {
      order.push('join');
      return { shopId: 'shop1', deviceId: 'dev2', token: 'tok-join' };
    });
    const cloud = makeCloud(w.deps);
    const res = await cloud.joinShop('CODE');
    expect(order).toEqual(['backup', 'join']);
    expect(res.backupPath).toBe('file:///doc/yedekler/katilmadan-once-2026-12-09-1000.json');
    const [path, text] = (w.deps.files.writeText as ReturnType<typeof vi.fn>).mock.calls[0] as [string, string];
    expect(path).toBe(res.backupPath);
    const file = JSON.parse(text);
    expect(file.app).toBe('kara-kapli');
    expect(file.businessName).toBe('Eker Ticaret');
    expect(file.data.entries.map((e: Entry) => e.id)).toEqual(['e1']);
  });

  it('401 during sync leaves the cloud and keeps local data', async () => {
    const w = world({ enrolled: true, data: { entries: [entry('e1')] }, rows: [row(entry('e1'), true)] });
    w.api.push.mockRejectedValue(new CloudError(401, 'unauthorized'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus().state).toBe('removed');
    expect(cloud.getStatus().message).toBe('Bu telefon buluttan çıkarıldı');
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
    expect(w.meta.get('cloud')).toBeUndefined();
    expect(w.isTracking()).toBe(false);
    expect(w.port.state.rows.size).toBe(1);
    // No more attempts after leaving.
    await vi.advanceTimersByTimeAsync(600_000);
    expect(w.api.push).toHaveBeenCalledTimes(1);
  });

  it('restored db without its secure token reconnects instead of showing removed', async () => {
    const w = world({ enrolled: true, data: { entries: [entry('e1')] }, rows: [row(entry('e1'), true)] });
    w.secret.delete(CLOUD_TOKEN_KEY);
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus()).toMatchObject({ state: 'off', message: MSG_RELINK });
    expect(w.api.push).not.toHaveBeenCalled();
    expect(w.api.pull).not.toHaveBeenCalled();
    expect(w.meta.get('cloud')).toBeUndefined();
    expect(w.isTracking()).toBe(false);
    expect(w.port.state.rows.size).toBe(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(w.api.pull).not.toHaveBeenCalled();
  });

  it('a ping with restored meta but no token also stays off', async () => {
    const w = world({ enrolled: true });
    w.secret.delete(CLOUD_TOKEN_KEY);
    const cloud = makeCloud(w.deps);
    await cloud.syncFromPing();
    expect(cloud.getStatus()).toMatchObject({ state: 'off', message: MSG_RELINK });
    expect(w.meta.get('cloud')).toBeUndefined();
    expect(w.isTracking()).toBe(false);
    expect(w.api.pull).not.toHaveBeenCalled();
  });

  it('426 shows update message', async () => {
    const w = world({ enrolled: true });
    w.api.pull.mockRejectedValue(new CloudError(426, 'update_required'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus().state).toBe('error');
    expect(cloud.getStatus().message).toBe('Uygulamayı güncelleyin');
    expect(w.isTracking()).toBe(true);
  });

  it('unknown error code shows a generic message', async () => {
    const w = world({ enrolled: true });
    w.api.pull.mockRejectedValue(new CloudError(400, 'bad_request'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus().state).toBe('error');
    expect(cloud.getStatus().message).toBe('Bulut şu an çalışmıyor, sonra tekrar denenecek');
  });

  it('offline backs off 30 → 60 → 120 → 300 → 300 s', async () => {
    const w = world({ enrolled: true });
    w.api.pull.mockRejectedValue(new CloudError(0, 'offline'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(1);
    expect(cloud.getStatus().state).toBe('offline');
    let n = 1;
    for (const s of [30, 60, 120, 300, 300]) {
      await vi.advanceTimersByTimeAsync(s * 1000 - 1);
      expect(w.api.pull).toHaveBeenCalledTimes(n);
      await vi.advanceTimersByTimeAsync(1);
      expect(w.api.pull).toHaveBeenCalledTimes(++n);
    }
    // A 5xx counts as offline too; back online, the loop returns to every 30 s.
    w.api.pull.mockRejectedValueOnce(new CloudError(503, 'http_503'));
    await vi.advanceTimersByTimeAsync(300_000);
    expect(cloud.getStatus().state).toBe('offline');
    w.api.pull.mockImplementation(async (since: number) => ({ records: [], cursor: since, more: false }));
    await vi.advanceTimersByTimeAsync(300_000);
    expect(cloud.getStatus().state).toBe('idle');
    const before = w.api.pull.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(w.api.pull.mock.calls.length).toBe(before + 1);
  });

  it('createShop marks everything dirty and syncs', async () => {
    const w = world({ data: { entries: [entry('e1'), entry('e2')] }, rows: [row(entry('e1')), row(entry('e2'))] });
    const cloud = makeCloud(w.deps);
    await cloud.createShop();
    expect(w.deps.signIn).toHaveBeenCalled();
    expect(w.api.createShop).toHaveBeenCalledWith('google-id-token', 'Test Telefon');
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBe('tok-new');
    expect(JSON.parse(w.meta.get('cloud')!)).toMatchObject({ shopId: 'shop1', deviceId: 'dev1', enrolledAt: Date.now() });
    expect(w.isTracking()).toBe(true);
    expect(w.deps.db.markAllDirty).toHaveBeenCalled();
    expect(w.port.state.settings?.sharedUpdatedAt).toBe(Date.now());
    expect(w.pushed.map((r) => `${r.store}/${r.id}`).sort()).toEqual(['entries/e1', 'entries/e2', 'shop/settings']);
    expect(w.deps.store.reload).toHaveBeenCalled();
    expect(cloud.getStatus()).toMatchObject({ state: 'idle', pending: 0, oversize: 0, message: null, lastSyncAt: Date.now(), enrolledAt: Date.now() });
  });

  it('createShop says so when the Google account already has a shop', async () => {
    const w = world();
    w.api.createShop.mockRejectedValueOnce(new CloudError(409, 'already_member', { error: 'already_member', shops: [{ id: 'old', createdAt: 1, devices: 2 }] }));
    const cloud = makeCloud(w.deps);
    await expect(cloud.createShop()).rejects.toThrow(MSG_ALREADY_MEMBER);
    expect(w.isTracking()).toBe(false);
    expect(w.deps.db.markAllDirty).not.toHaveBeenCalled();
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
  });

  it('a cancelled Google sign-in changes nothing', async () => {
    const w = world();
    (w.deps.signIn as ReturnType<typeof vi.fn>).mockRejectedValue(new CloudError(0, 'cancelled'));
    const cloud = makeCloud(w.deps);
    await expect(cloud.createShop()).rejects.toMatchObject({ code: 'cancelled' });
    expect(w.api.createShop).not.toHaveBeenCalled();
    expect(w.isTracking()).toBe(false);
    expect(cloud.getStatus().state).toBe('off');
  });

  it('a sync requested while one runs waits and runs again after', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(1);
    const gate = deferred<{ records: (WireRecord & { seq: number })[]; cursor: number; more: boolean }>();
    w.api.pull.mockImplementationOnce(() => gate.promise);
    w.fireAppState('active'); // starts a sync that hangs on the gate
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    w.triggerChange();
    await vi.advanceTimersByTimeAsync(3000); // debounce fires while the first is still running
    w.fireAppState('active');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    gate.resolve({ records: [], cursor: 0, more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(3);
  });

  it('local change syncs after 3 s', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    w.triggerChange();
    await vi.advanceTimersByTimeAsync(2000);
    w.triggerChange();
    await vi.advanceTimersByTimeAsync(2999);
    expect(w.api.pull).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
  });

  it('going to background flushes a debounced local change immediately', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'), true)] });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.pushed).toHaveLength(1);
    w.port.state.rows.get('entries/e1')!.dirty = true;
    w.triggerChange();
    await vi.advanceTimersByTimeAsync(1000);
    expect(w.api.pull).toHaveBeenCalledTimes(1);
    w.fireAppState('background');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    expect(w.pushed).toHaveLength(2);
  });

  it('a pull that brought records reloads the screen state', async () => {
    const w = world({ enrolled: true });
    const e = entry('r1', { updatedAt: 5 });
    w.api.pull.mockResolvedValueOnce({ records: [{ store: 'entries', id: 'r1', data: JSON.stringify(e), updatedAt: 5, deleted: false, seq: 1 }], cursor: 1, more: false });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.port.state.rows.has('entries/r1')).toBe(true);
    expect(w.deps.store.reload).toHaveBeenCalledTimes(1);
  });

  it('leaveCloud works offline and keeps local data', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'))] });
    w.api.removeDevice.mockRejectedValue(new CloudError(0, 'offline'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    await cloud.leaveCloud();
    expect(w.api.removeDevice).toHaveBeenCalledWith('dev1');
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
    expect(w.meta.get('cloud')).toBeUndefined();
    expect(w.isTracking()).toBe(false);
    expect(cloud.getStatus().state).toBe('off');
    expect(w.port.state.rows.size).toBe(1);
  });

  it('deleteCloudData deletes the shop then leaves', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    await cloud.deleteCloudData();
    expect(w.api.deleteShop).toHaveBeenCalled();
    expect(w.isTracking()).toBe(false);
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
  });

  it('forgot PIN with cloud on leaves the cloud before wiping', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    await cloud.forgetPinAndWipe();
    expect(w.calls.filter((c) => c !== 'tracking:true')).toEqual(['tracking:false', 'removeDevice', 'removeToken', 'wipe']);
    expect(w.meta.get('cloud')).toBeUndefined();
  });

  it('forgot PIN waits for a running sync, which writes nothing after the wipe', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'))] });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    const gate = deferred<{ records: (WireRecord & { seq: number })[]; cursor: number; more: boolean }>();
    w.api.pull.mockImplementationOnce(() => gate.promise);
    w.fireAppState('active'); // a pull is in flight on a slow network
    await vi.advanceTimersByTimeAsync(0);
    const done = cloud.forgetPinAndWipe();
    await vi.advanceTimersByTimeAsync(100);
    expect(w.calls).not.toContain('wipe'); // still waiting for the sync
    const r = entry('r1', { updatedAt: 5 });
    gate.resolve({ records: [{ store: 'entries', id: 'r1', data: JSON.stringify(r), updatedAt: 5, deleted: false, seq: 9 }], cursor: 9, more: false });
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(w.calls).toContain('wipe');
    expect(w.port.state.rows.size).toBe(0);
    expect(w.port.state.cursor).toBe(0);
    expect(w.isTracking()).toBe(false);
  });

  it('forgot PIN waits at most 5 s for a hung sync', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    w.api.pull.mockImplementationOnce(() => new Promise(() => undefined));
    w.fireAppState('active');
    await vi.advanceTimersByTimeAsync(0);
    const done = cloud.forgetPinAndWipe();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(w.calls).not.toContain('wipe');
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(w.calls).toContain('wipe');
    expect(w.isTracking()).toBe(false);
  });

  it('a full cloud shows the quota message and backs off like other errors', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'), true)] });
    w.api.push.mockRejectedValue(new CloudError(413, 'quota'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus()).toMatchObject({ state: 'error', message: MSG_QUOTA });
    expect(w.api.push).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(w.api.push).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(w.api.push).toHaveBeenCalledTimes(2);
  });

  /** Leaves while a pull hangs, then opens a new shop; returns the hung pull's gate. */
  async function leaveAndCreateDuringSync(w: ReturnType<typeof world>) {
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    const gate = deferred<{ records: (WireRecord & { seq: number })[]; cursor: number; more: boolean }>();
    w.api.pull.mockImplementationOnce(() => gate.promise);
    w.fireAppState('active');
    await vi.advanceTimersByTimeAsync(0);
    const leaving = cloud.leaveCloud();
    await vi.advanceTimersByTimeAsync(5_000); // leaving gives up waiting for the hung sync
    await leaving;
    await cloud.createShop(); // its first sync finds the old run still going
    return gate;
  }

  it('a run dropped by leaving still lets the new shop\'s first sync run', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'))] });
    const gate = await leaveAndCreateDuringSync(w);
    expect(w.pushed).toEqual([]);
    gate.resolve({ records: [], cursor: 0, more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.pushed.map((r) => r.id)).toContain('e1');
  });

  it('a run dropped by leaving writes nothing into the new shop', async () => {
    const w = world({ enrolled: true, rows: [row(entry('e1'))] });
    const gate = await leaveAndCreateDuringSync(w);
    const old = entry('old1', { updatedAt: 5 });
    gate.resolve({ records: [{ store: 'entries', id: 'old1', data: JSON.stringify(old), updatedAt: 5, deleted: false, seq: 9 }], cursor: 9, more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.port.state.rows.has('entries/old1')).toBe(false);
    expect(w.port.state.cursor).toBe(0);
  });

  it('recover on an empty phone enrols with the Google account and pulls the shop', async () => {
    const w = world();
    const cloud = makeCloud(w.deps);
    const res = await cloud.recoverShop();
    expect(res.backupPath).toBeNull();
    expect(res.shops).toBeUndefined();
    expect(w.deps.files.writeText).not.toHaveBeenCalled();
    expect(w.api.recover).toHaveBeenCalledWith('google-id-token', 'Test Telefon');
    expect(w.deps.db.markAllDirty).toHaveBeenCalledWith(false);
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBe('tok-rec');
    expect(JSON.parse(w.meta.get('cloud')!)).toMatchObject({ shopId: 'shop1', deviceId: 'dev3' });
    expect(w.isTracking()).toBe(true);
    expect(w.api.pull).toHaveBeenCalledWith(0);
    expect(w.deps.store.reload).toHaveBeenCalled();
  });

  it('recover on a phone with books writes a timestamped backup before merging', async () => {
    const w = world({ data: { entries: [entry('e1')] }, rows: [row(entry('e1'))] });
    const order: string[] = [];
    (w.deps.files.writeText as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push('backup');
    });
    w.api.recover.mockImplementationOnce(async () => {
      order.push('recover');
      return { shopId: 'shop1', deviceId: 'dev3', token: 'tok-rec' };
    });
    const cloud = makeCloud(w.deps);
    const res = await cloud.recoverShop();
    expect(order).toEqual(['backup', 'recover']);
    expect(res.backupPath).toBe('file:///doc/yedekler/geri-getirmeden-once-2026-12-09-1000.json');
    expect(w.pushed.map((r) => r.id)).toEqual(['e1']);
    expect(w.port.state.rows.has('entries/e1')).toBe(true);
  });

  it('recover with several shops returns them and enrols only after one is picked', async () => {
    const w = world();
    const shops = [
      { id: 'old', createdAt: 1, devices: 1 },
      { id: 'new', createdAt: 5, devices: 0 },
      { id: 'mid', createdAt: 3, devices: 2 },
    ];
    w.api.recover.mockRejectedValueOnce(new CloudError(409, 'choose_shop', { error: 'choose_shop', shops }));
    const cloud = makeCloud(w.deps);
    const first = await cloud.recoverShop();
    expect(first.shops).toEqual(shops);
    expect(w.api.recover).toHaveBeenLastCalledWith('google-id-token', 'Test Telefon');
    expect(w.deps.signIn).toHaveBeenCalledTimes(1);
    expect(w.isTracking()).toBe(false);
    expect(w.deps.db.markAllDirty).not.toHaveBeenCalled();
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();

    const picked = await cloud.recoverShop('mid');
    expect(picked.shops).toBeUndefined();
    expect(w.api.recover).toHaveBeenLastCalledWith('google-id-token', 'Test Telefon', 'mid');
    expect(w.deps.signIn).toHaveBeenCalledTimes(1);
    expect(w.isTracking()).toBe(true);
    expect(JSON.parse(w.meta.get('cloud')!)).toMatchObject({ shopId: 'shop1' });
  });

  it('cancelling the shop picker forgets the pending recovery', async () => {
    const w = world();
    const shops = [{ id: 'old', createdAt: 1, devices: 1 }, { id: 'new', createdAt: 5, devices: 0 }];
    w.api.recover.mockRejectedValueOnce(new CloudError(409, 'choose_shop', { error: 'choose_shop', shops }));
    const cloud = makeCloud(w.deps);
    await cloud.recoverShop();
    cloud.cancelRecover();
    expect(w.isTracking()).toBe(false);
    expect(w.deps.files.writeText).not.toHaveBeenCalled();
  });

  it('recover when the account has no shop says so and changes nothing', async () => {
    const w = world({ rows: [row(entry('e1'))] });
    w.api.recover.mockRejectedValueOnce(new CloudError(404, 'not_found'));
    const cloud = makeCloud(w.deps);
    await expect(cloud.recoverShop()).rejects.toThrow(MSG_NO_SHOP);
    expect(w.deps.db.markAllDirty).not.toHaveBeenCalled();
    expect(w.isTracking()).toBe(false);
    expect(w.secret.get(CLOUD_TOKEN_KEY)).toBeUndefined();
    expect(w.port.state.rows.size).toBe(1);
  });
});

describe('instant sync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a ping on a closed app starts tracking from meta and syncs', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    await cloud.syncFromPing();
    expect(w.isTracking()).toBe(true);
    expect(w.api.pull).toHaveBeenCalledTimes(1);
    expect(cloud.getStatus().state).toBe('idle');
  });

  it('a ping on a phone that left the cloud does nothing', async () => {
    const w = world();
    const cloud = makeCloud(w.deps);
    await cloud.syncFromPing();
    expect(w.isTracking()).toBe(false);
    expect(w.api.pull).not.toHaveBeenCalled();
    expect(w.api.push).not.toHaveBeenCalled();
  });

  it('a ping syncs at once even during a backoff', async () => {
    const w = world({ enrolled: true });
    w.api.pull.mockRejectedValueOnce(new CloudError(0, 'offline'));
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.getStatus().state).toBe('offline');
    await cloud.syncFromPing();
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    expect(cloud.getStatus().state).toBe('idle');
  });

  it('a ping during a running sync waits for it and starts no second request meanwhile', async () => {
    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    const gate = deferred<{ records: (WireRecord & { seq: number })[]; cursor: number; more: boolean }>();
    w.api.pull.mockImplementationOnce(() => gate.promise);
    w.fireAppState('active');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    let settled = false;
    void cloud.syncFromPing().then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(w.api.pull).toHaveBeenCalledTimes(2);
    expect(settled).toBe(false);
    gate.resolve({ records: [], cursor: 0, more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
  });

  it('sendPushToken uploads only while cloud is on and never rejects', async () => {
    const off = world();
    await makeCloud(off.deps).sendPushToken('t');
    expect(off.api.setPushToken).not.toHaveBeenCalled();

    const w = world({ enrolled: true });
    const cloud = makeCloud(w.deps);
    cloud.startCloud();
    await vi.advanceTimersByTimeAsync(0);
    await cloud.sendPushToken('t');
    expect(w.api.setPushToken).toHaveBeenCalledWith('t');
    w.api.setPushToken.mockRejectedValueOnce(new CloudError(0, 'offline'));
    await expect(cloud.sendPushToken('t2')).resolves.toBeUndefined();
  });

  it('enrolling calls onEnrolled once', async () => {
    const w = world();
    const onEnrolled = vi.fn();
    const cloud = makeCloud({ ...w.deps, onEnrolled });
    await cloud.createShop();
    expect(onEnrolled).toHaveBeenCalledTimes(1);
  });
});
