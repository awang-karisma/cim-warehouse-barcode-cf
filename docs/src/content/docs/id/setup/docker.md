---
title: "Hosting dengan Docker"
description: "Jalankan image Docker yang sudah diterbitkan di server Anda sendiri, lengkap dengan penyimpanan data, HTTPS, dan cadangan."
---

Image Docker menjalankan aplikasi di runtime Worker open-source milik Cloudflare (workerd) melalui Wrangler. Database berupa berkas SQLite yang disimpan di volume `warehouse-data` pada `/data`. Cloudflare tidak mendukung runtime ini untuk penggunaan produksi. Untuk layanan yang dikelola dan didukung Cloudflare, gunakan [Cloudflare Workers](../cloudflare/).

Setiap image menyertakan salinan panduan ini beserta indeks pencariannya di `/docs/` pada alamat aplikasi, misalnya [localhost:8787/docs/id/](http://localhost:8787/docs/id/). Anda tidak memerlukan container tambahan atau koneksi internet untuk membacanya.

Jika Anda membuat image sendiri, build memakai dokumentasi di folder `prebuilt-docs/` di folder utama repositori bila folder itu ada. Alur rilis menaruh dokumentasi yang sudah jadi, lengkap dengan tangkapan layar, di sana. Tanpa folder itu, image membuat dokumentasinya sendiri tanpa tangkapan layar dan menampilkan peringatan, karena build tidak punya browser untuk mengambilnya.

## Jalankan aplikasi

1. Pasang Docker beserta Compose. Di folder utama repositori, salin `.env.example` menjadi `.env`, lalu isi [tiga nilai untuk proses masuk](../local/). Docker tidak membaca `.dev.vars`.
2. Jika reverse proxy berjalan di server yang sama, atur `HOST_PORT=127.0.0.1:8787` agar aplikasi hanya bisa diakses lewat proxy. Atur `WAREHOUSE_IMAGE` ke tag rilis yang sudah Anda uji. Jika image bersifat privat, masuk dulu dengan `docker login ghcr.io`.
3. Jalankan aplikasi. Pastikan `/health` menampilkan `"status": "ok"` dan versi yang sesuai.

```sh
docker compose pull
docker compose up -d
curl http://localhost:8787/health
```

## Buka akses untuk pengguna

Pasang reverse proxy di depan aplikasi untuk menangani HTTPS. Blokir semua permintaan ke `/cdn-cgi/*` di proxy. Daftarkan alamat HTTPS publik di klien Google OAuth Anda. Pemindai kamera hanya berfungsi lewat HTTPS.

## Buat cadangan sebelum memperbarui

```sh
docker compose exec app node docker/backup.mjs
docker compose cp app:/data/backups ./backups
```

Simpan salinan cadangan di mesin lain. Lalu atur tag image yang baru dan jalankan lagi perintah untuk menjalankan aplikasi. Migrasi berjalan otomatis saat aplikasi dimulai. Jangan hapus volume data saat memperbarui.

[Panduan self-hosting](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/SELF_HOSTING.md) berisi contoh pengaturan Caddy, langkah pemulihan, dan cara mengimpor data dari Cloudflare D1.
