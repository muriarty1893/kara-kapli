# Instant Sync Design

## Goal

When one phone in a shop saves a change, the other phones get it within a few seconds, whether
their app is on screen, in the background, or closed. Today a phone only pulls every 30 seconds
while the app is open, and a closed app catches up only when it is opened again.

## Decisions (from the user, 2026-12-09)

- Instant delivery must also work while the app is closed, not only while it is open.
- This means Firebase Cloud Messaging (FCM). Expo's own push service is not used: the Worker talks
  to FCM directly.

## Approach

FCM carries a **wake-up signal only**, never ledger data. After the server accepts a push that
changed at least one record, it sends a data-only FCM message to every other active phone in that
shop. A phone that receives it runs one sync (pull, then push its own pending changes) through the
existing sync code.

- App on screen: the message listener calls the sync loop right away, without the 3-second debounce.
- App in the background or closed: an `expo-task-manager` background task registered with
  `Notifications.registerTaskAsync` runs one sync in headless JS.
- The 30-second poll while the app is open stays as a fallback: no Play Services, no token, an
  FCM message the OS dropped, or a force-stopped app all fall back to today's behaviour.

Rejected: a WebSocket (Durable Object) for the open app on top of FCM. FCM already reaches an app
on screen within about a second, so a second channel doubles the work for little gain.

## Server (`server/`)

- **Migration `0002_push.sql`:** `devices.push_token TEXT` (nullable).
- **`PUT /v1/devices/me/push`** (device token auth), body `{token: string | null}`: stores or clears
  this phone's FCM token. A token longer than 4096 characters gets 400 `bad_request`. Storing a
  token that another device row already has clears it there, so one phone is never pinged twice.
- **Notify after push:** when `POST /v1/sync/push` accepts at least one record, the Worker calls
  `ctx.waitUntil(notifyShop(env, shopId, exceptDeviceId))`, so the push response does not wait
  on FCM. `notifyShop` reads the shop's devices with `revoked_at IS NULL AND push_token IS NOT NULL`,
  excluding the sender, and sends one FCM HTTP v1 request per token:
  `{message: {token, data: {t: 'sync'}, android: {priority: 'HIGH', collapse_key: 'sync', ttl: '600s'}}}`.
  No `notification` block, so Android shows nothing and the app's task runs.
- **FCM errors:** a 404 `UNREGISTERED` or 400 `INVALID_ARGUMENT` for a token clears that
  device's `push_token`. Other failures are logged and dropped; the poll covers them.
- **FCM auth:** Worker secret `FCM_SERVICE_ACCOUNT` holds the Firebase service-account JSON. The
  Worker signs an RS256 JWT with `jose` (scope `https://www.googleapis.com/auth/firebase.messaging`),
  trades it at `https://oauth2.googleapis.com/token` for an access token, and caches the token in
  module memory until 5 minutes before it expires. The project id comes from the JSON.
  If the secret is missing, `notifyShop` does nothing, so local dev and tests work without it.
- **Plumbing:** `Handler` gets the `ExecutionContext` as a fifth argument; `Deps` gets a `fetch` so
  tests can fake FCM and the token endpoint.

## Phone (`mobile/`)

- **Deps:** `expo-notifications` and `expo-task-manager`, installed with `npx expo install`.
- **Config:** `app.json` gets `android.googleServicesFile: "./google-services.json"` and the
  `expo-notifications` plugin. `google-services.json` is committed: it holds no secret.
- **`src/lib/push.ts`** (the only file that imports expo-notifications):
  - At module scope: `TaskManager.defineTask(SYNC_TASK, ...)`, which, if cloud is on, runs
    `initOnce()` then `cloud.syncFromPing()` with a 25-second limit. The module is imported first from the root layout so
    the task exists when headless JS starts.
  - `registerPush()`: creates a silent channel (`importance: MIN`, which Android 13+ needs before a
    token can be fetched), calls `registerTaskAsync(SYNC_TASK)`, gets the token with
    `getDevicePushTokenAsync()` and sends it to `PUT /v1/devices/me/push`. It runs after create,
    join and recover, and on every app start while cloud is on. `addPushTokenListener` resends a
    new token. Any failure is swallowed: the phone keeps polling.
  - A foreground listener (`addNotificationReceivedListener`) calls `cloud.syncFromPing()` when
    `data.t === 'sync'`.
  - Leaving needs nothing extra: the server never pings a revoked device, and a ping that reaches a
    phone with cloud off finds no `meta.cloud` and does nothing.
- **`cloudCore.ts`:** a new `syncFromPing()` runs a sync now (the existing `runSync` already
  ignores the backoff), or waits for the running one. If tracking is not on yet (headless start,
  app closed), it reads `meta.cloud`, turns tracking on and then syncs; with no meta it does nothing.
- **`store.ts`:** `initOnce()` memoizes `init()`, so the root layout and a headless task that start
  together load the db once.
- No notification permission prompt: the app never shows a notification. If a device does not
  deliver data messages without the permission, it falls back to polling. The device test checks this.

## Privacy

Google's FCM learns that a phone of this app got a wake-up signal at a given time. It never sees
ledger data. `gizlilik.html` adds one line: "Telefonlar arası anında eşitleme için Google Firebase
Cloud Messaging üzerinden içeriksiz bir uyandırma sinyali gönderilir."

## Setup the user does (outward-facing)

1. Firebase console → Add project → choose the existing Google Cloud project that holds the
   OAuth client (`964930349678`). Add an Android app with package `com.karakapli.defter`, download
   `google-services.json` and put it at `mobile/google-services.json`.
2. Project settings → Service accounts → Generate new private key. Store it with
   `cd server && npx wrangler secret put FCM_SERVICE_ACCOUNT < <key file>`, then delete the file.
   Claude never reads this key.

## Testing

- Server (vitest, fake `fetch`): token store and clear; the token moves off another device; push
  with accepted records pings the other phones only, never the sender or revoked phones, with a
  data-only body; push with nothing accepted sends nothing; `UNREGISTERED` clears the token;
  the access token is cached across pushes; no secret means no FCM call.
- Phone (vitest): `syncFromPing()` syncs at once even during a backoff, waits for a running sync
  instead of starting a second one, starts tracking from meta when it was off, and does nothing
  without meta.
- Device: two phones on one shop. A sale on A shows up on B (1) with B's app open, (2) in the
  background, (3) swiped away, each within about 10 seconds. Then the same with B offline: B
  catches up when it is back online or opened.

## Release

Old builds keep working with polling only. The server needs no version gate. The phone release
is 1.9.0.
