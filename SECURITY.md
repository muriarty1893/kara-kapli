# Security Policy

Hesap Defteri keeps all business data on the user's phone by default. With the optional, opt-in "Bulut yedek" cloud sync off, the only network request the app makes is a version check against `api.github.com`. When the user turns it on, ledger data is also sent to a Cloudflare Worker backend (see `/gizlilik`).

## Supported versions

Only the latest release receives fixes. The app offers updates in place, so please update before reporting.

## Reporting a vulnerability

Please **do not open a public issue** for security problems, such as a way to read data around the PIN lock, a malicious backup or Excel file that corrupts data, or a problem with update verification.

Instead, use GitHub's [private vulnerability reporting](https://github.com/muriarty1893/kara-kapli/security/advisories/new). You can expect a reply within a week. Please don't include real customer data in reports.
