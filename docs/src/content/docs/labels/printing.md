---
title: "Preview & print"
description: "Set how many labels to print, skip used stickers, and print large jobs in batches at actual size."
---

Before you start, tick the rows you want in the [print queue](../queue/), and make sure the [preset](../design/) matches the labels loaded in the printer.

## Set the number of labels and where to start

In **Label Designer**, open **Print setup**:

- **Labels per item:** choose **By Qty (N)** to print each row's quantity, or **Single (1x)** to print one label per ticked row.
- **Skip Used Slots on Sheet:** if your sticker sheet is partly used, enter how many stickers are already gone (up to 50). Printing starts after them. Enter 0 for a new sheet.

Then choose **Use for this job** so the print job uses these settings.

On the **Print Queue** tab, **Print Plan** shows the total number of labels and a map of the first sheet. Open **Print Preview** to check the actual codes and text.

## Test a roll with the local Helper

1. In **Label Designer → Media**, set **Paper** to **Roll**. Match the stock width, one row's height, label dimensions, columns and margins to the loaded roll. The Helper path uses 203 dpi. Check the printer's resolution before printing.
2. Set **Media tracking** to **Continuous** for unbroken stock, **Web gap** for separated labels on a liner, or **Black mark** for a roll with registration marks. The gap measurements in the layout do not select the sensor. If the printer skips labels, calibrate its media sensor using the printer's own instructions. The Helper does not calibrate it.
3. Choose **Use for this job**. Queue one test code and use **By Qty (N)** to print three consecutive rows (three labels on a single-column roll). Set skipped slots to zero. Check the preview, select **Print with local Helper**, verify the printer name and confirm once.
4. Check all three rows for clipping, skipped labels or a growing offset. Scan the first and last codes and compare the full text, including leading zeros. Stop if alignment drifts. Check the media mode and row height before changing margins. If delivery was interrupted, inspect the roll before retrying.

## Print a large job in batches

Each batch can hold up to **500 label positions**, including empty and skipped ones. For example, a sheet with 4 columns and 10 rows has 40 positions, so one batch holds up to 12 sheets (480 positions).

Set **First sheet** and **Last sheet** to choose which sheets to print. After printing a batch, choose **Next batch** to move to the next one.

## Print a test sheet first

1. Set the range to the first sheet only and choose **Print Labels**.
2. In the browser's print window, choose the right printer and paper size. Set the scale to **Actual size (100%)**, turn off headers and footers, and set the margins to none.
3. Check that the first and last labels line up with the stickers, and scan one printed barcode. If both are fine, print the rest. Start from the next sheet so you don't print the test sheet twice.
