# Cloud Backup and Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opt-in cloud sync: any shopkeeper signs in with Google, their books go to a Cloudflare Worker + D1, and every phone of the shop stays in step while still working offline.

**Architecture:** A new `server/` Cloudflare Worker (TypeScript, D1, `jose`) exposes auth, invite/join, push/pull and delete endpoints, with every query scoped by the device's shop. The phone keeps SQLite as the source of truth, marks changed rows `dirty`, pushes them in chunks and pulls by a per-shop sequence cursor; merge is per record, newer `updatedAt` wins, ties go to the server.

**Tech Stack:** Cloudflare Workers, D1, wrangler, `jose`, vitest + `@cloudflare/vitest-pool-workers`; Expo SDK 58, expo-sqlite, `expo-secure-store`, `@react-native-google-signin/google-signin`, `react-native-qrcode-svg`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-cloud-sync-design.md`

## Global Constraints

- Free plan only: no Durable Objects, no paid features. Each Worker invocation stays under 50 D1 queries; each D1 query under 100 bound parameters.
- Record stores on the wire: `entries, parties, cheques, categories, products, accounts, stockCounts, handwritten, shop`. Anything else gets 400.
- One record ≤ 1,000,000 bytes of `data`; one push request ≤ 1,500,000 bytes of record data and ≤ 200 records (lowered from the spec's 4 MB: a D1 bound value is at most 2 MB, and push sends the batch as one JSON parameter).
- Clock clamp: server stores `min(updatedAt, now + 300_000)`.
- Invite code: 16 random bytes, base32 or hex text, valid 10 min, single use, stored as SHA-256. Device token: 32 random bytes, stored as SHA-256.
- Join rate limit: at most 10 failed join attempts per Google account per hour, then 429.
- Pull page: at most 200 records.
- Sync timing: after a local change (debounced 3 s), on app foreground, every 30 s while foreground; backoff 30 s → 60 → 120 → 300 s max on failure.
- `demo: true` records never leave the phone.
- Shared settings keys: `businessName`, `shop`, `productGroups`. All other settings stay per phone.
- Every request sends `X-App-Build: <android versionCode>`; server answers 426 when it is below env `MIN_APP_BUILD`.
- Error body is always `{"error": "<code>"}` with codes: `unauthorized`, `bad_request`, `too_large`, `invite_invalid`, `rate_limited`, `update_required`, `not_found`.
- Turkish UI copy, large type, the existing `ui/` components and theme. No English strings on screen.
- Heavy jobs (Gradle, emulator) run one at a time in capped `systemd-run` units, never together.

## Review Focus

1. **Same record edited on two phones, one offline for days.** The newer `updatedAt` wins on both phones, and records nobody touched twice are all kept. Pinned in Task 4 (`merges a days-old offline edit`) and Task 3 (`older push does not overwrite newer`).
2. **An edit made while its push is in flight.** It must stay dirty and go out next time. Pinned in Task 4 (`edit during push stays dirty`).
3. **A handwritten receipt whose ink is over 1 MB.** It is reported and skipped, never retried forever, and the rest still sync. Pinned in Task 4 (`oversize record is skipped and reported`) and Task 3 (`oversize record rejected`).
4. **A phone whose clock is a year ahead.** It cannot win every later merge. Pinned in Task 3 (`future updatedAt is clamped`).
5. **Joining a shop from a phone that already has real books.** A backup file is written first, and if writing it fails the join stops with nothing replaced. Pinned in Task 6 (`join aborts when backup write fails`).

---

### Task 1: Server scaffold, schema, authentication

**Files:**
- Create: `server/package.json`, `server/tsconfig.json`, `server/wrangler.toml`, `server/vitest.config.ts`, `server/migrations/0001_init.sql`
- Create: `server/src/auth.ts`, `server/src/http.ts`, `server/src/index.ts`
- Test: `server/test/auth.test.ts`, `server/test/helpers.ts`

**Interfaces:**
- Produces:
  - `interface Env { DB: D1Database; GOOGLE_CLIENT_ID: string; MIN_APP_BUILD: string }`
  - `interface Deps { jwks: JWTVerifyGetKey; now(): number }`
  - `interface GoogleUser { sub: string; email: string; name: string }`
  - `verifyGoogleToken(token: string, audience: string, jwks: JWTVerifyGetKey): Promise<GoogleUser | null>`
  - `interface DeviceCtx { deviceId: string; shopId: string; sub: string }`
  - `authDevice(req: Request, env: Env, now: number): Promise<DeviceCtx | null>`: reads `Authorization: Bearer`, looks up `token_hash`, rejects revoked, updates `last_seen`
  - `newSecret(bytes: number): string` (hex), `sha256Hex(s: string): Promise<string>`
  - `json(body: unknown, status?: number): Response`, `fail(status: number, code: string): Response`
  - `makeHandler(deps: Deps): (req: Request, env: Env) => Promise<Response>`: router with the version gate; the default export uses `createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))` and `Date.now`
  - test helper `googleToken(claims: Partial<{sub,email,name,aud,iss,exp}>): Promise<string>` plus `testDeps`, signing with a key pair generated by `jose` and served through `createLocalJWKSet`

- [ ] **Step 1: Scaffold.** `server/package.json` with scripts `test: vitest run`, `typecheck: tsc --noEmit`, `deploy: wrangler deploy`, `db:migrate:local`, `db:migrate:remote`. Deps: `jose`. Dev deps: `wrangler`, `@cloudflare/vitest-pool-workers`, the `vitest` version that package peers on, `@cloudflare/workers-types`, `typescript`. `wrangler.toml`: `name = "kara-kapli-sync"`, `main = "src/index.ts"`, a `[[d1_databases]]` binding `DB` named `kara-kapli` (placeholder id, filled in Task 9), `[vars] MIN_APP_BUILD = "15"`, `GOOGLE_CLIENT_ID = ""`. `vitest.config.ts` uses `defineWorkersConfig` and applies `migrations/` to the test D1 (`readD1Migrations` + `applyD1Migrations` in a setup file).
- [ ] **Step 2: Migration `0001_init.sql`.** Write the spec's tables (`shops`, `members`, `devices`, `invites`, `records` + index `records_pull(shop_id, seq)`) plus `join_attempts(sub TEXT, at INTEGER)` with an index on `(sub, at)`. `records.deleted` is `INTEGER NOT NULL DEFAULT 0`. Add foreign keys to `shops(id)` with `ON DELETE CASCADE` on every child table.
- [ ] **Step 3: Write failing tests** in `auth.test.ts`:
  - `accepts a valid Google token`: returns `{sub:'g1', email:'a@b.c', name:'Ali'}`
  - `rejects wrong audience`, `rejects expired`, `rejects wrong issuer` (`iss` must be `accounts.google.com` or `https://accounts.google.com`): each returns `null`
  - `authDevice rejects unknown, revoked and missing tokens`: `null` for each
  - `authDevice accepts a live token and updates last_seen`: insert a shop + device row with `sha256Hex('tok')`, call with `Bearer tok`, expect the ctx and `last_seen = now`
  - `old app build gets 426`: `makeHandler(testDeps)` on any route with `X-App-Build: 14` and `MIN_APP_BUILD = "15"` gives status 426, `{error:'update_required'}`
  - `unknown route gives 404 not_found`
- [ ] **Step 4: Run** `cd server && npm test`. Expected: FAIL (modules missing).
- [ ] **Step 5: Implement** `auth.ts`, `http.ts` and `index.ts` (router: method + path → handler; the version gate runs before routing; a missing `X-App-Build` counts as 0).
- [ ] **Step 6: Run** `npm test && npm run typecheck`. Expected: all pass, no type errors.
- [ ] **Step 7: Commit** `server/` with the message "Sync server: scaffold, schema, Google and device auth".

### Task 2: Shops, invites, join, devices, delete

**Files:**
- Create: `server/src/shops.ts`
- Modify: `server/src/index.ts` (routes)
- Test: `server/test/shops.test.ts`

**Interfaces:**
- Consumes: Task 1's `verifyGoogleToken`, `authDevice`, `newSecret`, `sha256Hex`, `json`, `fail`, `Deps`, `Env`.
- Produces (HTTP):
  - `POST /v1/shops` (Bearer Google ID token, body `{label: string}`) → 201 `{shopId, deviceId, token}`
  - `POST /v1/invites` (Bearer device) → 201 `{code, expiresAt}`
  - `POST /v1/join` (Bearer Google ID token, body `{code, label}`) → 201 `{shopId, deviceId, token}`. A wrong, used or expired code gives 404 `invite_invalid`; the 11th failure within an hour gives 429 `rate_limited`. A Google account that is already a member just gets a new device.
  - `GET /v1/devices` (Bearer device) → `{devices: {id, label, name, email, lastSeen, self}[]}` (not revoked)
  - `DELETE /v1/devices/:id` (Bearer device) → 204; 404 when the id is not in the caller's shop
  - `DELETE /v1/shop` (Bearer device) → 204; cascades every row of the shop

- [ ] **Step 1: Write failing tests** in `shops.test.ts`:
  - `create shop returns a working token`: create, then `GET /v1/devices` with it lists one device with `self: true`
  - `bad Google token cannot create a shop`: 401 `unauthorized`
  - `invite then join adds a second device`: the second token's `GET /v1/devices` shows 2
  - `invite is single use`: a second join with the same code gives 404 `invite_invalid`
  - `invite expires after 10 minutes`: `now` advanced by 600_001 ms gives 404
  - `join is rate limited`: 10 bad codes give 404, the 11th gives 429
  - `removed device gets 401`: device A deletes device B, then B's call gives 401
  - `cannot remove a device of another shop`: 404
  - `delete shop removes everything`: afterwards both tokens give 401, and `SELECT count(*)` from `records`, `members`, `devices`, `invites` for that shop is 0
  - `oversize label is trimmed to 60 characters`
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `shops.ts`. Use one `DB.batch([...])` per mutation so each one is atomic. Turn on `PRAGMA foreign_keys` if D1 needs it for cascades; otherwise delete child rows explicitly in the same batch.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "Sync server: shops, QR invites, join, phones list, delete".

### Task 3: Push and pull

**Files:**
- Create: `server/src/sync.ts`
- Modify: `server/src/index.ts`
- Test: `server/test/sync.test.ts`

**Interfaces:**
- Produces:
  - `interface WireRecord { store: string; id: string; data: string; updatedAt: number; deleted: boolean }` (`data` is the record's JSON text)
  - `POST /v1/sync/push` body `{records: WireRecord[]}` → `{accepted: number, rejected: {store, id, reason: 'too_large' | 'bad_store'}[]}`. A body over 1.5 MB or over 200 records gives 413 `too_large`.
  - `GET /v1/sync/pull?since=<int>` → `{records: (WireRecord & {seq:number})[], cursor: number, more: boolean}`

- [ ] **Step 1: Write failing tests** in `sync.test.ts` (two shops A and B, devices made through the Task 2 routes):
  - `push then pull round-trips records`: push 3 and pull from 0. All 3 come back with increasing `seq`; `cursor` is the last `seq`; `more` is false.
  - `older push does not overwrite newer`: push `updatedAt: 200`, then the same id with `100`. The pull holds the 200 version, and the second push has `accepted: 0`.
  - `tie keeps the server copy`: same `updatedAt`, different `data`; the first data stays.
  - `future updatedAt is clamped`: push `now + 365 days`; the pulled `updatedAt` is `now + 300_000`.
  - `oversize record rejected`: one record of 1,000,001 bytes among 2 small ones gives `accepted: 2` and a `rejected` entry with `too_large`.
  - `unknown store rejected` with `bad_store`.
  - `shops are isolated`: B pushes the same `store/id` as A; A's pull never sees B's data, and A's push never changes B's row.
  - `pull pages at 200`: push 250 (two pushes), then pull from 0 gives 200 with `more: true`, then 50 with `more: false`.
  - `pull after cursor returns only newer changes`.
  - `deleted flag round-trips`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `sync.ts`. First validate in the Worker: sizes, stores, clamp. Then write all accepted rows in **one** `DB.batch` of two statements, so the record count never touches the 100-parameter limit:

```sql
-- 1: reserve n sequence numbers
UPDATE shops SET seq = seq + ?2 WHERE id = ?1;
-- 2: upsert from one JSON parameter; key is the array index
INSERT INTO records (shop_id, store, id, data, updated_at, deleted, seq)
SELECT ?1, j.value->>'store', j.value->>'id', j.value->>'data', j.value->>'updatedAt', j.value->>'deleted',
       (SELECT seq FROM shops WHERE id = ?1) - ?2 + j.key + 1
FROM json_each(?3) AS j WHERE true
ON CONFLICT (shop_id, store, id) DO UPDATE SET
  data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq
WHERE excluded.updated_at > records.updated_at;
```

   `accepted` = `meta.changes` of statement 2. Gaps in `seq` are fine. Pull: `SELECT ... WHERE shop_id = ? AND seq > ? ORDER BY seq LIMIT 200`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "Sync server: push and pull with per-record merge".

### Task 4: Phone sync core (pure) and API client

**Files:**
- Create: `mobile/src/lib/sync.ts`, `mobile/src/lib/cloudApi.ts`
- Test: `mobile/src/lib/sync.test.ts`, `mobile/src/lib/cloudApi.test.ts`

**Interfaces:**
- Consumes: Task 3's wire shapes (redeclare `WireRecord` in `sync.ts`; the phone does not import from `server/`).
- Produces:
  - `type SyncStoreName = RecordStore | 'shop'`
  - `SHARED_SETTINGS_KEYS = ['businessName', 'shop', 'productGroups'] as const`
  - `toWire(store: RecordStore, r: {id: string; updatedAt: number; deletedAt?: number | null; demo?: boolean}): WireRecord | null` (null for demo)
  - `shopSettingsWire(s: Settings): WireRecord | null` (uses `s.sharedUpdatedAt`; null when it is unset)
  - `mergeShopSettings(local: Settings, w: WireRecord): Settings | null` (null when local is newer)
  - `takeRemote(local: {updatedAt: number} | undefined, remote: WireRecord): boolean` (`!local || remote.updatedAt >= local.updatedAt`)
  - `chunkForPush(recs: WireRecord[], maxBytes = 1_500_000, maxCount = 200): {chunks: WireRecord[][]; oversize: WireRecord[]}` (a record over 1,000,000 bytes goes to `oversize`)
  - `interface SyncPort { getDirty(): Promise<WireRecord[]>; markClean(sent: WireRecord[]): Promise<void>; applyRemote(recs: WireRecord[]): Promise<number>; getCursor(): Promise<number>; setCursor(n: number): Promise<void> }`
  - `syncOnce(port: SyncPort, api: Pick<CloudApi, 'push' | 'pull'>): Promise<{pushed: number; pulled: number; oversize: number}>`: push every chunk, `markClean` each chunk after its push succeeds, then pull until `more` is false, `applyRemote` each page and `setCursor` after each page
  - `class CloudError extends Error { status: number; code: string }`
  - `createCloudApi(o: {baseUrl: string; appBuild: number; fetch: typeof fetch; deviceToken(): Promise<string | null>}): CloudApi` with `createShop(googleIdToken, label)`, `join(googleIdToken, code, label)`, `invite()`, `devices()`, `removeDevice(id)`, `deleteShop()`, `push(recs)`, `pull(since)`, all shaped per Tasks 2–3. A network failure throws `CloudError(0, 'offline')`.
- Also add `sharedUpdatedAt?: number` to `Settings` in `mobile/src/lib/types.ts`.

- [ ] **Step 1: Write failing tests** in `sync.test.ts`:
  - `demo records are not sent`: `toWire('entries', {..., demo: true})` is `null`
  - `toWire marks deleted from deletedAt`
  - `takeRemote: newer and equal remote win, older loses`
  - `merges a days-old offline edit`: a fake port holds record X at `updatedAt` 5 (dirty) and Y at 1; the remote has X at 3 and Y at 9. After `syncOnce`, X stays at 5 and was pushed, and Y is at 9.
  - `edit during push stays dirty`: the fake port's `markClean` only clears rows whose `updatedAt` equals the sent one. The record is edited to `updatedAt` 7 inside the fake `api.push`, and after `syncOnce` `getDirty()` still returns it at 7.
  - `oversize record is skipped and reported`: `syncOnce` returns `oversize: 1`, the other records are pushed, and no exception is thrown.
  - `cursor advances page by page`: a fake pull returns two pages, and `setCursor` is called with each page's cursor.
  - `shop settings merge only shared keys`: the remote changes `businessName` and carries `theme`; `theme` is not taken.
  - `chunkForPush respects 200 and 1.5 MB`
- [ ] **Step 2: Write failing tests** in `cloudApi.test.ts` with a fake `fetch`: it sends `Authorization: Bearer <device token>` and `X-App-Build`; it maps `{error:'update_required'}` with status 426 to `CloudError(426,'update_required')`; a rejected fetch becomes `CloudError(0,'offline')`.
- [ ] **Step 3: Run** `cd mobile && npx vitest run src/lib/sync.test.ts src/lib/cloudApi.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** both files with no React Native or expo imports, so vitest runs them in node.
- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: all pass, including the existing suites.
- [ ] **Step 6: Commit** with the message "Sync core: merge rules, outbox chunks, API client".

### Task 5: Local database and store integration

**Files:**
- Modify: `mobile/src/lib/db.ts`, `mobile/src/lib/store.ts`
- Test: `mobile/src/lib/sync.test.ts` (add to it), plus a manual check in Task 9

**Interfaces:**
- Consumes: Task 4's `SyncPort`, `WireRecord`, `takeRemote`, `toWire`, `shopSettingsWire`, `mergeShopSettings`.
- Produces:
  - `db.ts`: `setTracking(on: boolean, onChange?: () => void): void` (`put()` and a shared-settings save call `onChange` after writing, so `cloud.ts` can schedule a sync without `store.ts` importing it), `markAllDirty(): Promise<void>`, `syncPort(): SyncPort` (implements every method against SQLite; `getDirty` skips demo rows by parsing `data`, and adds the shop settings record when `meta.shopDirty = '1'`), `getMeta(key): Promise<string | null>`, `setMeta(key, value | null): Promise<void>`
  - `store.ts`: `reload(): Promise<void>` (re-reads the db into state, keeping per-phone settings), and `isCloudOn(): boolean` (from state)
- Migration: in `db()`, after `CREATE TABLE`, add `dirty` when `PRAGMA table_info(records)` lacks it: `ALTER TABLE records ADD COLUMN dirty INTEGER NOT NULL DEFAULT 0`.

- [ ] **Step 1: Write a failing test** `applyRemote keeps a newer dirty local row` against an in-memory `SyncPort` reference implementation, `memoryPort()`, exported from `sync.ts` for tests. It must follow the same rules `db.syncPort()` does. Run it and confirm it fails.
- [ ] **Step 2: Implement `memoryPort()`**, then implement `db.syncPort()` to the same rules. `applyRemote` runs in one transaction and writes with `dirty = 0`; it skips a row only when the local `updated_at` is newer. A `shop`/`settings` record goes through `mergeShopSettings` into `meta.settings` instead of `records`. `markClean` is `UPDATE records SET dirty = 0 WHERE store = ? AND id = ? AND updated_at = ?`.
- [ ] **Step 3: Wire `put()`** so it writes `dirty = tracking ? 1 : 0`.
- [ ] **Step 4: Wire `updateSettings`** so that when the patch touches a `SHARED_SETTINGS_KEYS` key and tracking is on, it sets `sharedUpdatedAt = Date.now()` and `meta.shopDirty = '1'`.
- [ ] **Step 5: Change `init()`** so it does not seed default categories while `meta.cloud` is set (a phone that was interrupted mid-join must not push duplicate categories).
- [ ] **Step 6: Guard `wipeEverything()` and `replaceData()`.** Each throws `new Error('Önce buluttan ayrılın')` while cloud is on. The screens that call them already show caught errors, so check each caller and add an alert where one doesn't.
- [ ] **Step 7: Run** `npm test && npm run typecheck && npm run lint`. Expected: all pass.
- [ ] **Step 8: Commit** with the message "Local db tracks changes for cloud sync".

### Task 6: Cloud wiring: sign-in, connect, join, loop, leave

**Files:**
- Create: `mobile/src/lib/cloud.ts`
- Modify: `mobile/package.json` (`npx expo install expo-secure-store @react-native-google-signin/google-signin react-native-qrcode-svg`), `mobile/app.json` (google-signin plugin, `extra.cloud = {apiUrl, googleWebClientId}`), `mobile/src/app/_layout.tsx` (start the loop after `init()`)
- Test: `mobile/src/lib/cloud.test.ts`

**Interfaces:**
- Consumes: Task 4's `createCloudApi`, `syncOnce`, `CloudError`; Task 5's `db.setTracking`, `markAllDirty`, `syncPort`, `getMeta/setMeta`, `store.reload`; `backup.makeBackup`.
- Produces:
  - `type CloudStatus = {state: 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'removed'; lastSyncAt: number | null; pending: number; oversize: number; message: string | null}`
  - `useCloudStatus(): CloudStatus`
  - `createShop(): Promise<void>`: Google sign-in → API `createShop` → token into secure store → `meta.cloud = {shopId, deviceId, cursor: 0}` → `setTracking(true, requestSync)` → `markAllDirty()` → set `sharedUpdatedAt = now` and `meta.shopDirty = '1'` → sync now
  - `joinShop(code: string): Promise<{backupPath: string | null}>`: Google sign-in → API `join` → if the phone holds any non-demo record, write `makeBackup(...)` JSON to `documentDirectory + 'yedekler/katilmadan-once-<yyyy-mm-dd>.json'` (if that fails, throw and stop) → `replaceAll(empty, per-phone settings kept)` → save meta and token → tracking on → pull from 0 → `reload()`
  - `leaveCloud(): Promise<void>`: clear token and meta, tracking off, local data kept
  - `deleteCloudData(): Promise<void>`: API `deleteShop` then `leaveCloud()`
  - `requestSync(): void` (debounced 3 s; passed as `onChange` to `db.setTracking`)
  - `startCloud(): () => void`: reads meta and starts timers and the AppState listener per Global Constraints. On `CloudError` 401 it runs `leaveCloud()` and sets status `removed`; on 426 it sets status `error` with message `'Uygulamayı güncelleyin'`; 0 or 5xx mean offline + backoff.
  - The google-signin library, secure store and file system are passed into a `makeCloud(deps)` factory, so tests inject fakes; `cloud.ts` exports the instance built from real deps.
- [ ] **Step 1: Write failing tests** in `cloud.test.ts` with fake deps:
  - `join aborts when backup write fails`: the phone has a non-demo entry and the fake file write throws, so `joinShop` rejects, `replaceAll` was never called, and no token was stored
  - `join on an empty phone writes no backup`
  - `401 during sync leaves the cloud and keeps local data`: status becomes `removed`, the token is cleared, `replaceAll` is not called
  - `426 shows update message`
  - `offline backs off 30 → 60 → 120 → 300 → 300 s` (fake timers)
  - `createShop marks everything dirty and syncs`
- [ ] **Step 2: Run** `npx vitest run src/lib/cloud.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `cloud.ts`, install the deps, and add the app.json entries (`apiUrl` and `googleWebClientId` are empty strings until Task 9; while `apiUrl` is empty, the Bulut screen shows the section as not yet available).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "Cloud: Google sign-in, create/join/leave, background sync loop".

### Task 7: Bulut screen and home warning

**Files:**
- Create: `mobile/src/app/ayarlar/bulut.tsx`, `mobile/src/ui/CloudQr.tsx`
- Modify: `mobile/src/app/ayarlar/index.tsx` (a "Bulut yedek" row above the backup section, with a status line under it), `mobile/src/app/(tabs)/index.tsx` (warning)

**Interfaces:**
- Consumes: Task 6's `useCloudStatus`, `createShop`, `joinShop`, `leaveCloud`, `deleteCloudData`, and the `CloudApi` `invite/devices/removeDevice` methods exposed from `cloud.ts`; `ui/BarcodeScanner` (`onScan` returns a `ScanOutcome`; accept only text starting with `kk-join:`).
- QR content: `kk-join:<code>`.
- Copy (exact):
  - Off: title "Bulut yedek"; body "Defteriniz internette de saklanır. Telefon kaybolsa da kaybolmaz, dükkândaki öbür telefonlar da aynı defteri görür. İsterseniz açın, istediğiniz zaman kapatın."; buttons "Yeni dükkân aç" and "Dükkâna katıl (QR okut)"; link "Gizlilik" → `https://hesap-defteri-zeta.vercel.app/gizlilik`
  - Status: "Buluta kaydedildi · <göreli zaman>" / "Gönderilmeyi bekleyen <n> kayıt" / "İnternet yok, bağlanınca gönderilecek" / "Bu telefon buluttan çıkarıldı" / "Uygulamayı güncelleyin" / when oversize > 0: "<n> elle fiş buluta sığmadı, bu telefonda duruyor"
  - On: "Telefon ekle" (opens the QR with "Öbür telefonda Ayarlar → Bulut yedek → Dükkâna katıl'a basıp bu kodu okutun. Kod 10 dakika geçerli."), phones list with "Çıkar" (confirm dialog "<label> buluttan çıkarılsın mı?"), "Buluttan ayrıl" (confirm: "Bu telefon buluta bağlı olmaktan çıkar. Defter bu telefonda kalır."), "Buluttaki verileri sil" (two-step confirm: "Buluttaki defter tamamen silinir. Telefonlardaki kopyalar kalır. Emin misiniz?")
  - Join with existing books, before scanning: "Bu telefondaki defter, katıldığınız dükkânın defteriyle değiştirilecek. Önce bu telefona bir yedek alınır."
  - Home warning, shown only when cloud is on and `lastSyncAt` is older than 24 h: "Bulut 1 günden uzun süredir güncellenmedi" with a "Bak" button → `/ayarlar/bulut`
- [ ] **Step 1: Build the screen and the QR component** from the existing `ui/` pieces (`shell`, `Btn`, `rows`, `feedback` dialogs), following the theme and DESIGN.md.
- [ ] **Step 2: Run** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 3: Check it** in a debug build on the emulator with `apiUrl` pointed at `wrangler dev` (from Task 9's local setup), alone and with no Gradle build running. Look at off, create, the phones list, the QR and leave. Take a screenshot of each state.
- [ ] **Step 4: Commit** with the message "Bulut yedek screen, QR join, home warning".

### Task 8: Honest copy: privacy page and "stays on your phone" claims

**Files:**
- Create: `site/gizlilik.html` (served at `/gizlilik`; add the route in `site/vercel.json` if the existing config needs it)
- Modify: `site/index.html` (lines 7, 12, 95, 246–250, 281, 299: keep "telefonunuzda kalır" as the default, and add "Bulut yedeği açarsanız internette de saklanır"), `README.md:120`, `mobile/src/app/ayarlar/index.tsx:219`, the comment in `mobile/src/lib/update.ts:10`

- [ ] **Step 1: Write `gizlilik.html`** in the site's existing style. It is a KVKK aydınlatma metni covering: what is stored (defter kayıtları, Google adı ve e-postası, telefon adı); where (Cloudflare, EU location); why (yedek ve telefonlar arası eşitleme); that it is opt-in; how to delete ("Buluttaki verileri sil"); and that nothing is shared with anyone else. Contact: the address on the existing site. If there is none, ask the user which e-mail to publish.
- [ ] **Step 2: Update each listed line** so that no copy claims data never leaves the phone without the "unless Bulut is on" condition.
- [ ] **Step 3: Check** with `grep -rn "internete gönderilmez\|telefonunuzda kalır\|There is no backend" site README.md mobile/src`. Expected: every hit carries the condition.
- [ ] **Step 4: Commit** with the message "Privacy page and copy for optional cloud backup".

### Task 9: Deploy, two-phone test, release

**Files:**
- Modify: `server/wrangler.toml` (real D1 `database_id`, `GOOGLE_CLIENT_ID`), `mobile/app.json` (`extra.cloud`, version bump)

- [ ] **Step 1: User actions.** These are outward-facing, so ask the user to do them:
  - `! cd server && npx wrangler login`
  - In Google Cloud console: an OAuth consent screen (external, app name "Hesap Defteri"), a **Web** client ID (goes into `GOOGLE_CLIENT_ID` and `googleWebClientId`), and an **Android** client ID for package `com.karakapli.defter` with the SHA-1 of the release keystore. Get the SHA-1 with `keytool -list -v` on the keystore from `android/app` `kkProps.storeFile`.
- [ ] **Step 2: Create the database.** Run `npx wrangler d1 create kara-kapli --location weur`, put the id into `wrangler.toml`, then run `npm run db:migrate:remote`.
- [ ] **Step 3: Deploy.** Run `npm run deploy`, then check with `curl -s -H 'X-App-Build: 15' https://<worker>/v1/devices`. Expected: 401 `{"error":"unauthorized"}`.
- [ ] **Step 4: Point the app at it.** Set `extra.cloud.apiUrl` and `googleWebClientId`, and bump the app to 1.8.0 / versionCode 15.
- [ ] **Step 5: Two-phone test.** Use a release APK on a real phone plus the emulator, never together with a Gradle run:
  1. Create a shop on A with real-looking data.
  2. Join on B by QR; B matches A.
  3. Put both offline, add a sale on each, and edit the same customer's phone number on both, B last.
  4. Go back online. Both phones show both sales, and the customer has B's number.
  5. Remove B from A; B shows "Bu telefon buluttan çıkarıldı" and keeps its books.
  6. Delete the cloud data from A.
- [ ] **Step 6: Release.** Once the test passes, commit, push and run `scripts/release.sh`.
