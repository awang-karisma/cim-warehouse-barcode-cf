---
title: "Print queue"
description: "Add items manually, scan the catalog, import Excel rows or move a queue to another device."
---

Open **Barcode Printer → Print Queue** (`/barcode`). Each selected row supplies label data. **Quantity** is the number of copies to print in quantity mode, not the inventory balance.

## Add items

- **One item:** Choose **Add Row**. Enter the item code, name, barcode value, quantity and unit. Check the barcode value separately from the displayed code. On a phone, use **Edit** for extra fields.
- **Catalog item:** In **Quick Scan / Add Barcode**, scan a barcode or search by code or name. Check the unit and name before choosing a match. The unit comes from the latest imported snapshot for that item.
- **Counted items:** [Transfer a selection from Stock Opname](../../stock/results/).

## Import an Excel list

1. Choose **Import Excel**, select an `.xlsx` worksheet and identify the header row.
2. Map the columns and inspect the sample. Store codes as text and replace formulas with values. Names are required. Units are optional. Copies must be a positive whole number; blank means one.
3. Choose **Append to queue** to keep existing rows. **Replace queue** removes them.
4. Check only the rows to print, then [choose label stock](../design/).

## Move a queue to another device

The queue and selection persist in this browser's IndexedDB for your account. They do not sync automatically.

1. On the source device, choose **Cloud copy → Save to cloud**. This replaces your one saved cloud copy (up to 32 MiB).
2. On the other device, sign in with the same account. Check for local work before choosing **Restore from cloud**. Restoring replaces local rows rather than merging them.

If the app reports a conflict, refresh and compare row counts before deciding which copy to keep.
