---
title: "Print queue"
description: "Add items one by one, from the catalog or from Excel, and move your queue to another device."
---

Open **Barcode Printer → Print Queue** (`/barcode`). Each ticked row in the queue becomes one or more labels. **Quantity** is the number of labels to print for that row. It is not the amount in stock.

## Add items

- **One item at a time:** Choose **Add Row**. Enter the item code, name, barcode value, quantity and unit. The barcode value is what the scanner reads, so check that it is correct. It can be different from the item code. On a phone, choose **Edit** to see all fields.
- **From the catalog:** In **Quick Scan / Add Barcode**, scan a barcode or search by item code or name. Check the name and unit before you pick a result. The catalog comes from imported stock snapshots, and the unit comes from the most recent snapshot for that item.
- **From a stock count:** [Send counted items from Stock Opname](../../stock/results/).

## Import a list from Excel

1. Choose **Import Excel**. Select an `.xlsx` file, the worksheet and the header row.
2. Match the columns to the fields and check the sample rows.
   - Item codes must be stored as text so leading zeros are kept.
   - Replace formulas with plain values.
   - The item name is required. The unit is optional.
   - Quantity must be a whole number of 1 or more. If you leave it empty or don't map it, each row gets 1 label.
3. Choose **Append to queue** to keep the rows already in the queue, or **Replace queue** to delete them first.
4. Imported rows are ticked automatically. Untick any rows you don't want to print, then [choose a label layout](../design/).

## Move a queue to another device

The queue is saved in this browser only, for your account. It doesn't sync between devices automatically. To move it:

1. On the first device, choose **Cloud copy → Save to cloud**. You have one cloud copy (up to 32 MiB). Saving replaces the previous one.
2. On the other device, sign in with the same account. If that device has queue rows you still need, finish or save them first. Then choose **Restore from cloud**. Restoring replaces the rows on that device. It doesn't combine them.

If the app reports a conflict, refresh the page and compare the row counts before you decide which copy to keep.
