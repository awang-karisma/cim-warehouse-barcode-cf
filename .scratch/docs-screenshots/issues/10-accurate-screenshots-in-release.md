# 10: Accurate screenshots on docs pages and in releases

**What to build:** The Accurate sections of the Stock opname and Access pages show Accurate screenshots, and every dev/main release refreshes them. The release `docs` job receives the Accurate secret and captures Accurate entries one run at a time; pull request builds never get the secret.

**Blocked by:** 03 (Separate docs job in CI); 04 (App screenshots on the Stock opname pages); 07 (Accurate test account secrets for the refresh-screenshots workflow); 09 (Accurate Data Usaha recreation and seeding)

**Status:** resolved

- [x] Accurate entries for the chosen sections: starting Perintah/Hasil Stok Opname, report export and modification, tracking report, Excel import of the result, Proses Opname, Accurate permissions on Access
- [x] EN and ID pages reference the shared Accurate images with captions and descriptions in each language
- [x] Release `docs` job passes the `ACCURATE_*` secrets; PR `docs` jobs do not; the release concurrency queue keeps Accurate capture to one run (superseded: see Superseded below)
- [x] A release with Accurate unavailable ships with Accurate images missing and a warning (superseded: releases ship the committed Accurate images and never log into Accurate)
- [ ] The hand-taken Accurate PNGs in the private notes are deleted once scripted captures cover their screens (left to the user: the scripted captures cover the Hak Akses → Perusahaan and Persediaan screens, not Buku Besar)

## Comments

- 2026-12-25, 15 Accurate entries (`source: 'accurate'` in `docs/src/screenshots.ts`): Perintah Stok Opname form and list (sessions), Kuantitas Barang per Gudang (Snapshot) Modifikasi → Kolom Data and Analisa and Ekspor, Stok Nomor Seri/Produksi per Gudang parameters and output (sessions), Hasil Stok Opname Ambil → Impor dari Excel before and after importing the counting session's counts (unsaved), the counting order's Rincian Barang and Proses Opname button, the processed order's Informasi Proses (results), Akses Grup → Hak Akses → Perusahaan, Persediaan and Laporan for a new, unsaved group (access, new "Accurate Online permissions" section). Each opens in a fresh page; Accurate's `draft-module-*` localStorage drafts are dropped on every load.
- Privacy: the account holder's name (read at runtime from the top bar) and email are painted over wherever they show (`privateTerms`, `markPrivateText`), in the page and its frames; seen masked in Dikerjakan oleh and Riwayat Hasil Stok Opname. Every produced PNG was looked at: no real name or email.
- Release wiring: `ACCURATE_EMAIL` / `ACCURATE_PASSWORD` from secrets only when `github.event_name != 'pull_request'`; releases run the capture under `xvfb-run` when available. Ticket 07 (adding the secrets) is still open; until then releases skip Accurate with the usual warning.
- From-empty seed verified with `ACCURATE_DOCS_DATA_USAHA="Docs Mock Data Verify"`: the capture created the Data Usaha, accepted the first-run setup and seeded it; two locator bugs fixed on the way (item import wizard step names and Preferensi texts show twice: strict-mode violations). The resumed seed finished every step, a further run logged "already seeded; nothing added", and its captures matched `Docs Mock Data`. The throwaway Data Usaha was then deactivated (Nonaktifkan Data, the only removal Accurate offers per Data Usaha; it shows under Data Usaha Nonaktif and Accurate deletes it permanently after 30 days).

## Superseded

- After the spec's "Update: committed screenshots", releases no longer capture. `ci-deploy.yml` holds no `ACCURATE_*` secrets and no `xvfb-run`; they are in `.github/workflows/refresh-screenshots.yml` (`ACCURATE_EMAIL`, `ACCURATE_PASSWORD` from secrets, `DOCS_ACCURATE: '1'`, capture under `xvfb-run --auto-servernum`), run by hand with its own `refresh-docs-screenshots` concurrency group, which keeps Accurate capture to one run. The "Release wiring" comment above describes the earlier design.
- Ticket 07 is now "Accurate test account secrets for the refresh-screenshots workflow" and is still ready-for-human; until it is done, refresh runs skip Accurate and keep the committed Accurate images.
