---
title: "Sesi dan impor Excel"
description: "Lanjutkan stok opname yang sudah ada, atau periksa berkas Excel gudang lalu mulai sesi baru."
---

Stok opname dimulai dari snapshot. Snapshot adalah berkas Excel berisi stok sistem untuk satu gudang pada waktu tertentu. Saat snapshot diimpor, barang-barangnya juga masuk ke katalog untuk cetak barcode.

## Sebelum mulai: buka Stok Opname di Accurate Online

**Mulai Stok Opname terkait di Accurate Online sebelum mengekspor snapshot gudang atau memulai sesi baru di aplikasi ini.** Buat **Perintah Stok Opname** untuk gudang tersebut, lalu mulai **Hasil Stok Opname** hingga perintah berstatus **Dalam Penghitungan**. Lihat [panduan Stok Opname Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/mengenal-fitur-perintah-stok-opname/).

Jangan mencatat transaksi barang masuk atau keluar untuk gudang yang sedang dihitung selama proses penghitungan. Pertahankan sesi Accurate Online tetap aktif sampai hasil akhir dari aplikasi ini diimpor dan disimpan pada perintah yang sama, lalu perintah diproses dengan **Proses Opname**. Catat transaksi pengiriman yang tertunda hanya setelahnya, agar jumlah barang yang telah dikirim tidak dikurangi dua kali. Aplikasi ini tidak memeriksa status sesi Accurate secara otomatis.

## Ekspor stok dan referensi pelacakan dari Accurate Online

Simpan dua berkas Excel referensi untuk gudang dan batas waktu penghitungan yang sama. Accurate menyediakan laporan bawaan untuk keduanya; laporan pelacakan tidak perlu dimodifikasi untuk menampilkan tanggal kedaluwarsa.

1. **Stok gudang:** buka **Daftar Laporan → Gudang → Kuantitas Barang per Gudang**. Pada **Parameter Laporan → Umum**, isi **Per Tanggal**, pilih **[Semua Kategori]** (atau kategori yang dicakup opname), dan pilih cabang serta gudang yang benar. Pilih **Tampilkan**. Gunakan **Modifikasi → Kolom Data** bila perlu untuk menambahkan **Kode Barang**, **Satuan**, **No. Seri** (pelacakan aktif), **Tipe Nomor Seri**, dan **Pakai tanggal kadaluarsa**. Kolom tersebut tersedia pada pemilih kolom yang diperiksa; ikuti [panduan modifikasi laporan Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/pesanan-belum-proses/). Gunakan **Ekspor → Excel**. Simpan kode barang, nama, satuan, dan kuantitas gudang untuk Snapshot. Lihat juga [panduan laporan stok gudang Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/konversi-satuan-gudang/).
2. **Referensi lot dan seri (bawaan):** buka **Daftar Laporan → Gudang → Stok Nomor Seri/Produksi per Gudang**. Isi **Per Tanggal** dengan batas waktu yang sama. Pada **Barang & Jasa**, pilih barang terkait atau kosongkan untuk semua barang. Pilih **Tampilkan**, lalu **Ekspor → Excel**. Laporan mengelompokkan data berdasarkan **Kode Barang**, **Nama Barang**, dan gudang. Laporan sudah menampilkan **No Seri/Produksi**, **Kuantitas**, **Tgl Kadaluarsa**, dan **Sisa Hari(Kadaluarsa)**. Pertahankan judul kelompok agar setiap nomor terkait dengan barang dan gudang yang tepat. Gunakan hanya gudang yang sedang dihitung.
3. Cocokkan kuantitas nomor dengan laporan stok gudang berdasarkan kode barang, gudang, dan satuan yang sama. Laporan pelacakan menampilkan total kelompok serta baris setiap nomor; jangan menjumlahkan keduanya. Periksa selisih di Accurate. Jangan gunakan tanda hubung sebagai pengganti identitas yang tidak diketahui.

**Jangan gunakan Umur Nomor Seri/Batch sebagai saldo pelacakan acuan.** Pada perusahaan uji, laporan umur masih menampilkan lot yang sudah tidak ada pada laporan stok per nomor. Laporan stok per nomor sesuai dengan kuantitas gudang setelah Stok Opname diproses.

**Opsi satu berkas:** gunakan laporan kustom hanya jika hasil ekspornya mencakup seluruh barang dalam cakupan opname, termasuk barang tanpa pelacakan, beserta saldo lot/seri dan tanggal kedaluwarsa sebenarnya. Pemilih kolom pada laporan stok gudang menyediakan status dan tipe pelacakan, tetapi tidak ditemukan kolom saldo lot/seri sebenarnya. Laporan kustom Accurate yang menggabungkan kedua sumber belum terverifikasi. Untuk saat ini, dua laporan bawaan merupakan cara persiapan yang disarankan. Simpan hasil ekspor asli; tidak perlu membuat berkas dengan lembar tambahan atau menggabungkan data secara manual untuk menyimpan referensinya.

Kolom dan saldo yang ditampilkan oleh kedua laporan bawaan telah diperiksa pada perusahaan uji Accurate. Unduhan Excel laporan pelacakan telah dimulai, tetapi susunan sel berkasnya belum diperiksa. Saat ini aplikasi hanya mengimpor Snapshot per barang seperti dijelaskan di bawah; simpan berkas pelacakan terpisah untuk rekonsiliasi. Identitas pada berkas tersebut adalah referensi pembukuan, bukan bukti barang secara fisik masih ada.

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
