---
title: "Stock sessions & Excel import"
description: "Find an existing count or validate a warehouse snapshot before starting a new session."
---

A snapshot records the expected stock for one warehouse at a specific time. It also supplies items to the barcode catalog.

## Resume an existing count

Open **Stock Opname → Select Session** (`/opname`). Search by warehouse or filename and filter by status. Check the source and snapshot time before choosing **Open**. Resume the active session rather than importing the same file again.

## Import a new snapshot

You need **Stock Opname → Write**. Prepare an `.xlsx` workbook with up to 20,000 nonblank stock rows, 8 MiB compressed and 64 MiB expanded. Replace formulas with their values.

| Field | Requirement | Example |
| --- | --- | --- |
| Item code | Unique Excel text, including leading zeros | `000781` |
| Item name | Required | Cable tie |
| Unit | Required | pcs |
| Expected quantity | Number, zero or greater | 48 |

1. Choose **Import warehouse snapshot**. Enter the warehouse and the time the figures represent, not the upload time.
2. Select the workbook, worksheet and header row. Map each field to its source column.
3. Review the sample. If `000781` appears as `781`, restore the full code as text in Excel and reload the file. Changing a number to text alone cannot recover missing digits.
4. Choose **Import snapshot**. Check the new session's warehouse and item count before [recording stock](../counting/).

The workbook is reviewed locally. The app sends the snapshot to the server only after you confirm.
