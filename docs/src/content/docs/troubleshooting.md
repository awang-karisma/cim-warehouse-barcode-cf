---
title: "Troubleshooting"
description: "Resolve missing menus, camera failures, incorrect counts, missing queues and misaligned prints."
---

## A workspace is missing

Check the signed-in email first. If approval is complete, ask an administrator to check **Read** access for the workspace under [Users & roles](../access/). Switching language does not change access.

## The camera will not open

Use the HTTPS app address or localhost. Allow camera access for that site in your browser. If the device has no usable camera, enter the exact code manually or use a keyboard scanner.

## A scan is missing or counted twice

Check the session, lock owner, scan history and queued scans before scanning again. Confirm the saved total against the bin. Use [Adjust](../stock/counting/) for corrections.

## Quick Scan cannot find an item

Check for missing leading zeros. The catalog comes from [imported snapshots](../stock/sessions/). If the item is absent, enter a row manually and verify the encoded value in the preview.

## My print queue is empty

Return to the original browser profile and account. On a different device, [restore a cloud copy](../labels/queue/) only after checking for local work. Unsynced rows are not available from the server.

## Stickers drift out of alignment

Check paper dimensions, 100% scale, margins and browser headers. If the preview itself is wrong, check the [preset and layout](../labels/design/) and skipped positions. Test one sheet after each change.

## The wrong deployment shows my changes

Check the version and commit at `/health`. For schema changes, [list pending migrations](../setup/migrations/) for the intended environment before applying anything.
