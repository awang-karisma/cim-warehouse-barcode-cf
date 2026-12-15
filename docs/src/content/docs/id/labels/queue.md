---
title: "Antrean cetak"
description: "Masukkan barang, pindai katalog, impor Excel, atau pindahkan antrean ke perangkat lain."
---

Buka **Cetak Barcode → Antrean Cetak** (`/barcode`). Setiap baris terpilih berisi data label. Dalam mode sesuai kuantitas, **Jumlah** menentukan banyaknya salinan, bukan saldo stok.

## Tambahkan barang

- **Satu barang:** Pilih **Tambah Baris**. Isi kode, nama, nilai barcode, jumlah, dan satuan. Periksa nilai barcode terpisah dari kode yang ditampilkan. Di ponsel, pilih **Ubah** untuk kolom tambahan.
- **Barang katalog:** Di **Pindai Cepat / Tambah Barcode**, pindai barcode atau cari kode atau nama. Periksa satuan dan nama sebelum memilih. Satuan berasal dari snapshot terakhir yang diimpor untuk barang tersebut.
- **Barang hasil opname:** [Kirim pilihan dari Stok Opname](../../stock/results/).

## Impor daftar Excel

1. Pilih **Impor Excel**, tentukan lembar kerja `.xlsx` dan baris judul.
2. Petakan kolom dan periksa contoh data. Simpan kode sebagai teks dan ganti rumus dengan nilainya. Nama wajib diisi. Satuan boleh kosong. Jumlah salinan harus bilangan bulat positif. Jika kosong, nilainya satu.
3. Pilih **Tambah ke antrean** untuk mempertahankan baris lama. **Ganti antrean** akan menghapusnya.
4. Centang hanya baris yang akan dicetak, lalu [pilih media label](../design/).

## Pindahkan antrean ke perangkat lain

Antrean dan pilihan tersimpan di IndexedDB pada browser ini untuk akun Anda. Tidak ada sinkronisasi otomatis.

1. Di perangkat asal, pilih **Salinan cloud → Simpan ke cloud**. Tindakan ini menimpa satu-satunya salinan cloud akun Anda (maksimal 32 MiB).
2. Di perangkat tujuan, masuk dengan akun yang sama. Periksa pekerjaan lokal sebelum memilih **Pulihkan dari cloud**. Pemulihan mengganti baris lokal, bukan menggabungkannya.

Jika ada konflik, muat ulang dan bandingkan jumlah baris sebelum memilih salinan yang akan dipertahankan.
