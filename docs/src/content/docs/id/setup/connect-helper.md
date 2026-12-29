---
title: Hubungkan Helper Cetak lokal
description: Konfigurasikan pencetakan Rol Label melalui Warehouse Barcode Helper.
---

Helper Cetak lokal berjalan di Stasiun Cetak bersama Printer Label USB. Aplikasi web membuat batch ZPL lengkap; Helper meneruskannya tanpa perubahan. Lembar stiker A4 tetap menggunakan dialog cetak browser.

## Konfigurasi Helper

Pasang dan jalankan Helper, lalu tambahkan alamat aplikasi web yang tepat ke pengaturannya:

```yaml
allowed_addresses:
  - https://labels.example.com
  - http://localhost:3000
port: 17980
```

Saat ini aplikasi web hanya mendukung port bawaan; biarkan `port: 17980` pada pengaturan Helper. Hanya origin yang terdaftar dan Host loopback milik Helper yang diterima.

## Status dan pencetakan

`GET /v1/status` mengembalikan versi Helper, nama printer yang ditemukan, `ready`, `busy`, dan error saat printer belum siap. Respons status dapat HTTP 200 saat `ready` bernilai false. Aplikasi web memeriksa status saat pencetakan langsung dibuka dan tepat sebelum setiap batch.

`POST /v1/print` menerima ZPL jadi:

```json
{"language":"zpl","data":"^XA^CI28^MNN...^XZ"}
```

Helper mengembalikan `{"printer":"KASSEN E4602"}` setelah printer menerima seluruh batch. Batch diantrekan satu per satu, hanya `zpl` yang diterima, dan permintaan dibatasi 10 MiB.

## Error dan percobaan ulang

Gunakan `error.code` dan `mayHaveSent`, bukan pesan bahasa Inggris, untuk keputusan UI. `printer_not_found`, `cover_open`, `out_of_paper`, `paused`, dan `printer_not_answering` berarti data belum dikirim dan boleh dicoba setelah masalah diperbaiki. `interrupted` atau koneksi cetak yang hilang berarti sebagian label mungkin sudah tercetak. Jangan kirim ulang otomatis; periksa label lalu cetak hanya lembar yang kurang. Cetak browser adalah tindakan fallback terpisah yang harus dipilih secara eksplisit.

Respons berhasil berarti printer sudah menerima data, bukan berarti semua label sudah keluar. Petugas tetap harus memeriksa label, terutama karena ada printer yang menerima pekerjaan cetak meskipun gulungan belum terpasang.
