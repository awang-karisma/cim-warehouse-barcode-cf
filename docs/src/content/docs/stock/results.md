---
title: "Tracking & export"
description: "Record tracking and dispatches, verify the session and download the correct workbook."
---

After [counting](../counting/), open **Track & Dispatch**. Select an item and choose how it is tracked.

| Tracking | What to enter |
| --- | --- |
| None | Nothing. Use only for items that genuinely do not require lot or serial numbers in Accurate. |
| LOT | A unique lot number and quantity for each lot. The lot quantities must add up to the physical count. |
| Serial | One unique serial number for each unit you counted. |

Choose **Save identifiers** to save the lot or serial numbers. If you cannot identify every unit, record only what you observed. You can verify the quantities without complete tracking. Record expiration dates separately when known; never invent a date.

## Record Pending Dispatches

Record goods that have physically left on a Delivery Receipt but have not been posted in Accurate. You can record a dispatch for any item, even before counting it. Enter the receipt reference, recipient and quantity; notes, Lot or Serial Numbers and expiration dates are optional. If the goods left after counting, correct the Physical Quantity first to avoid counting them twice.

The proposed Reconciled Quantity adds dispatches to the Physical Quantity. Verification accepts the receipts as part of the session. Accurate Import is blocked if any required identifier allocation is unresolved; use the [Tracking Reference](../sessions/#export-stock-and-tracking-references-from-accurate-online) to investigate. Never substitute a dash for an unknown identifier or set a tracked item to None just to export it.

## Submit, verify and export

1. Use the **Needs Review** filter to inspect shortages, surpluses, delivery receipts, missing counts and tracking blockers. A complete physical quantity is required for verification unless the full expected quantity is covered by confirmed dispatch receipts.
2. Select **Submit for review** while holding the Counting Lock and with **Import & Count** permission. Submission freezes physical counts, tracking entries and dispatch records.
3. A reviewer checks the session and chooses **Verify session** to accept the reviewed differences as a whole. Legitimate shortages and surpluses remain visible. A contributor needs **Self Approve** to verify their own work; otherwise another reviewer must verify it.
4. Choose **Return for correction** to release the lock for another operator, or **Return and edit** when you also have **Import & Count** and want to acquire the released lock yourself. Editing a Verified session invalidates its previous verification.
5. A verified, export-ready session provides **Accurate Import** in Accurate's native template. A verified session with incomplete tracking still provides **Reconciliation Report** for review, but not the native import. Both require **Export** permission and use the exact verified revision.
6. In **Hasil Stok Opname**, select the matching order and choose **Ambil → Impor dari Excel**. Upload **Accurate Import**, compare the preview with the verified totals and identifiers, then save Hasil. Review the differences on **Perintah Stok Opname** before choosing **Proses Opname**. Check warehouse and stock-by-number balances, including expiration dates for new lots. Post outstanding deliveries only after processing.

Downloading a workbook does not prove that Accurate imported or processed it. Returning a session after an Accurate Import download shows an additional warning; reconcile any already-processed result in Accurate before importing a replacement.

Use the **Reconciliation Report** to compare recorded expiration dates with the Tracking Reference and investigate missing or different dates. **Accurate Import** has no expiration-date column and does not update dates in Accurate. A discrepancy is a reason to investigate, not an instruction to change the date. The report also includes quantities, variances, tracking provenance, delivery evidence and export blockers.

For Serial items, the app allows native export only for a positive, unchanged set of serials supported by a matching Tracking Reference. Use the report to investigate changes or missing evidence. A download is not permission to substitute different identifiers.

## Print labels for counted items

Choose **Back to Counting**. Then:

- Tick the items you want and choose **Print Selected**, or
- Tick nothing and choose **Print Items** to print everything in the current filter.

If the print queue already has rows, or you ticked items that the filter now hides, the app asks you to review the list first. Choose **Add to queue** to keep the existing rows, or **Replace queue** to clear them.

Each item gets **one label**, not one label per unit in stock. The app then opens the print preview. Nothing prints until you choose to print. See the [print queue](../../labels/queue/) to change quantities.
