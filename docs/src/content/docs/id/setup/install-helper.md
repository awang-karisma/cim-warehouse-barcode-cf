---
title: Pasang Helper Cetak lokal
description: Pasang dan konfigurasikan Warehouse Barcode Helper di Stasiun Cetak.
---

Pasang Warehouse Barcode Helper di komputer yang terhubung ke Printer Label USB. Masuk sebagai pengguna pencetak dan jalankan tanpa `sudo`:

```sh
tar -xzf warehouse-barcode-helper-linux-x86_64-*.tar.gz
./warehouse-barcode-helper install
```

Helper berjalan saat login. Program berada di `~/.local/bin/warehouse-barcode-helper`, pengaturan di `~/.config/warehouse-barcode-helper/settings.yaml`, dan log dapat dilihat dengan `journalctl --user -u warehouse-barcode-helper`.

## Konfigurasi akses

Buka berkas pengaturan dan daftarkan origin aplikasi web yang boleh mencetak:

```yaml
allowed_addresses:
  - https://labels.example.com
  - http://localhost:3000
port: 17980
# printer: KASSEN E4602
```

Gunakan hanya skema, host, dan port opsional; jangan menambahkan path. Kosongkan `printer` jika hanya satu printer ZPL yang terhubung. Isi jika ada beberapa printer. Pengaturan yang disimpan berlaku tanpa restart; pengaturan yang salah mempertahankan pengaturan sebelumnya.

## Pemecahan masalah

Jika aplikasi web tidak dapat menghubungi Helper, pastikan layanan berjalan, browser mengizinkan akses aplikasi lokal, origin terdaftar tepat, dan pengaturan tetap memakai port `17980`. Jika printer tidak ditemukan, nyalakan dan sambungkan kembali USB; Helper akan mencarinya lagi pada pekerjaan berikutnya. Jika batch terputus, periksa hasil cetak sebelum mencetak hanya lembar yang kurang. Helper tidak pernah mengirim ulang batch sendiri.
