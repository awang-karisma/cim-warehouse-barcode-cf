---
title: "Pemecahan masalah"
description: "Atasi masalah umum: menu tidak muncul, kamera tidak terbuka, jumlah salah, antrean cetak kosong, dan label tidak pas."
---

## Ruang kerja tidak muncul di menu

Pastikan Anda masuk dengan alamat email yang benar. Jika akun sudah disetujui, minta administrator memeriksa apakah peran Anda punya izin **Baca** untuk ruang kerja tersebut. Lihat [Pengguna dan peran](../access/). Mengganti bahasa tidak mengubah akses Anda.

## Kamera tidak mau terbuka

Kamera hanya berfungsi jika aplikasi dibuka lewat HTTPS atau localhost. Izinkan akses kamera untuk aplikasi di pengaturan browser. Jika perangkat tidak punya kamera yang berfungsi, ketik kodenya secara manual atau gunakan pemindai barcode yang mengetik ke kolom seperti papan ketik.

## Pemindaian hilang atau terhitung dua kali

Sebelum memindai ulang, periksa sesi, siapa yang memegang kunci, riwayat pemindaian, dan pemindaian yang masih menunggu di antrean. Bandingkan jumlah tersimpan dengan barang di rak. Jika salah, gunakan [Ubah](../stock/counting/) untuk mengisi jumlah yang benar.

## Pindai Cepat tidak menemukan barang

Periksa apakah angka nol di depan kode hilang. Katalog hanya berisi barang dari [snapshot yang sudah diimpor](../stock/sessions/). Jika barangnya tidak ada, tambahkan baris secara manual dan periksa barcode-nya di pratinjau cetak.

## Antrean cetak kosong

Antrean hanya tersimpan di satu browser. Kembali ke browser dan akun yang Anda pakai sebelumnya. Di perangkat lain, Anda bisa [memulihkan salinan cloud](../labels/queue/), tetapi periksa dulu apakah perangkat ini masih punya baris antrean yang Anda perlukan. Baris yang belum pernah disimpan ke cloud tidak bisa dipulihkan dari server.

## Label tidak pas dengan stiker

Di jendela cetak browser, periksa ukuran kertas, skala 100%, margin, serta header dan footer. Jika pratinjau cetaknya sudah salah, periksa [preset dan tata letak](../labels/design/) serta jumlah posisi yang dilewati. Jalankan [Cetak Uji](../labels/printing/#periksa-preset-dengan-cetak-uji) setiap kali ada perubahan.

## Perubahan tidak muncul di server yang dimaksud

Buka `/health` di server tersebut untuk melihat versi dan commit yang sedang berjalan. Untuk perubahan database, [lihat daftar migrasi yang tertunda](../setup/migrations/) di lingkungan yang benar sebelum menerapkan apa pun.
