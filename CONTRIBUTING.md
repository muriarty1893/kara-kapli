# Contributing to Hesap Defteri

Thanks for your interest! This app is used every day by a real shopkeeper, so changes are judged by one question: **does it make his day easier without making the screen busier?**

## Ground rules

- **Plain Turkish in the UI.** Short sentences, shopkeeper words (*kasa, veresiye, tahsilat*), no accounting jargon. Code, comments and commits are in English.
- **Big and forgiving.** Keep tap targets at 48 dp or more, respect the phone's font size, and make every destructive action undoable.
- **Offline and private.** No analytics, no accounts, no new network calls without a very good reason.
- **Logic in `mobile/src/lib`, with tests.** Pure functions there must not import React Native, so Vitest can run them.
- **Money is an integer number of kuruş.** Never use floats for amounts.

## Development

```bash
cd mobile
npm ci
npm test            # Vitest
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint (expo config)
npx expo run:android
```

On low-memory machines, don't run a Gradle build and the Android emulator at the same time.

Adding a library with native code means a new APK for users, so prefer Expo modules already in the project. Install packages with `npx expo install <name>` so versions match the SDK.

## Pull requests

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Keep the PR focused, and add or update tests for logic changes.
3. Make sure `npm test` and `npm run typecheck` pass; CI runs both.
4. For UI changes, include a screenshot (light or dark is fine).

## Reporting bugs

Use the bug report template. Please include the app version (*Ayarlar → Uygulama sürümü*), the phone model and Android version, and the steps to reproduce. **Never attach a backup file or real customer data.** Describe the numbers instead.
