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
