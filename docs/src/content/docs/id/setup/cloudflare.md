---
title: "Cloudflare Workers"
description: "Atur koneksi D1, autentikasi, dan penerapan berdasarkan cabang untuk pengembangan dan produksi."
---

Aplikasi berjalan di Cloudflare Workers dengan koneksi D1 bernama `DB`. Cloudflare menyajikan `/docs/` dan indeks pencariannya sebagai aset statis publik dari rilis yang sama. Pengguna tidak perlu masuk atau membuka situs terpisah.

## Hubungkan basis data

Setelah [memasang dependensi](../local/), masuk ke akun Cloudflare tujuan. Untuk instalasi baru, buat basis data terpisah. Untuk instalasi yang sudah berjalan, gunakan ID yang sudah ada.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create warehouse-barcode-dev
pnpm exec wrangler d1 create warehouse-barcode
```

Di `wrangler.jsonc`, isi `database_id` pada `env.dev` dengan ID pengembangan. Isi `env.prod` dan koneksi tingkat teratas dengan ID produksi. Jangan memakai ID milik instalasi lain.

## Atur GitHub Actions

Buat lingkungan GitHub `dev` dan `prod`. Atur nilai berikut untuk masing-masing lingkungan:

- **Rahasia penerapan:** `CLOUDFLARE_ACCOUNT_ID` dan `CLOUDFLARE_API_TOKEN` dengan izin menerapkan Worker dan menjalankan migrasi D1.
- **Rahasia Worker:** `GOOGLE_CLIENT_ID`, `JWT_SECRET`, dan `SUPERADMIN_EMAILS`. Ikuti [pengaturan autentikasi](../local/) dan daftarkan asal HTTPS aplikasi di Google OAuth.
- **Variabel opsional:** `D1_DATABASE_ID` mengganti ID basis data selama alur kerja berjalan. `CUSTOM_DOMAIN` mengatur domain Worker.

:::caution
Jika ID klien Google kosong atau tidak tersedia, aplikasi melewati proses masuk. Isi rahasia Worker sebelum membuka akses. Nilai lokal di `.dev.vars` tidak ikut diterapkan.
:::

## Rilis dan verifikasi

Selesaikan [pengaturan awal rilis](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases). Kirim perubahan yang memicu rilis ke `dev` untuk membuat prarilis. Untuk produksi, gabungkan pull request otomatis ke `main` dengan **Create a merge commit**. [Alur kerja](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/.github/workflows/ci-deploy.yml) menjalankan pemeriksaan, menyiapkan image, menerapkan [migrasi tertunda](../migrations/), menyinkronkan rahasia yang diberikan, dan menerapkan Worker sebelum menerbitkan rilis.

Untuk menjalankannya secara manual, buka **Actions → CI, Deploy & Docker Image → Run workflow**. Pilih `dev` untuk pengembangan atau `main` untuk produksi. Jika versi tidak naik, alur kerja menerapkan build khusus commit tersebut tanpa membuat rilis baru. Periksa commit build di `/health` dan buka aplikasi di browser tanpa sesi aktif untuk memastikan pengguna harus masuk.

`pnpm deploy` menggunakan konfigurasi Worker bawaan. Perintah ini tidak memilih `dev` atau menjalankan migrasi.
