---
title: "Migrasi D1"
description: "Tinjau dan terapkan perubahan skema D1 lokal, pengembangan, atau produksi tanpa salah memilih lingkungan."
---

[Alur kerja Cloudflare](../cloudflare/) menjalankan migrasi tertunda sebelum menerapkan Worker. Docker menjalankannya saat aplikasi dimulai. Untuk migrasi manual, jalankan perintah dari direktori utama repositori dan periksa tujuan terlebih dahulu.

:::caution[Periksa ID basis data]
`pnpm db:migrate:remote` menargetkan basis data **produksi** bawaan, bukan dev. Jika CI memakai `D1_DATABASE_ID`, pastikan entri yang sesuai di `wrangler.jsonc` menunjuk ke basis data yang sama sebelum menjalankan perintah dari komputer Anda.
:::

## Lingkungan pengembangan

Masuk dengan `pnpm exec wrangler login`. Tampilkan migrasi yang tertunda untuk `warehouse-barcode-dev`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env dev --config wrangler.jsonc
```

Periksa daftar dan lanjutkan hanya jika Wrangler menampilkan basis data pengembangan yang benar:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env dev --config wrangler.jsonc
```

Ulangi perintah pertama untuk memastikan tidak ada migrasi yang tertunda.

## Pengembangan lokal

Jalankan `pnpm db:migrate:local`. Perintah ini hanya mengubah basis data D1 lokal milik Wrangler.

## Lingkungan produksi

Pastikan tersedia titik pemulihan. Tampilkan migrasi yang tertunda untuk `warehouse-barcode`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env prod --config wrangler.jsonc
```

Periksa berkas dan terapkan pada waktu rilis yang disepakati:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env prod --config wrangler.jsonc
```

## Tambahkan perubahan skema

Tambahkan berkas SQL dengan nomor berikutnya di `migrations/`. Jangan mengubah migrasi yang sudah diterapkan. Uji secara lokal lalu di dev. Sebagai contoh, `0002` menambahkan penyimpanan antrean cloud dan `0003` mengisi satuan katalog dari snapshot stok.
