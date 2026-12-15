---
title: "Hosting dengan Docker"
description: "Jalankan image dengan penyimpanan permanen, proksi balik yang aman, dan cadangan data."
---

Image menjalankan Worker melalui server lokal Wrangler. D1 memakai SQLite di volume `warehouse-data` pada `/data`. Cloudflare tidak mendukung server ini sebagai host produksi. Untuk layanan terkelola, gunakan [Cloudflare Workers](../cloudflare/).

Setiap image menyertakan panduan dan indeks pencarian sendiri. Buka `/docs/id/` pada host aplikasi, misalnya [localhost:8787/docs/id/](http://localhost:8787/docs/id/). Anda tidak perlu kontainer tambahan atau koneksi internet untuk membaca panduan.

## Jalankan untuk jaringan internal

1. Pasang Docker dengan Compose. Di direktori utama repositori, salin `.env.example` ke `.env` dan isi [tiga nilai autentikasi](../local/). Docker tidak membaca `.dev.vars`.
2. Jika proksi balik berjalan pada host yang sama, isi `HOST_PORT=127.0.0.1:8787`. Atur `WAREHOUSE_IMAGE` ke tag rilis yang sudah diuji. Gunakan `docker login ghcr.io` jika paket bersifat privat.
3. Jalankan aplikasi dan pastikan respons pemeriksaan menampilkan `status` bernilai `ok` serta versi yang diharapkan.

```sh
docker compose pull
docker compose up -d
curl http://localhost:8787/health
```

## Aktifkan akses browser

Tangani HTTPS di proksi balik dan blokir `/cdn-cgi/*` sebelum meneruskan permintaan ke aplikasi. Daftarkan asal HTTPS yang diakses pengguna di Google OAuth. Pemindaian kamera memerlukan koneksi aman.

## Cadangkan sebelum memperbarui

```sh
docker compose exec app node docker/backup.mjs
docker compose cp app:/data/backups ./backups
```

Simpan salinan di luar host. Atur tag image baru lalu ulangi perintah untuk menjalankan aplikasi. Migrasi berjalan otomatis saat aplikasi dimulai. Jangan hapus volume data saat memperbarui.

Lihat [panduan hosting](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/SELF_HOSTING.md) untuk contoh konfigurasi Caddy, pemulihan data, dan impor hasil ekspor Cloudflare D1.
