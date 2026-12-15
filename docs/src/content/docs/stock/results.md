---
title: "Tracking & export"
description: "Allocate lots and serials, record approved dispatches, then complete or reopen the count."
---

After [counting](../counting/), open **Track & Dispatch**. Select an item and choose its tracking method.

| Method | What to record |
| --- | --- |
| None | No identifiers or outgoing dispatches. |
| LOT | A unique ID and quantity for each lot. Quantities must add up to the physical count. |
| Serial | One unique serial per physical unit. Use whole numbers. |

## Reconcile outgoing stock

Choose **Save identifiers**. For counted LOT or Serial items, record approved outbound quantities separately under **Approved Outbound Dispatches**. Use a unique reference from the paperwork for each dispatch, then choose **Save approved pending**.

**Export total = physical count + approved pending quantity.** If 8 units remain on the shelf and 3 are pending, allocate identifiers to the 8 physical units. The export shows 11. A dash in the pending row is not a lot or serial number.

## Complete the session

1. Resolve every row under **Needs attention** and clear the scan queue. Confirm all items are counted and ready.
2. As the lock owner with **Write** access, choose **Complete**. With **Export** access, choose **Download Excel result** and check totals against the source records.
3. For corrections, a reviewer can select **Reopen**. Check the revision and lock owner, correct the count, complete it again and download a new file.

## Send items to the printer

Choose **Back to Counting**. Use **Print Selected** for checked rows, or **Print Items** for the current filter when nothing is checked. Review selections outside the filter before transferring.

Each item adds **one copy**, not the stock quantity. Check existing selections in the [print queue](../../labels/queue/). The transfer opens a preview without printing.
