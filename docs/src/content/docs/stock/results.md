---
title: "Tracking & export"
description: "Add lot and serial numbers, record approved outgoing stock, then complete the session or reopen it."
---

After [counting](../counting/), open **Track & Dispatch**. Select an item and choose how it is tracked.

| Tracking | What to enter |
| --- | --- |
| None | Nothing. The item is exported without lot or serial numbers, or outgoing stock. |
| LOT | A unique lot number and quantity for each lot. The lot quantities must add up to the physical count. |
| Serial | One unique serial number for each unit you counted. |

Choose **Save identifiers** to save the lot or serial numbers.

## Record approved outgoing stock

Sometimes stock is already approved to leave the warehouse but is still on paper, not on the shelf. You can record this for LOT and Serial items that have a count. Use **Approved Outbound Dispatches**:

1. Enter a unique reference from the paperwork, such as a delivery order number, and the quantity. Serial items need whole numbers.
2. Choose **Save approved pending**.

**Export total = physical count + approved pending quantity.**

For example, 8 units are on the shelf and 3 more are approved to go out. Enter lot or serial numbers for the 8 units on the shelf only. The export shows 11. In the downloaded file, the pending units appear as a dash (-) in the lot or serial number column. The dash is only a placeholder, not a real lot or serial number.

## Complete the session

1. Use the **Needs attention** filter and fix every item it shows. Make sure no scans are waiting and every item has a count.
2. Choose **Complete**. You must hold the session lock and have **Write** permission.
3. If you have **Export** permission, choose **Download Excel result**. Compare the totals with your source records.

To make a correction after completing, someone with **Review** permission can choose **Reopen**. Reopening gives them the session lock and increases the revision number. Fix the count, complete the session again, and download a new file.

## Print labels for counted items

Choose **Back to Counting**. Then:

- Tick the items you want and choose **Print Selected**, or
- Tick nothing and choose **Print Items** to print everything in the current filter.

If the print queue already has rows, or you ticked items that the filter now hides, the app asks you to review the list first. Choose **Add to queue** to keep the existing rows, or **Replace queue** to clear them.

Each item gets **one label**, not one label per unit in stock. The app then opens the print preview. Nothing prints until you choose to print. See the [print queue](../../labels/queue/) to change quantities.
