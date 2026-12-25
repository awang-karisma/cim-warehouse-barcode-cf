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

## Uji gulungan dengan Helper lokal

1. Di **Desainer Label → Media**, pilih **Gulungan** untuk kertas. Sesuaikan lebar media, tinggi satu baris, ukuran label, jumlah kolom, dan margin dengan gulungan yang terpasang. Jalur Helper menggunakan 203 dpi. Periksa resolusi printer sebelum mencetak.
2. Pilih **Pelacakan media**: **Kontinu** untuk media tanpa jeda, **Celah web** untuk label yang terpisah pada kertas alas, atau **Tanda hitam** untuk gulungan dengan tanda registrasi. Ukuran celah pada tata letak tidak menentukan sensor. Jika printer melewati label, kalibrasi sensor sesuai panduan printer. Helper tidak melakukan kalibrasi.
3. Pilih **Gunakan untuk pekerjaan ini**. Masukkan satu kode uji dan gunakan **Sesuai Qty (N)** untuk mencetak tiga baris berturut-turut (tiga label untuk gulungan satu kolom). Atur slot yang dilewati ke nol. Periksa pratinjau, pilih **Cetak dengan Helper lokal**, periksa nama printer, lalu konfirmasi satu kali.
4. Periksa apakah ketiga baris terpotong, ada label yang terlewati, atau posisi cetak makin bergeser. Pindai kode pertama dan terakhir, lalu cocokkan seluruh teks, termasuk angka nol di depan. Hentikan pencetakan jika posisi bergeser. Periksa mode media dan tinggi baris sebelum mengubah margin. Jika pengiriman terputus, periksa gulungan sebelum mencoba lagi.

## Cetak pekerjaan besar per batch

Setiap batch memuat paling banyak **500 posisi label**, termasuk posisi kosong dan yang dilewati. Misalnya, lembar dengan 4 kolom dan 10 baris punya 40 posisi, jadi satu batch memuat paling banyak 12 lembar (480 posisi).

Atur **Lembar pertama** dan **Lembar terakhir** untuk memilih lembar yang akan dicetak. Setelah satu batch tercetak, pilih **Batch berikutnya** untuk lanjut.

## Cetak lembar uji terlebih dahulu

1. Atur rentang hanya untuk lembar pertama, lalu pilih **Cetak Label**.
2. Di jendela cetak browser, pilih printer dan ukuran kertas yang sesuai. Atur skala ke **ukuran sebenarnya (100%)**, matikan header dan footer, dan atur margin ke tidak ada.
3. Pastikan label pertama dan terakhir pas dengan stikernya, lalu pindai satu barcode hasil cetak. Jika keduanya sesuai, cetak sisanya. Mulai dari lembar berikutnya agar lembar uji tidak tercetak dua kali.
