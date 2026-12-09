<div align="center">

<img src="mobile/assets/icon.png" width="96" height="96" alt="Hesap Defteri icon" />

# Hesap Defteri

**An offline bookkeeping app for small shops, designed for people who don't like apps.**

Big text, big buttons, plain Turkish. Sales, credit accounts (veresiye), collections, cheques and reports, all on the phone by default, with no account and no server (cloud backup is optional and off until you turn it on).

[![CI](https://github.com/muriarty1893/kara-kapli/actions/workflows/ci.yml/badge.svg)](https://github.com/muriarty1893/kara-kapli/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/muriarty1893/kara-kapli?label=download&color=1d3c8f)](https://github.com/muriarty1893/kara-kapli/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-2e7d4f.svg)](LICENSE)
![Platform: Android](https://img.shields.io/badge/platform-Android-3ddc84?logo=android&logoColor=white)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)

[Download the APK](https://github.com/muriarty1893/kara-kapli/releases/latest) · [Features](#features) · [Build it yourself](#getting-started) · [Contributing](CONTRIBUTING.md)

</div>

<p align="center">
  <img src="docs/screenshots/1-home.png" width="19%" alt="Home: receivables, payables, quick actions and till" />
  <img src="docs/screenshots/2-sale.png" width="19%" alt="Sale: products tapped into a cart" />
  <img src="docs/screenshots/3-people.png" width="19%" alt="Customers and wholesalers with balances" />
  <img src="docs/screenshots/4-statement.png" width="19%" alt="Account statement ready to send as PDF or image" />
  <img src="docs/screenshots/5-reports.png" width="19%" alt="Monthly profit and loss report" />
</p>

## Why

Most small shops in Turkey (*esnaf*) still keep a paper ledger: who bought on credit, who paid, what is owed to the wholesaler. Accounting software exists, but it speaks double-entry jargon and is built for accountants.

Hesap Defteri was built for one real shopkeeper, the author's father, and is shaped by how he works: standing at the counter, one hand free, in a hurry. That leads to a few rules the whole app follows:

- **The fastest path is the add path.** A sale or a collection takes a few taps, or one sentence spoken aloud.
- **Nothing is ever lost.** Records are cancelled, not deleted, and stay restorable. Every action can be undone.
- **No account, no tracking; cloud is opt-in.** By default data lives in SQLite on the phone and the only network call checks GitHub for a new version. Optional "Bulut yedek" (Google sign-in) syncs to a Cloudflare backend only if you turn it on.
- **Legible first.** Large type that follows the phone's font size, 48 dp+ tap targets, amounts also written out in words ("Yalnız bin iki yüz elli lira").

## Features

**Daily work**
- **Sales from a product catalogue**: tap products into a cart, set quantities (including 1.5 kg), take cash, card or bank transfer, or put it on the customer's account.
- **Credit accounts (cari / veresiye)** for customers and wholesalers: running balances, credit sales, collections, purchases on credit, payments, opening balances.
- **Voice entry**: say *"İki silikon, bir vida, Ahmet'e veresiye"* or *"Ahmet'ten 500 lira tahsilat"* and the form fills itself for you to check. It uses Android's speech screen, so the app needs no microphone permission.
- **Cheques and promissory notes (çek / senet)**: due dates, warnings for overdue and due-soon items, collected, bounced or endorsed.

**Documents to send**
- **Handwritten receipt (elle fiş)**: a printed blank receipt (shop, date, columns) filled in with a finger or stylus, in blue, black or red, thin or thick, with an eraser, undo and redo. Sent as a PDF or a picture; every sent receipt is kept in an archive to open and send again.
- **Price list (katalog)** for customers: product names and selling prices, grouped, for all products or one group. Cost prices are never on it.
- **Account statement (hesap ekstresi)** for any period, and a **receipt (fiş / tahsilat makbuzu)** for any sale or payment, with the balance before and after.
- Sent as **PDF or image** straight to WhatsApp, with the shop's name, address and tax details at the top.
- Clearly marked as informational, not a tax invoice (e-Fatura / e-Arşiv can only be issued through GİB).

**Prices and catalogue**
- Product groups, codes and barcodes; **barcode scanning** in sales once products have codes.
- **Cost price (geliş fiyatı)** next to the selling price, with the margin shown. Private: it never appears on a catalogue, receipt or statement.
- **Optional stock counts**: see every product's stock on one screen (Stokları düzenle) and change one, or count product by product; sales take from it and itemised purchases add to it. It never blocks a sale: when more is sold than counted, the product asks for a new count.
- **Itemised purchases (optional)**: enter a wholesaler delivery product by product; the app offers to update cost prices and raise selling prices by the same percentage.
- **Quick price updates**: walk through the list and tap +5 % … +100 %; each tap saves and moves on. Bulk raise or discount by group with a preview and one-tap undo. Both work on the selling price, the cost price, or both.
- **Excel import and export** for products (with cost prices and stock) and customers, including a blank template.

**Reports and safety**
- Profit and loss by day, week, month and year; **profit on goods sold**, from the cost saved with each sale line; profit per best-selling product and per product group; cash vs. credit sales; spending by category; KDV (VAT) calculator.
- WhatsApp payment reminders with a ready-written, polite message.
- Backup to a single file through the share sheet, restore on a new phone, Android's automatic Google backup, and an optional 4-digit PIN lock.
- Light and dark themes, haptics, reduced-motion support, and demo data you can clear in one tap.

## Download

Get the latest signed APK from **[Releases](https://github.com/muriarty1893/kara-kapli/releases/latest)** and open it on an Android phone (Android 7+). Once installed, the app shows a **"Yeni sürüm var"** banner whenever a newer release is published, and updates in place without touching your data.

> The interface is in Turkish. The app is built for Turkish small businesses: ₺, `1.234,56` number formatting, `gg.aa.yyyy` dates and 1 / 10 / 20 % KDV.

## Tech stack

| Area | Choice |
| --- | --- |
| App | React Native 0.88 with [Expo SDK 58](https://docs.expo.dev/), Expo Router, TypeScript (strict) |
| Storage | SQLite via `expo-sqlite`; every record has a stable id, timestamps and a soft-delete flag, ready for sync later |
| Documents | `expo-print` (HTML → PDF), `react-native-view-shot` (image), `expo-sharing` |
| Input | Android speech recognizer via `expo-intent-launcher`, `expo-camera` barcode scanning |
| Spreadsheets | SheetJS 0.20.3, vendored from the official CDN build |
| Tests | Vitest for the ledger, money, backup, Excel, document and voice-parsing logic |
| Type | Barlow and Barlow Condensed |

## Getting started

Requirements: Node 22+, and for device builds a JDK 21 and the Android SDK.

```bash
git clone https://github.com/muriarty1893/kara-kapli.git
cd kara-kapli/mobile
npm ci
npm test            # unit tests
npm run typecheck   # TypeScript
npx expo run:android  # build and run on a connected phone or emulator
```

Release builds are signed with a key kept outside the repo, at `~/.config/karakapli-signing/signing.properties` (see [`plugins/withReleaseSigning.js`](mobile/plugins/withReleaseSigning.js)). Without that file, release builds stop instead of silently using the debug key. `scripts/release.sh` builds a signed APK and publishes it as a GitHub release, which the in-app updater picks up.

## Project structure

```
mobile/                 the app (main product)
├── src/app/            screens (Expo Router: one file per route)
├── src/lib/            pure logic: ledger, money, dates, documents, voice parsing, Excel, backup, store
├── src/ui/             shared components, theme, forms, document views
├── plugins/            Expo config plugins (release signing, nav bar contrast)
└── scripts/            release and emulator helpers
web/                    the earlier offline PWA version (Preact), kept as a fallback
docs/screenshots/       images used in this README
```

Most of the logic lives in `src/lib` as plain functions with no React Native imports, so it is unit-tested with Vitest and runs anywhere.

## Privacy

By default there is no backend: records, customers and settings stay on the device in SQLite, and the app talks to the internet only to check `api.github.com` for a newer release. Backups leave the phone only when you send the file yourself, or through Android's own Google backup if you have it turned on.

There is one opt-in exception, "Bulut yedek" (cloud backup and sync across a shop's phones). It is off until the user turns it on, signs in with Google and joins or creates a shop. Then ledger records, shop info, the Google name and e-mail, and phone labels are stored by a small Cloudflare Worker + D1 backend (EU location hint) in `server/`. The PIN and per-phone preferences are never uploaded, and "Buluttaki verileri sil" deletes the shop's data from the cloud. See `site/gizlilik.html` (served at `/gizlilik`) for the user-facing privacy notice.

## Roadmap

- Over-the-air updates for changes that don't need a new APK
- Stock tracking on top of the product catalogue
- Optional sync between two phones
- iOS build

Ideas and bug reports are welcome in [Issues](https://github.com/muriarty1893/kara-kapli/issues).

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first; the short version is: keep it simple for the person at the counter, keep logic in `src/lib` with tests, and keep the UI text in plain Turkish.

## License

[MIT](LICENSE) © 2026 Murat Eker

<sub>The project started as *Kara Kaplı* ("black-covered", after the classic shop ledger), which is why the repository and package ids still carry that name.</sub>
