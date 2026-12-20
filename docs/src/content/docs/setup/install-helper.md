---
title: Install the local Print Helper
description: Install and configure the Warehouse Barcode Helper on a Print Station.
---

Install the Warehouse Barcode Helper on the computer with the USB Label Printer. Sign in as the person who prints and run the installer without `sudo`:

```sh
tar -xzf warehouse-barcode-helper-linux-x86_64-*.tar.gz
./warehouse-barcode-helper install
```

The Helper starts at login. Its program is `~/.local/bin/warehouse-barcode-helper`, settings are `~/.config/warehouse-barcode-helper/settings.yaml`, and logs are available with `journalctl --user -u warehouse-barcode-helper`.

## Configure access

Open the settings file and list the exact web-app origins that may print:

```yaml
allowed_addresses:
  - https://labels.example.com
  - http://localhost:3000
port: 17980
# printer: KASSEN E4602
```

Use only scheme, host, and optional port: do not add a path. Leave `printer` out when exactly one ZPL printer is connected. Set it when several printers are connected. Saved settings apply without restarting; an invalid save leaves the previous settings active.

## Troubleshooting

If the web app cannot reach the Helper, check that the service is running, the browser allowed local-app access, the origin is listed exactly, and the settings still use port `17980`. If the printer is not found, switch it on and reconnect USB; the Helper discovers it again for the next job. If a batch is interrupted, check what printed before printing only missing sheets. The Helper never retries a batch by itself.
