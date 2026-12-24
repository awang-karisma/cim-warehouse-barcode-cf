---
title: "Stock sessions & Excel import"
description: "Continue an existing stock count, or check a warehouse Excel file and start a new session."
---

A stock count starts with a snapshot. A snapshot is an Excel file that lists what one warehouse should have in stock at a given time. Importing a snapshot also adds its items to the catalog used for barcode printing.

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
