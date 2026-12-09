# Cloud backup and sync (Bulut)

Date: 2026-12-09
Status: design approved in conversation; spec for review

## Goal

Any shopkeeper who installs Kara Kaplı can turn on cloud sync, opt-in. Their books are kept on a
server, survive a lost or new phone, and stay in step across several phones of the same shop
(owner, helper at the counter, the son). The app stays offline-first: every phone keeps working
with no connection, and changes merge when it reconnects.

## Decisions (from the user)

| Question | Answer |
|---|---|
| What should the backend do first | Cloud backup + live sync |
| Who it is for | Every shopkeeper, opt-in |
| Across phones | Live sync, many phones per shop |
| Sign-in | Google account; extra phones join by scanning a QR code |
| Roles | Everyone equal: every joined phone can do everything |
| Hosting | Cloudflare Workers + D1, chosen for the largest free plan |

## Assumptions (mine, open to correction)

- **Joining with books already on the phone:** the phone first saves an automatic backup file
  (the same format as the existing "Yedek al"), then replaces its books with the shop's. Two
  different ledgers are never merged into one.
- **Demo records never go to the cloud.** Records with `demo: true` stay local.
- **"Her şeyi sil" and "Yedekten geri yükle" are disabled while cloud is on.** Each would hit
  every phone in the shop. The screen says to leave the cloud first ("Önce buluttan ayrılın").
- **Per-phone settings stay per phone:** PIN, text size, theme, onboarding, autoTotals,
  lastBackupAt. Shop-wide settings sync: `businessName`, `shop` (ShopInfo), `productGroups`.
- **No realtime push in v1.** Phones pull when the app opens or returns to the foreground, a few
  seconds after each local change, and every 30 s while the app is on screen. Seconds-to-a-minute
  latency is fine for a shop.
- **The `web/` PWA is out of scope.**

## Free-plan budget

From Cloudflare's published limits (checked 2026-12-09): 5 GB storage per account, 500 MB per
database, 10 databases, 100k rows written and 5M rows read per day, 50 queries per Worker
invocation. A busy shop is about 10k records and about 5 MB a year, with about 50 writes a day,
so the free plan holds about 1,000 shop-years of data and about 2,000 shops writing daily. When a
daily limit is hit, sync fails until 00:00 UTC; phones keep working and catch up later. The next
step up is Workers Paid at $5/month.

The server is written to stay inside these limits: pulls read through an index, so rows read is
about rows returned; pushes write only changed records; pages stay under 50 queries.

D1 counts index rows as rows written: one record write costs about 3 rows (the `records` row, the
`records_pull` index entry, and the shop's seq/bytes update shared across the batch). `records` is
`WITHOUT ROWID` so its primary key is not a second index. A big shop's first upload is a one-time
cost: about 30k rows written for 10k records (a third of the daily 100k), and "Buluttaki verileri
sil" costs about the same again. Each shop has a 50 MB storage quota (`shops.bytes`, UTF-8 bytes of
stored record data); a push past it gets 413 `quota`, and the phone shows "Bulut dolu. Lütfen bize
yazın." and retries with the usual backoff.

## Architecture

```
phone (SQLite, offline-first)
  └─ lib/sync.ts      pure: which local records to send, how to merge what comes back
  └─ lib/cloud.ts     HTTP client, device token in expo-secure-store
        │  HTTPS, JSON
        ▼
Cloudflare Worker  (server/)
  └─ auth: Google ID token → member; device token → (device, shop)
  └─ routes: /v1/shops, /v1/invites, /v1/join, /v1/recover, /v1/sync/push, /v1/sync/pull, /v1/devices, /v1/shop (DELETE)
        ▼
D1 (SQLite), location hint: EU
```

### Repo layout

- `server/`: new. Worker in TypeScript, `wrangler.toml`, `migrations/` (D1 SQL),
  tests with `@cloudflare/vitest-pool-workers` against a local D1. Only dependency: `jose`, for
  verifying Google tokens.
- `mobile/src/lib/sync.ts`: pure merge/outbox logic, unit tested.
- `mobile/src/lib/cloud.ts`: API client and sync loop (timers, AppState).
- `mobile/src/lib/db.ts`: schema migration (see "Local changes").
- `mobile/src/app/bulut.tsx` (or a section in Settings, whichever fits the existing settings
  navigation): turn cloud on, join, list of phones, leave, delete cloud data.
- `site/`: a privacy page (`/gizlilik`) for KVKK, linked from the app.

## Server data model (D1)

```sql
shops    (id TEXT PK, created_at INT, seq INT NOT NULL DEFAULT 0)
members  (shop_id, google_sub, email, name, joined_at, PK(shop_id, google_sub))
devices  (id TEXT PK, shop_id, google_sub, token_hash TEXT UNIQUE, label, created_at, last_seen, revoked_at)
invites  (code_hash TEXT PK, shop_id, created_by_device, expires_at, used_at)
records  (shop_id, store, id, data TEXT, updated_at INT, deleted INT, seq INT,
          PK(shop_id, store, id))
CREATE INDEX records_pull ON records(shop_id, seq);
```

- `seq` is a per-shop change counter. Each accepted write takes `shops.seq + 1` inside the same
  D1 batch, which runs as one transaction. Pull returns `seq > cursor`, ordered by `seq`.
- The shop-wide settings travel as one record in store `shop` with id `settings`.
- Every query is scoped by the `shop_id` taken from the authenticated device, never from the
  request body.

## Auth and joining

1. **Sign in:** the app uses Google Sign-In (`@react-native-google-signin/google-signin`, free
   API) and gets an ID token whose audience is our web client ID. The Worker verifies it with
   `jose` against Google's JWKS (signature, `iss`, `aud`, `exp`).
2. **Create a shop** (`POST /v1/shops`, with the Google token): creates the shop, the member, and a
   device. Returns a device token: 32 random bytes, stored by the server only as a SHA-256 hash.
   The phone keeps it in `expo-secure-store`. Every later call uses only the device token.
3. **Invite:** a joined phone calls `POST /v1/invites` and gets a single-use code: 128-bit random,
   valid for 10 minutes, stored hashed. It shows the code as a QR code (`react-native-qrcode-svg`);
   the new phone reads it with the barcode scanner the app already has.
4. **Join** (`POST /v1/join`, with the Google token + code): the new phone becomes a member and
   gets its own device token. A wrong or expired code fails; join attempts are rate-limited per
   Google account.
5. **Phones list** (`GET/DELETE /v1/devices`): every phone sees all phones of the shop (Google
   name, phone label, last seen) and can remove any of them, for example a lost phone. A
   removed token gets 401, and that phone drops back to local-only, keeping its local copy.
   Removing another account's last phone also deletes that account's membership, so it cannot
   recover back in (only a fresh invite brings it back); removing your own phone keeps membership.
6. **Recover** (`POST /v1/recover`, with the Google token, body `{label, shopId?}`): a Google
   account that is already a member of a shop gets a new device in it without an invite. This is
   the way back after a lost phone, a forgotten PIN, leaving from the last phone, or a lost token.
   No membership (or a deleted shop): 404 `not_found`. Several shops and no `shopId`: 409
   `{error: 'choose_shop', shops: [{id, createdAt, devices}]}`; the phone picks the newest one.
   On the phone: Ayarlar → Bulut yedek → "Defterimi geri getir"; it runs the same steps as join
   (backup of real books first, replace, pull).

## Sync protocol

### Push: `POST /v1/sync/push`

Body: up to 200 records `{store, id, data, updatedAt, deleted}`. For each record the server
keeps whichever version has the larger `updatedAt`; on a tie the version already on the server
stays, so the result is deterministic. `updatedAt` more than 5 min in the future is clamped to server
time, so a phone with a wrong clock cannot win every merge forever. Returns how many were
accepted; rejected ones come back on the next pull.

Limits: 1 MB per record (handwritten ink is the big one), 1.5 MB and 200 records per request
(a D1 bound value is at most 2 MB, and the batch goes to D1 as one JSON value), known store
names only. Join attempts are logged in `join_attempts(sub, at)` for the rate limit.

### Pull: `GET /v1/sync/pull?since=<seq>`

Returns up to 500 records with `seq > since`, the new cursor, and `more: true|false`. The app
loops until `more` is false. A fresh phone pulls from 0.

### Merge on the phone

An incoming record replaces the local one when its `updatedAt` is newer or equal (on a tie
the server's copy wins, matching the server rule). A record that is pending local changes and is newer locally stays, and it is pushed again.
Balances, stock and reports are already computed from entries, so merging record by record
never double-counts.

### Deletes

All deletes are soft (`deletedAt` set, which `deleted` mirrors on the server). The two hard-delete
paths in `store.ts`, `removeDemo` and `wipeEverything`, only ever touch demo records or are
disabled while cloud is on (see Assumptions), so nothing hard-deleted ever needed syncing.

## Local changes (phone)

- `records` gets a `dirty INTEGER NOT NULL DEFAULT 0` column (migration via `ALTER TABLE` in
  `db()`). `put()` sets `dirty = 1` when cloud is on; a successful push clears it for the exact
  `updated_at` that was sent, so an edit made during the push stays dirty.
- `meta` keys: `cloud` = `{shopId, deviceId, cursor, lastSyncAt, lastError}`. The device token is in
  secure storage, not in SQLite (so it is not in Android's Google backup).
- Shop-wide settings get a `settingsUpdatedAt` so they can merge like a record.

## App UI (Turkish, big type, same enamel-plate style)

Settings → **Bulut yedek**:
- Off: one sentence on what it does + "Google ile aç". After sign-in: "Yeni dükkan aç" or
  "Dükkana katıl (QR okut)".
- On: status line ("Buluta kaydedildi · 2 dk önce" / "Gönderilmeyi bekleyen 5 kayıt" /
  "İnternet yok, sonra gönderilecek"), "Telefon ekle" (shows QR), phone list with "Çıkar",
  "Buluttan ayrıl", "Buluttaki verileri sil".
- Home shows a small cloud mark only when something is wrong for a while (for example, no sync for 24 h).

## Errors

- No network or a quota limit: retry with backoff (30 s → 5 min); local work is never blocked;
  status line explains.
- 401 (phone removed or shop deleted): stop syncing, keep local data, show "Bu telefon buluttan
  çıkarıldı".
- Schema version: every request sends `X-App-Build` (the Android versionCode); the server can answer 426 to ask for an
  update, which shows the existing update banner.

## Privacy and KVKK

- Opt-in only, with a short aydınlatma metni on the turn-on screen and the full one at
  `/gizlilik` on the site: what is stored (books, Google name and e-mail), where (Cloudflare,
  EU location hint), why (backup and sync), how to delete.
- "Buluttaki verileri sil" (any member) deletes the shop, its records, members, devices and
  invites at once. Phones keep their local copies.
- No analytics and no third-party calls beyond Google sign-in.

## Testing

- `server/`: vitest in workerd with local D1: auth (bad/expired Google token, revoked device),
  shop isolation (a device can never read or write another shop), push merge rules and clock
  clamp, pull paging and cursor, invite expiry and single use, delete-shop.
- `mobile/src/lib/sync.test.ts`: outbox selection, merge rules, demo exclusion, edits made
  during a push staying dirty, settings merge.
- Manual: two Android devices (or one plus the emulator, never running at the same time as a
  Gradle build, because of the laptop's memory limit), offline edits on both, reconnect, compare.

## User actions needed

- A Cloudflare account and `npx wrangler login` (run with `!` in this session).
- Google Cloud console: an OAuth consent screen, a Web client ID (token audience), and an Android
  client ID with the release signing key's SHA-1.

## Out of scope (later)

Realtime push (Durable Objects), roles per phone, the web dashboard for the son, customer
statement links, crash reporting, sync for the `web/` PWA.
