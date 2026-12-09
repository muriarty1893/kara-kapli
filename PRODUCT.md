# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Stack

Native app, at the user's request ("go native"): React Native with Expo (TypeScript), built locally into an Android APK. Android is the first target; the same code can ship to iPhone later through Expo's cloud build (iOS cannot be built on this Linux machine). Data lives on the phone in SQLite (expo-sqlite), fully offline. Cloud sync is a confirmed *later* goal: every record carries a stable id, `createdAt`/`updatedAt` and a soft-delete flag so a sync backend can be added without migrating data. The earlier installable-PWA version is kept in `web/` as a fallback for phones that cannot take the APK.

## Users

One primary user: the developer's father, who runs a small shop/business in Turkey (esnaf). He keeps his books on his phone, often standing at the counter or at the end of the day, between other tasks. He is not comfortable with dense apps: he needs large text, large tap targets, few choices per screen and plain Turkish. The interface language is Turkish only.

## Product Purpose

Replace the paper ledger and the head-arithmetic. He records money coming in and going out, keeps track of who owes him (veresiye / alacak) and whom he owes (borç), remembers cheques and promissory notes (çek/senet) before they fall due, and sees at a glance how the day, month and year went. Success: he trusts the numbers, opens it every day, and never loses a record.

## Positioning

A personal ledger, not accounting software. It speaks the shopkeeper's vocabulary (kasa, veresiye, cari, çek/senet, tahsilat, ödeme) rather than double-entry jargon, and it puts one man's daily routine first: write it down fast, see who owes what, don't miss a due date.

## Operating Context

- Used one-handed on a phone, in a shop, in varying light; sometimes outdoors.
- Entries are made right after a sale, a purchase or a payment, so the "add" path must be the fastest thing in the app.
- Customers and suppliers are people he knows by name and phone number; reminders are sent over WhatsApp/phone, not email.
- Turkish Lira (₺), Turkish number formatting (1.234,56), Turkish dates (gg.aa.yyyy), KDV rates 1/10/20%.
- He may hand the phone to someone (family) to check numbers, so an optional PIN lock matters.

## Capabilities and Constraints

Confirmed:
- Income and expense records with categories, payment method (nakit / kart / havale) and notes.
- Customer and supplier accounts (cari hesaplar) with running balances: sales on credit, collections, purchases on credit, payments.
- Cheques and promissory notes (alınan / verilen çek-senet) with due dates and status.
- Reports by day, month, year and by category.
- Products carry an optional cost price (geliş fiyatı). Each sale line keeps the cost at the time of sale, so reports show profit on goods sold. Price raises apply to the selling price, the cost or both.
- A price list (katalog) to send to customers, with selling prices only; cost prices must never reach anything a customer sees.
- Optional stock per product: worked out from the latest count plus later sales (−) and itemised purchases (+); it stops at 0 and then asks for a count, and never blocks a sale. No low-stock warnings (his choice).
- Purchases (credit or cash) can optionally be entered product by product; afterwards the app asks whether to update cost prices and raise selling prices by the same %.
- Reports show profit per product group and per product.
- Data lives on the phone by default; optional opt-in cloud backup and sync ("Bulut yedek"); backup and restore via an exported file.
- Works offline; installable to the home screen.

Inferred (chosen by Claude, not yet confirmed by the user):
- KDV calculator, upcoming-due reminders inside the app, WhatsApp reminder messages to debtors, optional PIN lock, CSV export for an accountant.

Open / later:
- Multi-user access.

## Brand Commitments

None given by the user. Working name chosen by Claude: **Kara Kaplı**, after the black-covered ledger Turkish shopkeepers traditionally keep. Easy to rename.

## Evidence on Hand

No real data, customers, logos or testimonials. Sample/demo data, if any, must be clearly marked as example data and removable in one tap.

## Product Principles

1. The number must be right. Money math in integer kuruş, never floating point; every balance is derivable from its records.
2. Writing it down beats everything. Adding a record takes the fewest taps in the app.
3. One screen, one job. Big type, few choices, nothing hidden behind gestures he would not discover.
4. His words, not an accountant's. Shop vocabulary in plain Turkish.
5. Nothing is lost. Confirm destructive actions, offer undo, nudge backups.

## Accessibility & Inclusion

Older user: body text at least 18px, primary numbers much larger, tap targets at least 48px, high contrast (WCAG AA minimum, AAA for amounts), no information carried by color alone (income/expense also marked with sign and words), respects system font scaling and reduced motion.
