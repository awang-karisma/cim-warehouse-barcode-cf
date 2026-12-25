# 10: Accurate screenshots on docs pages and in releases

**What to build:** The Accurate sections of the Stock opname and Access pages show Accurate screenshots, and every dev/main release refreshes them. The release `docs` job receives the Accurate secret and captures Accurate entries one run at a time; pull request builds never get the secret.

**Blocked by:** 03 (Separate docs job in CI); 04 (App screenshots on the Stock opname pages); 07 (Accurate test account secrets for the release pipeline); 09 (Accurate Data Usaha recreation and seeding)

**Status:** ready-for-agent

- [ ] Accurate entries for the chosen sections: starting Perintah/Hasil Stok Opname, report export and modification, tracking report, Excel import of the result, Proses Opname, Accurate permissions on Access
- [ ] EN and ID pages reference the shared Accurate images with captions and descriptions in each language
- [ ] Release `docs` job passes the `ACCURATE_*` secrets; PR `docs` jobs do not; the release concurrency queue keeps Accurate capture to one run
- [ ] A release with Accurate unavailable ships with Accurate images missing and a warning
- [ ] The hand-taken Accurate PNGs in the private notes are deleted once scripted captures cover their screens
