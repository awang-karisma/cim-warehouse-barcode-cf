# 09: Accurate Data Usaha recreation and seeding

**What to build:** When the docs Data Usaha is new, has been deleted by Accurate, or is empty, the capture creates it with the fixed name in the test account, fills it with the mock dataset through Accurate's own Excel import, and creates once the records the docs show: a Perintah Stok Opname in Dalam Penghitungan, a processed order, and the modified Kuantitas Barang per Gudang report. Afterward, captures only view screens and forms and add no records.

**Blocked by:** 02 (Mock dataset and app seeding); 08 (First Accurate screenshot, end to end)

**Status:** ready-for-agent

- [ ] The fixture also produces workbooks in Accurate's import templates (items; opening stock per warehouse with Lot and Serial Numbers and Expiration Dates)
- [ ] Seam B (second half): those workbooks match a committed copy of Accurate's import template headers
- [ ] Seeding runs only when the docs Data Usaha is missing or empty; a second run adds nothing
- [ ] Seeding failure skips Accurate entries with a warning, never fails the build
- [ ] Items in Accurate screenshots match those in app screenshots
