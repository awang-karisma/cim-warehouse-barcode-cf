---
title: "Pemecahan masalah"
description: "Atasi menu yang hilang, gangguan kamera, kesalahan jumlah, antrean kosong, dan posisi cetak."
---

## Menu tidak muncul

Periksa email yang digunakan. Jika akun sudah disetujui, minta administrator memeriksa izin **Read** untuk menu tersebut di [Pengguna dan peran](../access/). Mengganti bahasa tidak mengubah izin.

## Kamera tidak terbuka

Gunakan alamat aplikasi HTTPS atau localhost. Izinkan akses kamera untuk situs tersebut di browser. Jika kamera tidak bisa dipakai, ketik kode lengkap atau gunakan pemindai yang berfungsi seperti papan ketik.

## Pemindaian hilang atau terhitung dua kali

Periksa sesi, pemegang kunci, riwayat, dan antrean pemindaian sebelum memindai ulang. Cocokkan jumlah tersimpan dengan stok fisik. Gunakan [Ubah](../stock/counting/) untuk koreksi.

## Pindai Cepat tidak menemukan barang

Periksa angka nol di depan kode. Katalog berasal dari [snapshot yang diimpor](../stock/sessions/). Jika barang belum ada, masukkan baris secara manual dan periksa nilai barcode di pratinjau.

## Antrean cetak kosong

Gunakan kembali profil browser dan akun asal. Di perangkat lain, [pulihkan salinan cloud](../labels/queue/) hanya setelah memeriksa pekerjaan lokal. Baris yang belum disimpan ke cloud tidak tersedia di server.

## Posisi stiker bergeser

Periksa ukuran kertas, skala 100%, margin, serta kepala dan kaki halaman. Jika pratinjau sudah salah, periksa [preset dan tata letak](../labels/design/) serta posisi yang dilewati. Uji satu lembar setelah setiap perubahan.

## Perubahan muncul di lingkungan yang salah

Periksa versi dan commit di `/health`. Untuk perubahan skema, [lihat migrasi yang tertunda](../setup/migrations/) di lingkungan tujuan sebelum menerapkannya.
