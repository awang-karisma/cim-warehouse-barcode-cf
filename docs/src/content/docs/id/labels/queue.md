---
title: "Antrean cetak"
description: "Masukkan barang satu per satu, dari katalog, atau dari Excel, lalu pindahkan antrean ke perangkat lain."
---

Buka **Cetak Barcode → Antrean Cetak** (`/barcode`). Setiap baris yang dicentang di antrean akan menjadi satu label atau lebih. **Jumlah** adalah banyaknya label yang dicetak untuk baris tersebut, bukan jumlah stok.

## Tambahkan barang

- **Satu per satu:** Pilih **Tambah Baris**. Isi kode barang, nama, nilai barcode, jumlah, dan satuan. Nilai barcode adalah data yang dibaca pemindai, jadi pastikan benar. Nilainya boleh berbeda dari kode barang. Di ponsel, pilih **Ubah** untuk melihat semua kolom.
- **Dari katalog:** Di **Pindai Cepat / Tambah Barcode**, pindai barcode atau cari berdasarkan kode atau nama barang. Periksa nama dan satuannya sebelum memilih. Katalog berasal dari snapshot stok yang sudah diimpor, dan satuannya diambil dari snapshot terbaru untuk barang tersebut.
- **Dari stok opname:** [Kirim barang yang sudah dihitung dari Stok Opname](../../stock/results/).

## Impor daftar dari Excel

1. Pilih **Impor Excel**. Pilih berkas `.xlsx`, lembar kerja, dan baris judul.
2. Cocokkan kolom dengan isiannya, lalu periksa contoh data.
   - Kode barang harus disimpan sebagai teks agar angka nol di depan tidak hilang.
   - Ganti rumus dengan nilai biasa.
   - Nama barang wajib diisi. Satuan boleh kosong.
   - Jumlah harus bilangan bulat, minimal 1. Jika dikosongkan atau kolomnya tidak dipilih, setiap baris mendapat 1 label.
3. Pilih **Tambah ke antrean** untuk mempertahankan baris yang sudah ada, atau **Ganti antrean** untuk menghapusnya terlebih dahulu.
4. Baris hasil impor otomatis tercentang. Hapus centang pada baris yang tidak ingin dicetak, lalu [pilih tata letak label](../design/).

## Pindahkan antrean ke perangkat lain

Antrean hanya tersimpan di browser ini, untuk akun Anda. Antrean tidak tersinkron otomatis antarperangkat. Untuk memindahkannya:

1. Di perangkat pertama, pilih **Salinan cloud → Simpan ke cloud**. Anda hanya punya satu salinan cloud (maksimal 32 MiB). Menyimpan akan menimpa salinan sebelumnya.
2. Di perangkat lain, masuk dengan akun yang sama. Jika perangkat itu masih punya baris antrean yang Anda perlukan, selesaikan atau simpan dulu. Lalu pilih **Pulihkan dari cloud**. Pemulihan mengganti baris di perangkat tersebut, bukan menggabungkannya.

Jika aplikasi melaporkan konflik, muat ulang halaman dan bandingkan jumlah baris sebelum memutuskan salinan mana yang dipakai.
