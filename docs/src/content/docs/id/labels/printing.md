---
title: "Pratinjau dan cetak"
description: "Atur jumlah label, lewati stiker yang sudah terpakai, dan cetak pekerjaan besar per batch dengan ukuran sebenarnya."
---

Sebelum mulai, centang baris yang ingin dicetak di [antrean cetak](../queue/), dan pastikan [preset](../design/) sesuai dengan label yang terpasang di printer.

## Atur jumlah label dan posisi awal

Di **Desainer Label**, buka **Pengaturan cetak**:

- **Label per barang:** pilih **Sesuai Qty (N)** untuk mencetak sesuai jumlah di setiap baris, atau **Tunggal (1x)** untuk mencetak satu label per baris yang dicentang.
- **Lewati Slot Terpakai pada Lembar:** jika lembar stiker sudah terpakai sebagian, isi jumlah stiker yang sudah terpakai (maksimal 50). Pencetakan dimulai setelahnya. Isi 0 untuk lembar baru.

Lalu pilih **Gunakan untuk pekerjaan ini** agar pengaturan tersebut dipakai.

Di tab **Antrean Cetak**, **Rencana Cetak** menampilkan total label dan peta lembar pertama. Buka **Pratinjau Cetak** untuk memeriksa kode dan teks yang akan dicetak.

## Cetak pekerjaan besar per batch

Setiap batch memuat paling banyak **500 posisi label**, termasuk posisi kosong dan yang dilewati. Misalnya, lembar dengan 4 kolom dan 10 baris punya 40 posisi, jadi satu batch memuat paling banyak 12 lembar (480 posisi).

Atur **Lembar pertama** dan **Lembar terakhir** untuk memilih lembar yang akan dicetak. Setelah satu batch tercetak, pilih **Batch berikutnya** untuk lanjut.

## Cetak lembar uji terlebih dahulu

1. Atur rentang hanya untuk lembar pertama, lalu pilih **Cetak Label**.
2. Di jendela cetak browser, pilih printer dan ukuran kertas yang sesuai. Atur skala ke **ukuran sebenarnya (100%)**, matikan header dan footer, dan atur margin ke tidak ada.
3. Pastikan label pertama dan terakhir pas dengan stikernya, lalu pindai satu barcode hasil cetak. Jika keduanya sesuai, cetak sisanya. Mulai dari lembar berikutnya agar lembar uji tidak tercetak dua kali.
