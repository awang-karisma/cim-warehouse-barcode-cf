---
title: Connect to the local Print Helper
description: Configure direct Label Roll printing through the Warehouse Barcode Helper.
---

The local Print Helper runs on the Print Station beside the USB Label Printer. The web app generates the complete ZPL batch; the Helper passes it to the printer unchanged. A4 sticker sheets and audit sheets continue to use the browser print window.

## Configure the Helper

Install and start the Helper on the Print Station, then add the exact web-app origin to its settings:

```yaml
allowed_addresses:
  - https://labels.example.com
  - http://localhost:3000
port: 17980
```

The web app currently supports the default port only; leave `port: 17980` in the Helper settings. The Helper accepts only listed origins and only requests whose Host is its own loopback address.

## Status and printing

`GET /v1/status` returns the Helper version, discovered printer name, `ready`, `busy`, and an error when the printer is not ready. A status response can be HTTP 200 while `ready` is false. The web app probes status when direct printing opens and immediately before each batch.

`POST /v1/print` accepts JSON with the finished ZPL:

```json
{"language":"zpl","data":"^XA^CI28^MNN...^XZ"}
```

The Helper returns `{"printer":"KASSEN E4602"}` after the printer accepts the complete batch. It queues batches one at a time and accepts only `zpl`; requests are limited to 10 MiB.

## Failures and retries

Use the stable `error.code` and `mayHaveSent` fields, not the English `message`, for UI decisions. `printer_not_found`, `cover_open`, `out_of_paper`, `paused`, and `printer_not_answering` mean no data was sent and can be tried again after fixing the printer. `interrupted` means some labels may have printed. A lost print connection is also ambiguous. Never resend either automatically; ask staff to check labels first and print only missing sheets. Browser printing is a separate, explicit fallback action and is never an automatic retry.

A successful response means the printer accepted the data, not that every label came out. Staff should check the labels, especially because some printers accept jobs without a loaded roll.
