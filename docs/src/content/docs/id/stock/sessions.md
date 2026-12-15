---
title: "Sesi dan impor Excel"
description: "Cari sesi yang sudah ada atau periksa snapshot gudang sebelum memulai sesi baru."
---

Snapshot berisi stok sistem untuk satu gudang pada waktu tertentu. Data barangnya juga masuk ke katalog barcode.

## Lanjutkan sesi

Buka **Stok Opname → Pilih Sesi** (`/opname`). Cari nama gudang atau berkas, lalu saring berdasarkan status. Periksa sumber dan waktu snapshot sebelum memilih **Buka**. Jika sesi masih aktif, lanjutkan sesi tersebut tanpa mengimpor ulang berkas yang sama.

## Impor snapshot baru

Anda memerlukan izin tulis (**Write**) untuk Stok Opname. Siapkan berkas `.xlsx` dengan maksimal 20.000 baris stok terisi, ukuran 8 MiB terkompresi dan 64 MiB setelah diekstrak. Ganti rumus dengan hasilnya.

| Kolom | Syarat | Contoh |
| --- | --- | --- |
| Kode barang | Teks unik di Excel, termasuk nol di depan | `000781` |
| Nama barang | Wajib diisi | Pengikat kabel |
| Satuan | Wajib diisi | pcs |
| Stok sistem | Angka nol atau lebih | 48 |

1. Pilih **Impor snapshot gudang**. Isi gudang dan waktu acuan data stok, bukan waktu unggah.
2. Pilih berkas, lembar kerja, dan baris judul. Petakan setiap isian ke kolom sumber.
3. Periksa contoh data. Jika `000781` terbaca sebagai `781`, ketik ulang kode lengkap sebagai teks di Excel lalu muat kembali berkas. Mengubah format sel saja tidak akan mengembalikan angka nol yang hilang.
4. Pilih **Impor snapshot**. Periksa gudang dan jumlah jenis barang sebelum [mencatat stok fisik](../counting/).

Aplikasi menampilkan pratinjau secara lokal dan baru mengirim snapshot ke server setelah Anda mengonfirmasi.
