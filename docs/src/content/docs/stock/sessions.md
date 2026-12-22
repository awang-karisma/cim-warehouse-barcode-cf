---
title: "Stock sessions & Excel import"
description: "Continue an existing stock count, or check a warehouse Excel file and start a new session."
---

A stock count starts with a snapshot. A snapshot is an Excel file that lists what one warehouse should have in stock at a given time. Importing a snapshot also adds its items to the catalog used for barcode printing.

## Before starting: open Stock Opname in Accurate Online

**Start the corresponding Stock Opname in Accurate Online before exporting the warehouse Snapshot or starting a new session in this app.** Create the **Perintah Stok Opname** for the warehouse, then begin its **Hasil Stok Opname** so the order is **Dalam Penghitungan** (counting in progress). See [Accurate's Stock Opname instructions](https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/mengenal-fitur-perintah-stok-opname/).

Do not record incoming or outgoing inventory transactions for the warehouse being counted while the count is in progress. Keep the Accurate Online count active until the completed result from this app has been imported and saved against the same order, and the order has been processed with **Proses Opname**. Record outstanding delivery transactions only afterward, so delivered quantities are not deducted twice. This app does not check Accurate's session status for you.

## Export stock and tracking references from Accurate Online

Keep two reference workbooks for the same warehouse and counting cutoff. Accurate has built-in reports for both; the tracking report does not need custom expiration-date columns.

1. **Warehouse stock:** open **Daftar Laporan → Gudang → Kuantitas Barang per Gudang**. In **Parameter Laporan → Umum**, set **Per Tanggal**, select **[Semua Kategori]** (or the categories covered by the count), and choose the correct branch and warehouse. Select **Tampilkan**. Use **Modifikasi → Kolom Data** if needed to include **Kode Barang**, **Satuan**, **No. Seri** (tracking enabled), **Tipe Nomor Seri** and **Pakai tanggal kadaluarsa** (expiration enabled). These fields were available in the live column picker; follow [Accurate's report modification instructions](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/pesanan-belum-proses/). Use **Ekspor → Excel**. Retain the item code, name, unit and warehouse quantity for the Snapshot. See also [Accurate's warehouse stock report guide](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/konversi-satuan-gudang/).
2. **Lot and serial reference (built in):** open **Daftar Laporan → Gudang → Stok Nomor Seri/Produksi per Gudang**. Set **Per Tanggal** to the same cutoff. Under **Barang & Jasa**, select the relevant items or leave the filter empty for all items. Choose **Tampilkan**, then **Ekspor → Excel**. The report groups by **Kode Barang**, **Nama Barang** and warehouse. It already displays **No Seri/Produksi**, **Kuantitas**, **Tgl Kadaluarsa** and **Sisa Hari(Kadaluarsa)**. Keep the group labels so each number is associated with the right item and warehouse. Retain only the warehouse being counted.
3. Compare identifier quantities with the warehouse stock report by exact item code, warehouse and unit. The default tracking report shows group totals as well as individual number rows; do not add both. Investigate mismatches in Accurate. Do not substitute a dash for an unknown identifier.

**Do not use Umur Nomor Seri/Batch as the authoritative tracking balance.** In the test company, its aging report still showed a lot that was absent from the current stock-by-number report. The latter correctly matched the warehouse quantity after processing Stock Opname.

**Single-file option:** use a custom report only if its export contains all in-scope items, including items without tracking, and the actual lot/serial balances and expiration dates. The built-in warehouse report's column picker offers tracking flags and type, but no actual lot/serial balance fields were found there. A native custom report that joins both sources has not been verified. For now the two built-in reports are the recommended preparation method. Retain the original exported files; there is no need to create an extra worksheet or manually merge files to keep the references.

The displayed columns and balances of both built-in reports were checked in an Accurate test company. The tracking report's Excel download was initiated, but its workbook cell layout has not been inspected. The current app only imports the item-level Snapshot described below; keep the tracking workbook separately for reconciliation. Identifiers in it are accounting references, not proof that the units are physically present.

## Continue an existing count

Open **Stock Opname → Select Session** (`/opname`). Search by warehouse or file name, and filter by status if needed. Check the file name and snapshot time, then choose **Open**. If a session for this count is still active, continue it. Don't import the same file again.

**View Own Runs** shows sessions you created; **View All Runs** shows everyone's sessions, including yours. The Session Creator is the person who imported the Snapshot; transferring the Counting Lock does not change the creator.

## Delete a session

The Session Creator can open and delete their own visible session without an additional delete permission. **Delete All Runs** allows deleting any visible session, including one created by someone else; viewing it still requires **View All Runs**. A session may be deleted even when another operator holds its Counting Lock. An unfinished session shows an additional warning before the final confirmation: deletion stops counting and discards unsaved scans, including other operators' pending scans. Deletion permanently removes its counts, tracking, pending issues and scan history. Other sessions and the shared catalog are not affected. It cannot be undone. Cancel either prompt to keep the session. If its status has changed, refresh and review it before confirming again.

## Import a new snapshot

You need **Stock Opname → Write** permission. Prepare an `.xlsx` file with:

- No more than 20,000 item rows.
- A file size of 8 MiB or less (64 MiB or less when unzipped).
- Plain values instead of formulas. In Excel, copy the cells and use **Paste Values**.

| Field | Rules | Example |
| --- | --- | --- |
| Item code | Required. Stored as text, so leading zeros are kept. Each code appears only once. Up to 30 characters. | `000781` |
| Item name | Required. Up to 240 characters. | Cable tie |
| Unit | Required. Up to 7 characters. | pcs |
| Expected quantity | Required. A number. Decimals and negative numbers from your stock system are accepted. | 48 |

1. Choose **Import warehouse snapshot**. Enter the warehouse name and the date and time the stock figures are from, not the time you upload the file.
2. Select the file, the worksheet and the header row. Then match each field to the right column.
3. Check the sample rows. If `000781` shows as `781`, the leading zeros were lost in Excel. Type the full code again as text in Excel and reload the file. Changing the cell format to text won't bring back the missing zeros.
4. Choose **Import snapshot**. Check that the new session shows the right warehouse and number of items, then [start counting](../counting/).

The app checks the file in your browser first. Nothing is sent to the server until you choose **Import snapshot**.
