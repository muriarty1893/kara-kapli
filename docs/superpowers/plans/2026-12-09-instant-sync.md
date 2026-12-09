# Instant Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A change saved on one phone reaches the shop's other phones within seconds, with their app open, in the background or closed.

**Architecture:** After an accepted push, the Worker sends a data-only FCM message (`{t:'sync'}`) to the shop's other active phones. The phone runs one sync on it: through a foreground listener when open, through an `expo-task-manager` task in headless JS when not. The 30-second poll stays as the fallback.

**Tech Stack:** Cloudflare Worker + D1 + `jose` (server); Expo SDK 58, `expo-notifications`, `expo-task-manager` (phone); FCM HTTP v1.

**Spec:** `docs/superpowers/specs/2026-12-09-instant-sync-design.md`

## Global Constraints

- The FCM message never carries ledger data: `data: {t: 'sync'}` only, and no `notification` block.
- FCM message: `android: {priority: 'HIGH', collapse_key: 'sync', ttl: '600s'}`.
- FCM scope `https://www.googleapis.com/auth/firebase.messaging`; token endpoint `https://oauth2.googleapis.com/token`; send endpoint `https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`.
- Worker secret name: `FCM_SERVICE_ACCOUNT`. Missing secret → no FCM calls, no errors.
- Push token max length 4096; longer → 400 `bad_request`.
- Any push failure on the phone is swallowed; the phone keeps polling. The app never asks for notification permission and never shows a notification.
- Only `mobile/src/lib/push.ts` imports `expo-notifications` / `expo-task-manager`; `cloudCore.ts` stays free of React Native imports (vitest runs it in node).
- Install phone deps with `npx expo install`. Never edit `mobile/android/` by hand.
- Heavy jobs (Gradle, emulator) follow the systemd-run caps in `mobile/scripts/release.sh`; never run both at once.
- Phone release: version 1.9.0.

## Review Focus

- A phone that re-joins (same physical phone, new device row) keeps an old row with the same FCM token → it must be pinged once, not twice. Task 1 test: storing a token clears it on any other row.
- The sender must never ping itself, and revoked phones must never be pinged. Task 2 tests.
- A push whose records were all rejected or unchanged (`accepted: 0`) must not ping anyone, or two phones would ping each other forever. Task 2 test.
- A ping arriving while a sync is already running must not start a second concurrent sync. Task 3 test.
- A ping reaching a phone that left the cloud must change nothing on it. Task 3 test (no meta → no sync, tracking stays off).

---

### Task 1: Server: push-token column and route, handler plumbing

**Files:**
- Create: `server/migrations/0002_push.sql`, `server/test/push.test.ts`
- Modify: `server/src/index.ts` (Env, Deps, Handler, route), `server/src/shops.ts` (new handler), `server/test/helpers.ts` (testDeps gets `fetch`), `server/test/env.d.ts` if Env typing needs it

**Interfaces:**
- Produces: `Env.FCM_SERVICE_ACCOUNT?: string`; `Deps.fetch: typeof fetch`; `Handler = (req, env, deps, params, ctx: ExecutionContext) => Promise<Response>`; route `'PUT /v1/devices/me/push': setPushToken`; column `devices.push_token TEXT`.
- Note: the router matches literal segments before `:id` params, or `me` must not be captured by `DELETE /v1/devices/:id`. Only `PUT` exists for `/me/push`, so check the matcher handles the 4-segment path.

- [ ] **Step 1:** Migration `0002_push.sql`: `ALTER TABLE devices ADD COLUMN push_token TEXT;`
- [ ] **Step 2: Failing tests** in `push.test.ts`:
  - `PUT /v1/devices/me/push {token:'tok-a'}` with a device token → 204; the row's `push_token` is `'tok-a'`.
  - `{token: null}` → 204; `push_token` is NULL.
  - Token of 4097 chars → 400 `{error:'bad_request'}`; token not a string or null → 400.
  - No/unknown device token → 401.
  - Device A stores `'tok-x'`, then device B (any shop) stores `'tok-x'` → A's `push_token` is NULL, B's is `'tok-x'`.
- [ ] **Step 3: Run** `cd server && npm test`. Expected: FAIL.
- [ ] **Step 4: Implement.** `setPushToken` in `shops.ts` uses `authDevice`, then one `DB.batch`: clear `push_token` on other rows with that token (when not null), set it on this row. Add `ctx` to `Handler` and pass it from the default export's `fetch(req, env, ctx)`; real deps get `fetch: (...a) => fetch(...a)`.
- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 6: Commit** "Server: store each phone's FCM push token".

### Task 2: Server: FCM client and notify after push

**Files:**
- Create: `server/src/fcm.ts`, `server/test/fcm.test.ts`
- Modify: `server/src/sync.ts` (push handler), `server/test/sync.test.ts` (tests below may live here or in `fcm.test.ts`)

**Interfaces:**
- Consumes: Task 1's `Deps.fetch`, `Handler` ctx, `devices.push_token`.
- Produces: `notifyShop(env: Env, deps: Deps, shopId: string, exceptDeviceId: string): Promise<void>` (never rejects); `resetFcmCache(): void` for tests.

- [ ] **Step 1: Failing tests** (fake `deps.fetch` that records calls; answers the token endpoint with `{access_token:'at-1', expires_in:3600}` and the send endpoint with 200 `{}`; a test service account built from a generated RSA key with `project_id: 'p1'`):
  - Shop with A (sender), B (token `tb`), C (token `tc`), D (revoked, token `td`), E (no token): a push from A with one new record → send called for `tb` and `tc` only, at `.../v1/projects/p1/messages:send` with `Authorization: Bearer at-1`; each body equals `{message:{token, data:{t:'sync'}, android:{priority:'HIGH', collapse_key:'sync', ttl:'600s'}}}`.
  - A push with `accepted: 0` (all records older than stored) → no fetch calls.
  - Two pushes → the token endpoint is called once (cached).
  - Send for `tb` answers 404 `{error:{status:'NOT_FOUND', details:[{errorCode:'UNREGISTERED'}]}}` → B's `push_token` becomes NULL; C keeps its token. Same for 400 with `errorCode: 'INVALID_ARGUMENT'`.
  - Send answers 500 → push still returned 200 to the phone; tokens unchanged.
  - No `FCM_SERVICE_ACCOUNT` → no fetch calls.
  - Tests await the `ctx.waitUntil` promises (collect them in a fake ctx) before asserting.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `fcm.ts`.** Parse the secret JSON (`client_email`, `private_key`, `project_id`); sign the JWT with `jose` `importPKCS8` + `SignJWT` (`iss`/`sub` = client_email, `aud` = token endpoint, `scope`, 1-hour exp); POST `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=…`; cache `{token, expiresAt}` at module scope until 5 minutes before expiry. Send all tokens with `Promise.allSettled`; clear tokens per the error rule in one statement. Log failures without tokens.
- [ ] **Step 4:** In `push`, after the batch, when accepted > 0: `ctx.waitUntil(notifyShop(env, deps, shopId, deviceId))`.
- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 6: Commit** "Server: wake the shop's other phones through FCM after a push".

### Task 3: Phone core: ping sync, token upload, single init

**Files:**
- Modify: `mobile/src/lib/cloudCore.ts`, `mobile/src/lib/cloudApi.ts`, `mobile/src/lib/store.ts`, `mobile/src/app/_layout.tsx`, `mobile/src/lib/cloud.ts`
- Test: `mobile/src/lib/cloud.test.ts`, `mobile/src/lib/cloudApi.test.ts`

**Interfaces:**
- Produces: `CloudApi.setPushToken(token: string | null): Promise<void>` (`PUT /v1/devices/me/push`, device auth); `cloud.syncFromPing(): Promise<void>` (never rejects); `cloud.sendPushToken(token: string): Promise<void>` (no-op when cloud is off, swallows errors); `store.initOnce(): Promise<void>`; `cloud.ts` exports `syncFromPing` and `sendPushToken`. `cloudCore` gets an optional `onEnrolled?: () => void` dep, called at the end of `enrol` (Task 4 hooks push registration onto it).

- [ ] **Step 1: Failing tests** in `cloud.test.ts` (existing fake deps):
  - With meta set and tracking off, `syncFromPing()` turns tracking on and calls `api.push`/`api.pull` once.
  - With no meta, `syncFromPing()` makes no API call and tracking stays off.
  - After a failed sync (backoff active), `syncFromPing()` syncs right away.
  - While a sync is in flight (pull held on a deferred), `syncFromPing()` starts no second request, and its promise settles only after the held sync finishes.
  - `sendPushToken('t')` with cloud off makes no call; with cloud on calls `api.setPushToken('t')`; a rejecting `setPushToken` does not reject.
  - `enrol` (through `createShop`) calls `onEnrolled` once.
  - `cloudApi.test.ts`: `setPushToken('t')` sends `PUT /v1/devices/me/push` with body `{token:'t'}` and the bearer device token.
- [ ] **Step 2: Run** `cd mobile && npx vitest run src/lib/cloud.test.ts src/lib/cloudApi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `syncFromPing`: if tracking off → read meta, return if none, `setTracking(true, requestSync)`, set idle status from meta; if `running` → set `again` and await `inFlight`; else await `runSync()`. `initOnce` memoizes the `init()` promise (reset on rejection); the root layout calls `initOnce()` instead of `init()`.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npx expo lint`. Expected: tests and typecheck pass; lint shows no new errors beyond the 14 known ones from 2026-12-01.
- [ ] **Step 5: Commit** "Cloud: sync on a ping and upload the push token".

### Task 4: Phone push wiring, config, privacy copy

**Files:**
- Create: `mobile/src/lib/push.ts`, `mobile/google-services.json` (from the user)
- Modify: `mobile/package.json` (deps), `mobile/app.json` (`android.googleServicesFile`, plugin `expo-notifications`), `mobile/src/app/_layout.tsx` (import `../lib/push` first; call `registerPush()` after `startCloud()`), `mobile/src/lib/cloud.ts` (pass `onEnrolled: () => void registerPush()` without an import cycle: `push.ts` sets it through a setter exported from `cloud.ts`), `site/gizlilik.html`

**Interfaces:**
- Consumes: Task 3's `syncFromPing`, `sendPushToken`, `initOnce`.
- Produces: `SYNC_TASK = 'kk-sync-ping'`; `registerPush(): Promise<void>` (never rejects).

- [ ] **Step 1:** `npx expo install expo-notifications expo-task-manager`. Check the SDK 58 notifications docs for the exact `registerTaskAsync` task payload shape before writing the task.
- [ ] **Step 2: Write `push.ts`.** Module scope: `TaskManager.defineTask(SYNC_TASK, async () => { await initOnce(); await withTimeout(syncFromPing(), 25_000); })`, errors swallowed. `registerPush()`: if `!cloudAvailable` or cloud off → return; `setNotificationChannelAsync('sync', {name: 'Eşitleme', importance: AndroidImportance.MIN})`; `registerTaskAsync(SYNC_TASK)`; `getDevicePushTokenAsync()` → `sendPushToken(token.data)`; one `addPushTokenListener` (registered once) resends. A single `addNotificationReceivedListener` calls `syncFromPing()` when `request.content.data?.t === 'sync'`. Set `setNotificationHandler` to show nothing.
- [ ] **Step 3: Config.** `app.json`: `"googleServicesFile": "./google-services.json"` under `expo.android`, `"expo-notifications"` in plugins. Check that the prebuilt manifest does not add `POST_NOTIFICATIONS` prompts at runtime (the app never calls `requestPermissionsAsync`).
- [ ] **Step 4: Privacy.** Add to `site/gizlilik.html`, in the cloud section: "Telefonlar arası anında eşitleme için Google Firebase Cloud Messaging üzerinden içeriksiz bir uyandırma sinyali gönderilir."
- [ ] **Step 5: Run** `npm test && npx tsc --noEmit && npx expo lint`, then `npx expo prebuild --platform android --no-install` (needs `google-services.json`). Expected: pass; prebuild succeeds.
- [ ] **Step 6: Commit** "Phone: instant sync through FCM pings" (site change in the same commit or its own "Privacy: FCM wake-up signal").

### Task 5: Deploy, device test, release

- [ ] **Step 1: User actions** (spec "Setup the user does"): `google-services.json` in `mobile/`, `FCM_SERVICE_ACCOUNT` secret set. Check with `cd server && npx wrangler secret list` (names only).
- [ ] **Step 2:** `npm run db:migrate:remote`, then `npm run deploy`. Check `curl -s -X PUT -H 'X-App-Build: 15' https://kara-kapli-sync.dream-isles-online.workers.dev/v1/devices/me/push` → 401 `{"error":"unauthorized"}`.
- [ ] **Step 3: Device test** (release APK on two phones; emulator only after Gradle is done): spec Testing → Device. If data messages do not arrive with the notification permission off, note it and decide with the user.
- [ ] **Step 4: Release** with `mobile/scripts/release.sh "<Turkish notes>" 1.9.0`, after merging to `main` and pushing; commit the version bump.
