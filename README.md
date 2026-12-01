# Kara Kaplı: Dükkân Defteri

A Turkish bookkeeping app for a small shop, built for an older user (big text, big buttons, plain Turkish). Everything stays on the phone and works offline.

- **`mobile/`**: the native app (React Native + Expo, Android first). **This is the main app.**
- **`web/`**: the earlier installable web (PWA) version of the same app, kept as a fallback for phones that can't take the APK.

## Features

- **Kasa**: money in and out (cash/card/bank transfer), with a live till balance split into cash and bank. Opening balance via "Kasa devri".
- **Veresiye / cari**: customers and suppliers with running balances, credit sales, collections, credit purchases and payments, a statement per person with the running balance, a WhatsApp reminder with a pre-written message, and a call button.
- **Çek / senet**: received and given cheques and promissory notes with due dates, overdue and due-soon warnings on the home screen, and marking as collected/paid (optionally posts the money to the till), bounced or endorsed.
- **Raporlar**: monthly and yearly profit/loss, spending and income by category, 12 months on one scale, KDV collected/paid/payable, and CSV export for Excel or an accountant.
- **KDV hesaplayıcı**: gross ↔ net at 1/10/20%.
- **Safety**: nothing is deleted. A cancelled record keeps its row under an İPTAL stamp and can be restored. Undo snackbars, backup to a file through the share sheet (WhatsApp/Drive), restore, backup reminders, an optional 4-digit PIN lock.
- **Comfort**: large type that also follows the phone's font size, plus a "Çok büyük" setting; 48dp+ touch targets; amounts read back in words ("Yalnız bin iki yüz elli lira"); light and dark themes; haptic feedback.
- Example data on first run, removable in one tap.

## Native app (`mobile/`)

```bash
cd mobile
npm install
npm test               # money math, ledger, backup/CSV (65 tests)
npm run typecheck
```

Build an installable APK locally (needs JDK 17+ and the Android SDK):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
# → android/app/build/outputs/apk/release/app-release.apk
```

**Install on the phone**: send the APK to the phone (USB, WhatsApp, Drive), open it, and allow "install unknown apps" for that source when Android asks. Or with USB debugging on: `adb install app-release.apk`.

The release APK is signed with the debug key that Expo's template uses. That's fine for sideloading to one phone. Publishing to Google Play needs a proper upload key (`eas build` or a keystore).

**iPhone**: the same code builds for iOS with Expo's cloud build (`npx eas-cli build -p ios`). That needs an Expo account and an Apple Developer account, and can't be done on Linux.

**Moving phones**: Ayarlar → "Yedek al ve gönder", then on the new phone use "Yedeğim var, geri yükle" on the welcome screen.

## Design

The UI was designed with the [Impeccable](https://impeccable.style) skill. Product context is in `PRODUCT.md`, the visual system in `DESIGN.md`, and the direction contracts in `.impeccable/surfaces/`.

## Later: cloud sync

Every record has a stable id, `createdAt`/`updatedAt` and a soft-delete `deletedAt`. SQLite keeps `updated_at` as a column, so a sync backend can pull changes since a time and merge by `updatedAt` without migrating data.
