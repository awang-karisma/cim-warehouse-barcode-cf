---
title: "Pengembangan lokal"
description: "Jalankan aplikasi di komputer Anda dengan Worker dan database lokal, lalu periksa perubahan kode atau dokumentasi."
---

Anda memerlukan Node.js 24 dan pnpm 12. Jalankan semua perintah dari folder utama [repositori](https://github.com/awang-karisma/cim-warehouse-barcode-cf).

## Jalankan aplikasi

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

Buka [localhost:3000](http://localhost:3000), atau alamat yang ditampilkan Vite. Wrangler menyimpan database lokal terpisah dari database online.

:::danger[Tanpa proses masuk, semua orang menjadi admin]
Jika `GOOGLE_CLIENT_ID` tidak diisi, aplikasi melewati proses masuk dan memberi semua pengunjung akses superadmin penuh. Gunakan mode ini hanya di komputer Anda sendiri dengan data uji. Atur proses masuk sebelum orang lain bisa membuka aplikasi.
:::

## Atur proses masuk

Di Google Cloud, buat klien web OAuth dan daftarkan alamat yang Anda pakai sebagai asal JavaScript yang diizinkan, lengkap dengan nomor port. Isi nilai berikut di berkas `.dev.vars` (berkas ini diabaikan Git), lalu jalankan ulang Vite:

| Kunci | Nilai |
| --- | --- |
| `GOOGLE_CLIENT_ID` | ID klien web. Jangan pakai rahasia klien. |
| `JWT_SECRET` | Kunci rahasia acak yang baru, minimal 32 byte. Buat dengan `openssl rand -base64 48`. |
| `SUPERADMIN_EMAILS` | Alamat email para administrator, dipisahkan koma. Sertakan administrator pertama. |

Jika `GOOGLE_CLIENT_ID` sudah diisi tetapi `JWT_SECRET` kosong atau terlalu pendek, aplikasi tidak akan mengizinkan siapa pun masuk. Gunakan kunci rahasia yang berbeda untuk setiap lingkungan. Masuk dan periksa alamat email Anda sebelum [mengatur akses](../../access/).

## Periksa perubahan Anda

Tampilan aplikasi ada di `src/pages/` dan `src/routes/`. Permintaan ke server dimulai di `src/api.ts`, dan kode server ada di `src/server/`. Perubahan database ditulis di [berkas migrasi bernomor](../migrations/).

Sebelum commit, jalankan:

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm test --run
pnpm build
```

## Ubah dokumentasi ini

`pnpm dev` membuat salinan dokumentasi yang bisa dicari di `/docs/` sebelum menjalankan aplikasi. Untuk melihat perubahan secara langsung, jalankan `pnpm --dir docs dev` dan buka alamat yang ditampilkan Astro.

Halaman bahasa Inggris berupa berkas Markdown di `docs/src/content/docs/`. Setiap halaman punya versi bahasa Indonesia di jalur yang sama di dalam `id/`. Perbarui keduanya. Jika menambah halaman baru, tambahkan ke menu samping di `docs/astro.config.mjs`. Jalankan `pnpm --dir docs build` untuk memperbarui salinan dan indeks pencarian yang disajikan aplikasi. `pnpm build` juga melakukannya secara otomatis.

Tangkapan layar di dokumentasi berupa berkas gambar yang disimpan di repositori, di `docs/src/assets/screenshots/`. Build memakainya apa adanya dan tidak pernah mengambil yang baru. Setelah mengubah sebuah layar, perbarui tangkapan layarnya dengan `pnpm docs:screenshots` (jalankan `pnpm exec playwright install chromium` sekali lebih dulu), periksa gambar barunya, lalu commit. Anda juga bisa menjalankan alur kerja **Refresh docs screenshots** dari tab Actions repositori, yang membuka pull request berisi gambar yang berubah. Jika Anda sudah punya dokumentasi yang selesai dibuat, isi `DOCS_PREBUILT_DIR` dengan foldernya, misalnya `DOCS_PREBUILT_DIR=prebuilt-docs pnpm build`. Build lalu menyalin folder itu ke `public/docs/` dan melewati pembuatan dokumentasi. Alur rilis membuat dokumentasi sekali dengan cara ini dan memakainya untuk penerapan Cloudflare maupun image Docker.
