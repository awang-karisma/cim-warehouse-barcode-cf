---
title: "Cloudflare Workers"
description: "Atur database, proses masuk, dan penerapan otomatis untuk situs pengembangan dan produksi."
---

Aplikasi berjalan di Cloudflare Workers dan menyimpan datanya di database D1 yang terhubung dengan nama `DB`. Penerapan yang sama juga menyajikan dokumentasi ini beserta indeks pencariannya di `/docs/`. Dokumentasi bersifat publik dan tidak perlu masuk.

## Hubungkan database

Setelah [memasang dependensi](../local/), masuk ke akun Cloudflare yang benar. Untuk instalasi baru, buat satu database untuk pengembangan dan satu untuk produksi. Jika database sudah ada, gunakan ID-nya.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create warehouse-barcode-dev
pnpm exec wrangler d1 create warehouse-barcode
```

Di `wrangler.jsonc`:

- Isi `database_id` di bawah `env.dev` dengan ID database pengembangan.
- Isi `database_id` di bawah `env.prod` dan di `d1_databases` tingkat teratas dengan ID database produksi.

Jangan pernah menyalin ID database dari instalasi lain.

## Atur GitHub Actions

Di GitHub, buat dua lingkungan (environment) bernama `dev` dan `prod`. Tambahkan nilai berikut ke masing-masing:

- **Rahasia (secrets):** `CLOUDFLARE_API_TOKEN` yang bisa menerapkan Worker dan mengubah database D1, serta `JWT_SECRET` untuk aplikasi.
- **Variabel (variables):** `CLOUDFLARE_ACCOUNT_ID`, serta `GOOGLE_CLIENT_ID` dan `SUPERADMIN_EMAILS` untuk aplikasi. Lihat [Atur proses masuk](../local/) untuk nilai aplikasi. Di Google OAuth, daftarkan alamat HTTPS situs sebagai asal yang diizinkan.
- **Variabel opsional:** `D1_DATABASE_ID` menggantikan ID database dari `wrangler.jsonc` untuk lingkungan tersebut. `CUSTOM_DOMAIN` mengatur domain khusus untuk Worker.

Rahasia repositori opsional, di luar lingkungan: `REPOSITORY_PUSH_ACCESS` jika `dev` atau `main` dilindungi (lihat [persiapan rilis satu kali](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases)), dan, hanya untuk alur kerja **Refresh docs screenshots**, `ACCURATE_EMAIL` dan `ACCURATE_PASSWORD` akun uji Accurate Online.

:::caution
Jika ID klien Google kosong atau tidak ada, siapa pun bisa memakai aplikasi tanpa masuk. Isi rahasia dan variabel aplikasi sebelum membagikan alamatnya. Nilai di berkas `.dev.vars` lokal tidak ikut diterapkan.
:::

## Rilis dan periksa

Pertama, selesaikan [pengaturan rilis satu kali](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases).

- **Pengembangan:** push perubahan yang memicu rilis (misalnya commit `feat:` atau `fix:`) ke `dev`. Ini menerbitkan prerelease.
- **Produksi:** gabungkan pull request otomatis ke `main` dengan **Create a merge commit**.

[Alur kerja](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/.github/workflows/ci-deploy.yml) menjalankan pemeriksaan dan membuat dokumentasi. Setelah pemeriksaan lolos, alur ini membuat image Docker dan Worker secara bersamaan. Hanya jika keduanya berhasil, alur ini menerapkan [migrasi yang tertunda](../migrations/), mengunggah rahasia dan variabel aplikasi yang Anda isi, menerapkan Worker, memberi tag image Docker, lalu menerbitkan rilis.

Untuk menjalankannya secara manual, buka **Actions → CI, Deploy & Docker Image → Run workflow**. Pilih cabang `dev` untuk pengembangan atau `main` untuk produksi. Jika tidak ada yang baru untuk dirilis, commit saat ini tetap diterapkan tanpa membuat rilis.

Setelah penerapan, buka `/health` untuk memeriksa commit. Lalu buka aplikasi di jendela browser pribadi (incognito) untuk memastikan aplikasi meminta Anda masuk.

`pnpm deploy` memakai pengaturan Worker bawaan. Perintah ini tidak menerapkan ke `dev` dan tidak menjalankan migrasi.
