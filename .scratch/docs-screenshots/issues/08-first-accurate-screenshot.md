# 08: First Accurate screenshot, end to end

**What to build:** With Accurate credentials present, the capture command logs into the existing Accurate test account (`ACCURATE_EMAIL` and `ACCURATE_PASSWORD` from `.env`), opens only a new Data Usaha with the fixed docs name (creating it empty if it does not exist yet), and captures one Accurate entry (for example the Perintah Stok Opname list) with Accurate's top bar cropped out, shared by both languages. Without credentials, or when the login is blocked, every Accurate entry is skipped with a warning and the rest of the docs still build.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** ready-for-agent

- [ ] The capture list supports Accurate entries (source Accurate, captured once, used by both languages); seam A covers them
- [ ] The script refuses, with a warning, to open any Data Usaha other than the fixed docs name; the account's existing test company is never opened
- [ ] Headless login result recorded in this ticket's Comments: captcha, one-time code or headless block, or none
- [ ] The tracked env example gains empty `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` placeholders
- [ ] Headless Chromium by default; if Accurate rejects headless, Accurate entries run in a visible browser on a virtual display, app entries stay headless
- [ ] Captcha, one-time code, locked account or Accurate downtime → all Accurate entries skipped with a reason in the report
- [ ] The capture never saves a form
- [ ] The how-to doc (06) gains an Accurate section: credentials, account safety, agents may run it with the `.env` test account, against the docs Data Usaha only
