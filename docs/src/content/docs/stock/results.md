---
title: "Tracking & export"
description: "Add lot and serial numbers, record approved outgoing stock, then complete the session or reopen it."
---

After [counting](../counting/), open **Track & Dispatch**. Select an item and choose how it is tracked.

| Tracking | What to enter |
| --- | --- |
| None | Nothing. Use only for items that genuinely do not require lot or serial numbers in Accurate. |
| LOT | A unique lot number and quantity for each lot. The lot quantities must add up to the physical count. |
| Serial | One unique serial number for each unit you counted. |

Choose **Save identifiers** to save the lot or serial numbers.

## Record approved outgoing stock

Sometimes goods have already physically left the warehouse with a delivery receipt, but the corresponding outgoing transaction has not yet been recorded in Accurate. You can record this for LOT and Serial items that have a count. Use **Approved Outbound Dispatches**:

1. Enter a unique reference from the delivery receipt and the quantity. Serial items need whole numbers.
2. Choose **Save approved pending**.

**Export total = physical count + approved pending quantity.**

For example, 8 units are on the shelf and 3 more have already been delivered but have not been recorded in Accurate. Enter lot or serial numbers for the 8 units on the shelf only. The current export shows 11 and inserts a dash (-) for the pending units. **Do not upload this file unchanged if it contains such placeholders.** In an Accurate test, a dash became a real lot record, and an Excel row marked `TIDAK` for a lot-tracked item was rejected when saving Hasil Stok Opname. Replace unknown identifiers with verified actual identifiers before importing, using the [tracking reference report](../sessions/#export-stock-and-tracking-references-from-accurate-online) to investigate. The current Accurate result import template does not contain an expiration-date column.

## Complete the session

1. Use the **Needs attention** filter and fix every item it shows. Make sure no scans are waiting and every item has a count.
2. Choose **Complete**. You must hold the session lock and have **Write** permission.
3. If you have **Export** permission, choose **Download Excel result**. Compare the totals with your source records.
4. Import and save the result against the active **Hasil Stok Opname** in Accurate Online. Open the matching **Perintah Stok Opname** and choose **Proses Opname** to generate the inventory adjustments. Check the result before resuming inventory transactions for that warehouse. See [Accurate's processing instructions](https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/hasil-stok-opname/mencatat-proses-stok-opname/).

To make a correction after completing, someone with **Review** permission can choose **Reopen**. Reopening gives them the session lock and increases the revision number. Fix the count, complete the session again, and download a new file.

### Planned verification workflow (not yet available)

The proposed session verification workflow separates counting from approval. After counting staff submit the session for verification, physical quantities, tracking entries and dispatch records are locked. A reviewer starts with **Needs Review**, which includes shortages, surpluses, delivery receipts and incomplete tracking. A single session verification action accepts all reviewed differences. Legitimate shortages and surpluses remain visible rather than being changed to match the Snapshot.

An uncounted item may be submitted for review, but verification requires a resolved quantity for every item. An item whose entire expected quantity is accounted for by confirmed dispatch receipts does not need a separate physical zero count. Otherwise, an uncounted item requires a physical count, including an explicit zero where appropriate. Incomplete tracking alone does not prevent verification.

If the Tracking Reference does not reconcile with the Snapshot, show the affected item, warehouse, expected quantity, reference quantity and difference. Counting can continue, but inconsistent references cannot be automatically reused for export. Unknown Tracking Types must also be confirmed before Accurate export.

To correct a submitted or verified session, a reviewer can choose **Return for correction**, releasing the Counting Lock so eligible counting staff can resume work. A reviewer with **Import & Count** can instead choose **Return and edit**, acquiring the newly released lock without **Override Lock**. Other counting staff may still edit if they subsequently obtain the Counting Lock. Returning a verified session invalidates its approval. Any user who created or contributed to that session, including a reviewer who edits it, needs **Self Approve** authority to verify their own work; otherwise another reviewer must verify it. Accurate export requires a verified session with valid export tracking information.

Two downloads are planned: **Accurate Import**, using Accurate's native result template and valid lot or serial allocations, and **Reconciliation Report**, including physical quantities, dispatches, identifiers, expiration dates, differences and verification details. The detailed report highlights missing, changed and new-lot expiration dates for follow-up in Accurate. Expiration dates are not a column in the native result template.

Reopening a verified session after an Accurate export produces an additional warning. Export history identifies the session revision downloaded; a download does not establish whether the result was imported or processed in Accurate. If it was processed, reconcile changes there before importing a replacement result.

## Print labels for counted items

Choose **Back to Counting**. Then:

- Tick the items you want and choose **Print Selected**, or
- Tick nothing and choose **Print Items** to print everything in the current filter.

If the print queue already has rows, or you ticked items that the filter now hides, the app asks you to review the list first. Choose **Add to queue** to keep the existing rows, or **Replace queue** to clear them.

Each item gets **one label**, not one label per unit in stock. The app then opens the print preview. Nothing prints until you choose to print. See the [print queue](../../labels/queue/) to change quantities.
