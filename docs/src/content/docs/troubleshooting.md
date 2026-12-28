---
title: "Troubleshooting"
description: "Fix common problems: missing menus, the camera not opening, wrong counts, an empty print queue and misaligned labels."
---

## I can't see a workspace in the menu

Check that you signed in with the right email address. If your account is already approved, ask an administrator to check that your role has **Read** permission for that workspace. See [Users & roles](../access/). Changing the language doesn't change what you can access.

## The camera won't open

The camera only works when the app is opened over HTTPS or on localhost. Allow camera access for the app in your browser settings. If your device has no working camera, type the code by hand or use a barcode scanner that types into the field like a keyboard.

## A scan is missing or counted twice

Before you scan again, check the session, who holds the lock, the scan history and any scans still waiting in the queue. Compare the saved total with what is on the shelf. If it is wrong, use [Adjust](../stock/counting/) to set the right total.

## Quick Scan can't find an item

Check whether the code has lost its leading zeros. The catalog only includes items from [imported snapshots](../stock/sessions/). If the item isn't there, add a row by hand and check the barcode in the print preview.

## My print queue is empty

The queue is saved in one browser only. Go back to the browser and account you used before. On a different device, you can [restore your cloud copy](../labels/queue/), but check first whether this device has queue rows you still need. Rows that were never saved to the cloud can't be recovered from the server.

## Labels don't line up with the stickers

In the browser's print window, check the paper size, 100% scale, margins and headers. If the print preview is already wrong, check the [preset and layout](../labels/design/) and the number of skipped positions. Run a [Test Print](../labels/printing/#check-a-preset-with-a-test-print) after each change.

## My changes don't show on the expected server

Open `/health` on that server to see which version and commit it is running. For database changes, [list the pending migrations](../setup/migrations/) on the right environment before you apply anything.
