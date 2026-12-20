---
title: "Sesi dan impor Excel"
description: "Lanjutkan stok opname yang sudah ada, atau periksa berkas Excel gudang lalu mulai sesi baru."
---

Stok opname dimulai dari snapshot. Snapshot adalah berkas Excel berisi stok sistem untuk satu gudang pada waktu tertentu. Saat snapshot diimpor, barang-barangnya juga masuk ke katalog untuk cetak barcode.

## Lanjutkan sesi yang ada

Buka **Stok Opname → Pilih Sesi** (`/opname`). Cari berdasarkan nama gudang atau nama berkas, dan saring berdasarkan status jika perlu. Periksa nama berkas dan waktu snapshot, lalu pilih **Buka**. Jika sesi untuk stok opname ini masih aktif, lanjutkan sesi tersebut. Jangan impor berkas yang sama lagi.

**Lihat Sesi Sendiri** menampilkan sesi yang Anda buat; **Lihat Semua Sesi** menampilkan sesi semua pengguna, termasuk sesi Anda. Pembuat Sesi adalah orang yang mengimpor Snapshot; pemindahan Kunci Penghitungan tidak mengubah pembuatnya.

## Hapus sesi

Pembuat Sesi dapat membuka dan menghapus sesi sendiri yang terlihat tanpa izin hapus tambahan. **Hapus Semua Sesi** mengizinkan penghapusan sesi apa pun yang terlihat, termasuk milik orang lain; untuk melihatnya tetap diperlukan **Lihat Semua Sesi**. Sesi dapat dihapus meskipun Kunci Penghitungannya dipegang operator lain. Sesi yang belum selesai menampilkan peringatan tambahan sebelum konfirmasi terakhir: penghapusan menghentikan penghitungan dan membuang pemindaian yang belum tersimpan, termasuk yang tertunda pada operator lain. Penghapusan menghapus hasil hitung, pelacakan, pengeluaran tertunda, dan riwayat pemindaian secara permanen. Sesi lain dan katalog bersama tidak terpengaruh. Tindakan ini tidak dapat dibatalkan. Batalkan salah satu peringatan untuk mempertahankan sesi. Jika statusnya berubah, muat ulang dan periksa kembali sebelum mengonfirmasi lagi.

## Impor snapshot baru

Anda memerlukan izin **Stok Opname → Write**. Siapkan berkas `.xlsx` dengan ketentuan berikut:

- Paling banyak 20.000 baris barang.
- Ukuran berkas paling besar 8 MiB (64 MiB setelah diekstrak).
- Isi sel berupa nilai biasa, bukan rumus. Di Excel, salin selnya lalu gunakan **Tempel Nilai**.

| Kolom | Ketentuan | Contoh |
| --- | --- | --- |
| Kode barang | Wajib. Disimpan sebagai teks agar angka nol di depan tidak hilang. Setiap kode hanya boleh muncul sekali. Paling banyak 30 karakter. | `000781` |
| Nama barang | Wajib. Paling banyak 240 karakter. | Pengikat kabel |
| Satuan | Wajib. Paling banyak 7 karakter. | pcs |
| Stok sistem | Wajib. Berupa angka. Angka desimal dan angka negatif dari sistem stok Anda tetap diterima. | 48 |

1. Pilih **Impor snapshot gudang**. Isi nama gudang serta tanggal dan jam data stok tersebut, bukan waktu Anda mengunggah berkas.
2. Pilih berkas, lembar kerja, dan baris judul. Lalu cocokkan setiap kolom isian dengan kolom yang sesuai di berkas.
3. Periksa contoh data. Jika `000781` tampil sebagai `781`, angka nol di depannya sudah hilang di Excel. Ketik ulang kode lengkap sebagai teks di Excel, lalu muat ulang berkas. Mengubah format sel menjadi teks saja tidak akan mengembalikan angka nol yang hilang.
4. Pilih **Impor snapshot**. Pastikan sesi baru menampilkan gudang dan jumlah barang yang benar, lalu [mulai menghitung](../counting/).

Aplikasi memeriksa berkas di browser Anda terlebih dahulu. Data baru dikirim ke server setelah Anda memilih **Impor snapshot**.
