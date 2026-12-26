# 09: Accurate Data Usaha recreation and seeding

**What to build:** When the docs Data Usaha is new, has been deleted by Accurate, or is empty, the capture creates it with the fixed name in the test account, fills it with the mock dataset through Accurate's own Excel import, and creates once the records the docs show: a Perintah Stok Opname in Dalam Penghitungan, a processed order, and the modified Kuantitas Barang per Gudang report. Afterward, captures only view screens and forms and add no records.

**Blocked by:** 02 (Mock dataset and app seeding); 08 (First Accurate screenshot, end to end)

**Status:** resolved

- [x] The fixture also produces workbooks in Accurate's import templates (items; opening stock per warehouse with Lot and Serial Numbers and Expiration Dates)
- [x] Seam B (second half): those workbooks match a committed copy of Accurate's import template headers
- [x] Seeding runs only when the docs Data Usaha is missing or empty; a second run adds nothing
- [x] Seeding failure skips Accurate entries with a warning, never fails the build
- [x] Items in Accurate screenshots match those in app screenshots

## Comments

- 2026-12-25, seeded `Docs Mock Data` (the account's other Data Usaha was never opened). Records, all dated 25/12/2026: Gudang GUDANG PUSAT, GUDANG CABANG BARAT, GUDANG CABANG TIMUR (Gudang form: Accurate has no warehouse import); 20 Barang & Jasa (item import); IA.2026.12.00001 "Saldo awal mock data docs", 60 lines, 1,710 units, Rp 1.190.102.000 (Penyesuaian Persediaan import, Equitas Saldo Awal); OPO.00001 GUDANG PUSAT, Dalam Penghitungan, with a Hasil of the counting session's 14 counts; OPO.00002 GUDANG CABANG TIMUR, Selesai, Hasil equal to the book stock, so Proses Opname created IA.2026.12.00002 with value 0 and the stock still equals the fixture; Preferensi → Beban Selisih Stok = [600020] Beban Operasional Lainnya (required by Proses Opname); memorized report "Kuantitas Barang per Gudang (Snapshot)" (Kode Barang, Nama Satuan, No. Seri, Tipe Nomor Seri, Pakai tanggal kadaluarsa as Baris Analisa without totals).
- Import templates, downloaded from the docs Data Usaha: `/accurate/template/item-import-id.xlsx` (Barang & Jasa → Impor dari Excel → Contoh File), `/accurate/template/item-adjustment-id.xlsx` (Penyesuaian Persediaan → Rincian → Impor Barang → disini), `/accurate/template/stock-opname-result-list-id.xlsx` (Hasil Stok Opname → Ambil → Impor dari Excel → disini). Only their header rows are committed. The item template's opening-stock columns take one warehouse balance without Lot or Serial Numbers, so the opening stock goes through Penyesuaian Persediaan, whose template has Gudang, Nomor Unik/Produksi, Kuantitas Nomor Produksi and Tanggal Kadaluarsa. The Hasil template has no Expiration Date column.
- Endpoints the old write guard missed: `execute-import-item.do` was caught only by `import`; `memorize-report.do` and `data-import/upload.do` were not caught at all. The guard now also matches `upload` and `memorize`, and while seeding lets a write through only when its `_dsi` is the docs Data Usaha's.
- Two runs of the committed code: the first (with the memorized report deleted beforehand) ran only "memorize report"; the second logged "already seeded; nothing added". The other steps ran through an exploration harness with the same screen steps before the module was written.
- The account holder's full name shows in Perintah Stok Opname → Dikerjakan oleh (the only user) and in Accurate's top bar; captures cut the top bar, but a capture of a saved order would show the name in the form. The report header shows "Docs Mock Data" (the Data Usaha name), not the fixture company.
