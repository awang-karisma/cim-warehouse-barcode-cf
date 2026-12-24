---
title: "Migrasi D1"
description: "Periksa dan terapkan perubahan database di lingkungan lokal, pengembangan, atau produksi tanpa tertukar."
---

Migrasi adalah berkas yang mengubah struktur database. [Alur kerja Cloudflare](../cloudflare/) menerapkan migrasi baru sebelum setiap penerapan, dan Docker menerapkannya setiap kali aplikasi dimulai. Untuk menjalankannya sendiri, bekerjalah dari folder utama repositori dan pastikan dulu database mana yang akan diubah.

:::caution[Pastikan database yang akan diubah]
`pnpm db:migrate:remote` mengubah database bawaan, yaitu **produksi**, bukan pengembangan. Jika CI mengatur `D1_DATABASE_ID`, pastikan `wrangler.jsonc` menunjuk ke database yang sama sebelum menjalankan perintah apa pun dari komputer Anda.
:::

## Database pengembangan

Masuk dengan `pnpm exec wrangler login`. Tampilkan migrasi yang belum diterapkan ke `warehouse-barcode-dev`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env dev --config wrangler.jsonc
```

Periksa daftarnya. Terapkan migrasi hanya jika Wrangler menampilkan database pengembangan:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env dev --config wrangler.jsonc
```

Jalankan lagi perintah daftar untuk memastikan tidak ada yang tersisa.

## Database lokal

Jalankan `pnpm db:migrate:local`. Perintah ini hanya mengubah database di komputer Anda.

## Database produksi

Pastikan Anda punya cadangan yang bisa dipulihkan. Tampilkan migrasi yang belum diterapkan ke `warehouse-barcode`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env prod --config wrangler.jsonc
```

Periksa berkasnya, lalu terapkan pada jadwal rilis yang sudah direncanakan:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env prod --config wrangler.jsonc
```

## Tambahkan perubahan database

Jangan pernah mengubah migrasi yang sudah diterapkan. Sebagai gantinya, tambahkan berkas SQL baru di `migrations/` dengan nomor berikutnya. Uji di komputer Anda, lalu di pengembangan. Contohnya, `0002` menambah penyimpanan untuk salinan cloud antrean cetak, dan `0003` mengisi satuan barang dari snapshot stok sebelumnya.
