// Cloud sync wiring: sign-in, create/join/leave and the background loop. No React Native or expo
// imports, so vitest runs it with fakes; cloud.ts builds the real instance.
import { LOCAL_BACKUP_DIR, localBackupName, makeBackup } from './backup';
import type { LocalBackupKind } from './backup';
import { CloudError } from './cloudApi';
import type { CloudApi, Enrolled, RecoverShop } from './cloudApi';
import { syncOnce } from './sync';
import type { SyncPort } from './sync';
import type { LedgerData, Settings } from './types';

export type CloudState = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'removed';

export type CloudStatus = {
  state: CloudState;
  lastSyncAt: number | null;
  pending: number;
  oversize: number;
  message: string | null;
  /** When this phone joined the cloud; null while off. */
  enrolledAt: number | null;
  /** The shop this phone belongs to; null while off. */
  shopId: string | null;
};

/** Secure-store key of the device token (kept out of SQLite, so out of Android's Google backup). */
export const CLOUD_TOKEN_KEY = 'cloudDeviceToken';

export const MSG_REMOVED = 'Bu telefon buluttan çıkarıldı';
export const MSG_OFFLINE = 'İnternet yok, bağlanınca gönderilecek';
export const MSG_UPDATE = 'Uygulamayı güncelleyin';
export const MSG_BROKEN = 'Bulut şu an çalışmıyor, sonra tekrar denenecek';
export const MSG_ALREADY_ON = 'Bu telefon zaten bulutta';
export const MSG_BACKUP_FAILED = 'Önceki defter yedeklenemedi, katılma durduruldu';
export const MSG_QUOTA = 'Bulut dolu. Lütfen bize yazın.';
export const MSG_NO_SHOP = 'Bu Google hesabıyla açılmış bir dükkân bulunamadı';
export const MSG_ALREADY_MEMBER = 'Bu Google hesabıyla zaten bir dükkân var. "Defterimi geri getir" ile giriş yapın';
export const MSG_RELINK = 'Bu telefonun bulut bağlantısı kayboldu. "Defterimi geri getir" ile yeniden bağlanın.';

/** A failure whose message is Turkish text meant for the screen as it is. */
export class CloudUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudUserError';
  }
}

const PERIOD_MS = 30_000;
const DEBOUNCE_MS = 3_000;
const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000];
/** How long leaving waits for a running sync and for the server to forget this phone (both at once) before going on. */
const LEAVE_WAIT_MS = 5_000;

/** Stores that count as "real books" when deciding whether joining needs a backup first. Categories alone do not. */
const BOOK_STORES = ['entries', 'parties', 'cheques', 'products', 'accounts', 'stockCounts', 'handwritten'] as const;
const LEDGER_STORES = ['entries', 'parties', 'cheques', 'categories', 'products', 'accounts', 'stockCounts', 'handwritten'] as const;

const OFF: CloudStatus = { state: 'off', lastSyncAt: null, pending: 0, oversize: 0, message: null, enrolledAt: null, shopId: null };

/** meta.cloud. The pull cursor lives in its own meta key ('cursor'), owned by db.syncPort(). */
interface CloudMeta {
  shopId: string;
  deviceId: string;
  lastSyncAt?: number | null;
  enrolledAt?: number | null;
}

export interface CloudDb {
  setTracking(on: boolean, onChange?: () => void): void;
  isTracking(): boolean;
  markAllDirty(includeShared?: boolean): Promise<void>;
  syncPort(): SyncPort;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string | null): Promise<void>;
  patchSettings(patch: Partial<Settings>, shared?: boolean, fallback?: Settings): Promise<Settings>;
}

export interface CloudDeps {
  api: CloudApi;
  /**
   * Google sign-in; resolves with an ID token whose audience is the web client ID.
   * Rejects with `CloudError(0, 'cancelled')` when the user closes the account picker (the UI ignores that one).
   */
  signIn(): Promise<string>;
  /** Shown in the shop's phone list. */
  deviceLabel(): string;
  secure: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };
  files: {
    /** App documents folder URI ending in '/', or null when unavailable. */
    documentDir: string | null;
    /** Writes a text file, creating its folder. */
    writeText(path: string, text: string): Promise<void>;
  };
  db: CloudDb;
  store: {
    reload(): Promise<void>;
    getState(): LedgerData & { settings: Settings };
    wipeEverything(): Promise<void>;
  };
  appState: {
    currentState?: string | null;
    addEventListener(type: 'change', cb: (state: string) => void): { remove(): void };
  };
  now?: () => number;
  /** Called once a phone joins a shop (create, join, recover): it registers for wake-up pings. */
  onEnrolled?: () => void;
}

export const isCancelled = (e: unknown) => e instanceof CloudError && e.code === 'cancelled';

export function makeCloud(deps: CloudDeps) {
  const { api, db, store } = deps;
  const now = deps.now ?? Date.now;

  let status: CloudStatus = OFF;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingChange = false;
  let running = false;
  /** Settles when the running sync is done; leaving waits for it so none of its writes land after a wipe. */
  let inFlight: Promise<void> | null = null;
  let again = false;
  let failures = 0;
  let foreground = true;
  /** Bumped on enrol and leave, so a sync that was running across one of those drops its result. */
  let epoch = 0;
  /** One sign-in and one safety backup shared by the multi-shop picker. */
  let pendingRecovery: { idToken: string; label: string; backupPath: string | null } | null = null;

  function setStatus(patch: Partial<CloudStatus>) {
    status = { ...status, ...patch };
    listeners.forEach((l) => l());
  }

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
    pendingChange = false;
  }

  function schedule(ms: number, forChange = false) {
    clearTimer();
    pendingChange = forChange;
    timer = setTimeout(() => {
      timer = null;
      pendingChange = false;
      void runSync();
    }, ms);
  }

  async function readMeta(): Promise<CloudMeta | null> {
    const raw = await db.getMeta('cloud');
    if (!raw) return null;
    try {
      const m = JSON.parse(raw) as CloudMeta;
      return m && typeof m.deviceId === 'string' && typeof m.shopId === 'string' ? m : null;
    } catch {
      return null;
    }
  }

  /** A token comes from SecureStore, which phone backups do not restore; SQLite meta does come back. */
  async function hasToken(): Promise<boolean> {
    try {
      return !!(await deps.secure.get(CLOUD_TOKEN_KEY));
    } catch {
      return false;
    }
  }

  async function dropOrphanMeta() {
    await db.setMeta('cloud', null);
    await db.setMeta('cursor', null);
    setStatus({ ...OFF, message: MSG_RELINK });
  }

  async function pendingCount(port: SyncPort): Promise<number> {
    try {
      return (await port.getDirty()).length;
    } catch {
      return status.pending;
    }
  }

  /** Debounced: a local change is sent a few seconds later. During a backoff the scheduled retry carries it. */
  function requestSync() {
    if (!db.isTracking() || failures > 0) return;
    if (running) {
      again = true;
      return;
    }
    schedule(DEBOUNCE_MS, true);
  }

  /**
   * The sync port for one run. Once a leave or enrol bumps the epoch, the run's remaining writes are dropped
   * (checked before each write queues for the db lock, so a write the new state relies on always comes after).
   */
  function portFor(my: number): SyncPort {
    const port = db.syncPort();
    const live = () => my === epoch;
    return {
      getDirty: () => port.getDirty(),
      getCursor: () => port.getCursor(),
      markClean: async (sent) => (live() ? port.markClean(sent) : undefined),
      applyRemote: async (recs) => (live() ? port.applyRemote(recs) : 0),
      setCursor: async (n) => (live() ? port.setCursor(n) : undefined),
    };
  }

  /** One push+pull for `my` epoch. Returns the delay before the next run. */
  async function syncStep(my: number): Promise<number> {
    const port = portFor(my);
    try {
      const r = await syncOnce(port, api);
      if (my !== epoch) return PERIOD_MS;
      // Pulled records (or a pulled shop name) are in the db; bring the screens up to date.
      if (r.pulled > 0) await store.reload();
      const lastSyncAt = now();
      const m = await readMeta();
      if (m) await db.setMeta('cloud', JSON.stringify({ ...m, lastSyncAt }));
      failures = 0;
      setStatus({ state: 'idle', lastSyncAt, pending: await pendingCount(port), oversize: r.oversize, message: null });
      return PERIOD_MS;
    } catch (e) {
      if (my !== epoch) return PERIOD_MS;
      if (e instanceof CloudError && e.status === 401) {
        // Phone removed or shop deleted: stop syncing, keep every local record.
        // Called from inside this run, so it must not wait for the run to finish.
        await leave(false, 'removed', false).catch(() => setStatus({ ...OFF, state: 'removed', message: MSG_REMOVED }));
        return PERIOD_MS;
      }
      failures++;
      const pending = await pendingCount(port);
      if (e instanceof CloudError && (e.status === 0 || e.status >= 500)) setStatus({ state: 'offline', pending, message: MSG_OFFLINE });
      else if (e instanceof CloudError && e.status === 426) setStatus({ state: 'error', pending, message: MSG_UPDATE });
      else if (e instanceof CloudError && e.code === 'quota') setStatus({ state: 'error', pending, message: MSG_QUOTA });
      else setStatus({ state: 'error', pending, message: MSG_BROKEN });
      return BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1];
    }
  }

  /** One push+pull. Never two at once: a request that arrives meanwhile runs once more when this one is done. Never rejects. */
  async function runSync(): Promise<void> {
    if (!db.isTracking()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    let finish!: () => void;
    inFlight = new Promise<void>((res) => (finish = res));
    again = false;
    clearTimer();
    const my = epoch;
    let next = PERIOD_MS;
    setStatus({ state: 'syncing' });
    try {
      next = await syncStep(my);
    } finally {
      running = false;
      inFlight = null;
      finish();
    }
    if (!db.isTracking()) return;
    if (my !== epoch) {
      // Dropped by a leave or an enrol. A sync asked for meanwhile (a new shop's first push) still runs.
      if (again) {
        again = false;
        return runSync();
      }
      return;
    }
    if (again && failures === 0) {
      again = false;
      return runSync();
    }
    again = false;
    if (foreground) schedule(next);
  }

  async function settleWithin(p: Promise<unknown>, ms: number) {
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([p.catch(() => undefined), new Promise((res) => (t = setTimeout(res, ms)))]);
    if (t) clearTimeout(t);
  }

  async function leave(tellServer: boolean, end: 'off' | 'removed', waitForSync = true) {
    epoch++;
    clearTimer();
    failures = 0;
    again = false;
    const runningSync = waitForSync ? inFlight : null;
    const m = await readMeta();
    // Tracking off first: db.syncPort() then ignores the running sync's remaining writes.
    db.setTracking(false);
    const waits: Promise<unknown>[] = [];
    if (runningSync) waits.push(runningSync);
    // Best effort: offline or already removed, the phone still leaves.
    if (tellServer && m) waits.push(api.removeDevice(m.deviceId).catch(() => undefined));
    if (waits.length > 0) await settleWithin(Promise.all(waits), LEAVE_WAIT_MS);
    await deps.secure.remove(CLOUD_TOKEN_KEY);
    await db.setMeta('cloud', null);
    await db.setMeta('cursor', null);
    await db.setMeta('shopDirty', null);
    setStatus(end === 'removed' ? { ...OFF, state: 'removed', message: MSG_REMOVED } : OFF);
  }

  /** Token first, then meta: a crash in between leaves an unused token, never meta without a token. */
  async function enrol(e: Enrolled) {
    epoch++;
    failures = 0;
    await deps.secure.set(CLOUD_TOKEN_KEY, e.token);
    await db.setMeta('cursor', null);
    const enrolledAt = now();
    await db.setMeta('cloud', JSON.stringify({ shopId: e.shopId, deviceId: e.deviceId, lastSyncAt: null, enrolledAt } satisfies CloudMeta));
    db.setTracking(true, requestSync);
    setStatus({ ...OFF, state: 'idle', enrolledAt, shopId: e.shopId });
    try {
      deps.onEnrolled?.();
    } catch {
      // Wake-ups are a bonus: the phone still polls.
    }
  }

  function hasRealBooks(d: LedgerData): boolean {
    return BOOK_STORES.some((s) => (d[s] ?? []).some((r) => !r.demo));
  }

  function ledgerOf(d: LedgerData): LedgerData {
    const out = {} as Record<string, unknown>;
    for (const s of LEDGER_STORES) out[s] = d[s] ?? [];
    return out as unknown as LedgerData;
  }

  async function createShop(): Promise<void> {
    if (db.isTracking()) throw new CloudUserError(MSG_ALREADY_ON);
    const idToken = await deps.signIn();
    let e: Enrolled;
    try {
      e = await api.createShop(idToken, deps.deviceLabel());
    } catch (err) {
      if (err instanceof CloudError && err.code === 'already_member') throw new CloudUserError(MSG_ALREADY_MEMBER);
      throw err;
    }
    await enrol(e);
    await db.markAllDirty();
    // markAllDirty stamps stored settings; this also covers a phone that has never saved any.
    await db.patchSettings({ sharedUpdatedAt: now() }, true, store.getState().settings);
    await store.reload();
    await runSync();
  }

  /**
   * Writes a safety backup of real books to yedekler/ (listed by "Yedekten geri yükle"). Done before anything
   * else, so a failure stops the join or recovery with nothing changed (and the invite code not spent).
   */
  async function backupBeforeJoin(kind: LocalBackupKind): Promise<string | null> {
    const st = store.getState();
    if (!hasRealBooks(st)) return null;
    const at = new Date(now());
    try {
      if (!deps.files.documentDir) throw new Error('no document directory');
      const path = `${deps.files.documentDir}${LOCAL_BACKUP_DIR}${localBackupName(kind, at)}`;
      await deps.files.writeText(path, JSON.stringify(makeBackup(ledgerOf(st), st.settings.businessName, st.settings.shop, at)));
      return path;
    } catch {
      throw new CloudUserError(MSG_BACKUP_FAILED);
    }
  }

  /** Keeps this phone's books: marks them for upload, enrols, then the first sync pushes and pulls. */
  async function mergeAndEnrol(e: Enrolled) {
    await enrol(e);
    await db.markAllDirty(false);
    await store.reload();
    await runSync();
  }

  async function joinShop(code: string): Promise<{ backupPath: string | null }> {
    if (db.isTracking()) throw new CloudUserError(MSG_ALREADY_ON);
    const backupPath = await backupBeforeJoin('katilmadan-once');
    const idToken = await deps.signIn();
    const e = await api.join(idToken, code.trim(), deps.deviceLabel());
    await mergeAndEnrol(e);
    return { backupPath };
  }

  /**
   * "Defterimi geri getir": back into the shop this Google account is a member of, without another phone.
   * With several shops the first call returns them for the picker; the second call takes the chosen id using
   * the same sign-in and safety backup.
   */
  async function recoverShop(shopId?: string): Promise<{ backupPath: string | null; shops?: RecoverShop[] }> {
    if (db.isTracking()) throw new CloudUserError(MSG_ALREADY_ON);
    const pending = shopId !== undefined ? pendingRecovery : null;
    let backupPath: string | null;
    let idToken: string;
    let label: string;
    if (pending) {
      ({ idToken, label, backupPath } = pending);
    } else {
      backupPath = await backupBeforeJoin('geri-getirmeden-once');
      idToken = await deps.signIn();
      label = deps.deviceLabel();
    }
    let e: Enrolled;
    try {
      if (shopId !== undefined) {
        e = await api.recover(idToken, label, shopId);
      } else {
        try {
          e = await api.recover(idToken, label);
        } catch (err) {
          if (!(err instanceof CloudError && err.code === 'choose_shop')) throw err;
          const shops = (Array.isArray(err.body?.shops) ? err.body.shops : []) as RecoverShop[];
          if (shops.length === 0) throw err;
          pendingRecovery = { idToken, label, backupPath };
          return { backupPath, shops };
        }
      }
    } catch (err) {
      if (err instanceof CloudError && err.code === 'not_found') {
        pendingRecovery = null;
        throw new CloudUserError(MSG_NO_SHOP);
      }
      throw err;
    }
    pendingRecovery = null;
    await mergeAndEnrol(e);
    return { backupPath };
  }

  function cancelRecover() {
    pendingRecovery = null;
  }

  async function leaveCloud(): Promise<void> {
    await leave(true, 'off');
  }

  async function deleteCloudData(): Promise<void> {
    await api.deleteShop();
    // The token is dead now, so there is no device to remove.
    await leave(false, 'off');
  }

  /** "Unuttum" on the PIN screen: leave the cloud first (the shop's books stay there), then wipe this phone. */
  async function forgetPinAndWipe(): Promise<void> {
    if (db.isTracking() || (await readMeta())) await leave(true, 'off');
    await store.wipeEverything();
  }

  /** Call after store.init(): init's one-off upgrades must not be marked for sending. Returns a stop function. */
  function startCloud(): () => void {
    let stopped = false;
    foreground = deps.appState.currentState == null || deps.appState.currentState === 'active';
    const sub = deps.appState.addEventListener('change', (s) => {
      if (s === 'active') {
        foreground = true;
        void runSync();
      } else if (s === 'background') {
        foreground = false;
        const flush = timer !== null && pendingChange;
        clearTimer();
        if (flush) void runSync();
      }
    });
    void (async () => {
      const m = await readMeta();
      if (stopped || !m) return;
      if (!(await hasToken())) {
        if (!stopped) await dropOrphanMeta();
        return;
      }
      db.setTracking(true, requestSync);
      setStatus({ ...OFF, state: 'idle', lastSyncAt: m.lastSyncAt ?? null, enrolledAt: m.enrolledAt ?? null, shopId: m.shopId });
      await runSync();
    })().catch(() => undefined);
    return () => {
      stopped = true;
      sub.remove();
      clearTimer();
    };
  }

  /**
   * Another phone pushed: sync now, without waiting for the debounce or a backoff. With the app closed this runs
   * in headless JS before startCloud(), so it starts tracking from meta itself. No meta (cloud off): nothing.
   * Settles when the sync it ran, or the one already running, is done. Never rejects.
   */
  async function syncFromPing(): Promise<void> {
    try {
      if (!db.isTracking()) {
        const m = await readMeta();
        if (!m) return;
        if (!(await hasToken())) {
          await dropOrphanMeta();
          return;
        }
        if (!db.isTracking()) {
          // Headless (app closed): no 30 s timer afterwards; the app's own start resumes the loop.
          foreground = deps.appState.currentState == null || deps.appState.currentState === 'active';
          db.setTracking(true, requestSync);
          setStatus({ ...OFF, state: 'idle', lastSyncAt: m.lastSyncAt ?? null, enrolledAt: m.enrolledAt ?? null, shopId: m.shopId });
        }
      }
      if (running) {
        again = true;
        await inFlight;
        return;
      }
      await runSync();
    } catch {
      // runSync never rejects; a failed meta read just waits for the next ping or poll.
    }
  }

  /** Best effort: a phone the server cannot wake still polls. */
  async function sendPushToken(token: string): Promise<void> {
    try {
      if (!db.isTracking() && !(await readMeta())) return;
      await api.setPushToken(token);
    } catch {
      // offline or removed: the next app start sends it again
    }
  }

  return {
    getStatus: () => status,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    requestSync,
    syncNow: runSync,
    syncFromPing,
    sendPushToken,
    startCloud,
    createShop,
    joinShop,
    recoverShop,
    cancelRecover,
    leaveCloud,
    deleteCloudData,
    forgetPinAndWipe,
  };
}

export type Cloud = ReturnType<typeof makeCloud>;
