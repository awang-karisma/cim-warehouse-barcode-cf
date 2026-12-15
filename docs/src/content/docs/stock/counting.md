---
title: "Physical counts"
description: "Scan item codes, correct a saved total and hand over the session safely."
---

Open an active [stock session](../sessions/) with **Write** access. Only the browser holding the session lock can edit. If someone else holds it, agree on a handover before choosing **Take over**.

## Scan an item

1. Verify the warehouse and enter the number of units in **Qty**. The default is one.
2. Scan or type the exact snapshot code and press Enter or choose **Count**. For **Camera scan**, allow camera access and scan once.
3. Check the saved quantity and **Scan history** before moving to the next bin.

## Correct a total

Each scan **adds** to the saved total. If you saved 6 and then found 2 more, scan 2. If a recount shows only 5 in total, choose **Adjust**, enter 5 and save with the check mark.

A blank count means nobody has recorded a value. For an empty bin, verify the item and explicitly save **0** with **Adjust**.

## Finish counting

Check **Uncounted** and resolve queued scans. For a failed scan, compare its details with the saved total before trying again. If you lose the lock, stop and check with the current operator.

When all rows have a physical count, [reconcile tracked items and export](../results/).
