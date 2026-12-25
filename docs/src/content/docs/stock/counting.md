---
title: "Physical counts"
description: "Scan items, fix a wrong total and hand a session over to someone else."
---

Open a visible active [Opname Session](../sessions/). You need **Write** permission. To prevent double counting, only one operator and browser hold the Counting Lock and can edit at a time. The holder need not be the Session Creator. Taking over an active lock, even in another tab of the same account, requires **Write** and **Override Lock**; **Review** alone is not enough. Agree on a handover before choosing **Take over**.

## Warehouse movements during Stock Opname

Company policy is to suspend incoming and outgoing warehouse movements while counting. If an urgent delivery must still be made manually, retain its delivery receipt and do not post the transaction in Accurate until the Stock Opname result has been saved and processed there. Confirm the recipient, items and quantities during reconciliation. If goods leave after you have already counted them, correct the physical count before adding the delivered quantity during reconciliation, so it is not counted twice.

## Scan items

1. Check that you are in the right warehouse session. Enter the number of units in **Qty**. It starts at 1.
2. Scan or type the item code exactly as it appears in the snapshot. Press Enter or choose **Count**. To use your device camera, choose **Camera scan**, allow camera access, and scan one barcode. The camera closes after each scan.
3. Check the saved quantity and **Scan history** before you move on to the next shelf or bin.

## Fix a total

Each scan **adds** to the saved total. For example, if you saved 6 and then find 2 more, scan 2.

If a recount shows a different total, replace it. For example, if you saved 6 but there are only 5, choose **Adjust**, enter 5, and select the check mark to save.

An empty count means nobody has counted the item yet. If a bin is really empty, check that you have the right item. Then use **Adjust** to save **0**.

## Finish counting

Use the **Uncounted** filter to find items that still need a count. Make sure no scans are waiting in the queue. If a scan failed, compare it with the saved total before you scan again, so you don't count it twice.

If the app says this browser no longer holds the session, stop counting. Check with the person who now holds the lock.

In Blind Mode, the expected quantities and Tracking Reference stay hidden during counting. Record what is physically present, not what you expect. Go to [tracking and export](../results/) to record dispatches and review any missing counts before submission.
