---
title: "Pengembangan lokal"
description: "Jalankan aplikasi Solid dengan Worker dan D1 lokal, lalu uji perubahan kode atau dokumentasi."
---

Gunakan Node.js 24 dan pnpm 12. Jalankan perintah dari direktori utama [repositori](https://github.com/awang-karisma/cim-warehouse-barcode-cf).

## Jalankan aplikasi

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

Buka [localhost:3000](http://localhost:3000) atau alamat yang ditampilkan Vite. Wrangler memisahkan data D1 lokal dari basis data jarak jauh.

:::danger[Batasi akses lokal]
Tanpa `GOOGLE_CLIENT_ID`, setiap permintaan mendapat akses superadmin tanpa proses masuk. Gunakan mode ini hanya di localhost dengan data uji. Atur autentikasi sebelum memberi akses ke pengguna lain.
:::

## Uji proses masuk

Di klien web Google OAuth, daftarkan asal JavaScript yang tepat, termasuk porta. Isi berkas lokal `.dev.vars` yang diabaikan Git, lalu jalankan ulang Vite:

| Kunci | Nilai |
| --- | --- |
| `GOOGLE_CLIENT_ID` | ID klien web, bukan rahasia klien |
| `JWT_SECRET` | Kunci baru minimal 32 byte. Buat dengan `openssl rand -base64 48`. |
| `SUPERADMIN_EMAILS` | Daftar email admin yang dipisahkan koma, termasuk admin pertama |

Gunakan kunci berbeda untuk tiap lingkungan. Periksa email akun sebelum [mengelola akses](../../access/).

## Uji perubahan

Antarmuka Solid ada di `src/pages/` dan `src/routes/`. Periksa `src/api.ts` untuk permintaan dan `src/server/` untuk logika server. Perubahan skema menggunakan [migrasi bernomor](../migrations/).

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm test --run
pnpm build
```

## Ubah dokumentasi

`pnpm dev` membuat salinan panduan beserta indeks pencarian di `/docs/id/` sebelum aplikasi berjalan. Untuk melihat perubahan secara langsung, jalankan `pnpm --dir docs dev` dan buka alamat yang ditampilkan Astro.

Ubah Markdown di `docs/src/content/docs/` beserta terjemahannya di `id/`. Tambahkan jalur baru di `docs/astro.config.mjs`. Jalankan `pnpm --dir docs build` untuk memperbarui salinan dan indeks pencarian di aplikasi. Perintah `pnpm build` berikutnya akan menyertakan keduanya secara otomatis.
