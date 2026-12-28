# 08: First Accurate screenshot, end to end

**What to build:** With Accurate credentials present, the capture command logs into the existing Accurate test account (`ACCURATE_EMAIL` and `ACCURATE_PASSWORD` from `.env`), opens only a new Data Usaha with the fixed docs name (creating it empty if it does not exist yet), and captures one Accurate entry (for example the Perintah Stok Opname list) with Accurate's top bar cropped out, shared by both languages. Without credentials, or when the login is blocked, every Accurate entry is skipped with a warning and the rest of the docs still build.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** resolved

- [x] The capture list supports Accurate entries (source Accurate, captured once, used by both languages); seam A covers them
- [x] The script refuses, with a warning, to open any Data Usaha other than the fixed docs name; the account's existing test company is never opened
- [x] Headless login result recorded in this ticket's Comments: captcha, one-time code or headless block, or none
- [x] The tracked env example gains empty `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` placeholders
- [x] Headless Chromium by default; if Accurate rejects headless, Accurate entries run in a visible browser on a virtual display, app entries stay headless
- [x] Captcha, one-time code, locked account or Accurate downtime → all Accurate entries skipped with a reason in the report
- [x] The capture never saves a form
- [x] The how-to doc (06) gains an Accurate section: credentials, account safety, agents may run it with the `.env` test account, against the docs Data Usaha only

## Comments

- 2026-12-25, headless login result: **none**. Headless Chromium (Playwright 1.65.1, chromium_headless_shell-1255) logged into the test account on the first try, every time (about ten logins). The login page carries an invisible reCAPTCHA (`size=invisible`); it never showed a challenge. No one-time code was asked (`pre-login.do` answered `requireTotp: false`, `isEmail2FA: false`), no headless block. 2FA is not enabled on the account; enabling it would make every Accurate run skip with "asked for a one-time code".
- A wrong password shows `No Handphone/Email/Password salah` (`.message-error`); the capture reports it as "Accurate rejected the login" and never retries it, so it cannot lock the account by repetition.
- Docs Data Usaha: **`Docs Mock Data`** (`DOCS_DATA_USAHA` in `scripts/docs-screenshots/accurate.ts`), created empty on 2026-12-25 as Accurate Online, DISTRIBUTOR, Others, < 5 employees, with Accurate's first-run setup defaults (Tgl Mulai Data 01/12/2026, Rupiah, Rata-rata, automatic accounts). The account's existing Data Usaha (the test company) was listed read-only and never opened.
- The account's Data Usaha list page (`/manage`) shows the account holder's name and phone; nothing is captured there. Inside the Data Usaha, the top bar shows the Data Usaha name and the account holder's name; every capture starts below it.
- Visible-browser fallback: retried once when a display (`DISPLAY`/`WAYLAND_DISPLAY`) is set and headless hits a captcha or a login that never finishes. CI has no display yet; ticket 10 adds `xvfb-run` only if a headless block ever shows up. (Superseded: `.github/workflows/refresh-screenshots.yml` always runs the capture under `xvfb-run --auto-servernum`, so the visible-browser retry is available there.)
- The write guard (`isWriteRequest`) matches Accurate action names (`save`, `delete`, `process`, …) in request paths; Accurate's real save endpoints were not observed, because nothing was saved during capture.

