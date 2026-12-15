---
title: "Pelacakan dan ekspor"
description: "Catat nomor lot dan seri, catat barang keluar yang sudah disetujui, lalu selesaikan atau buka kembali sesi."
---

Setelah [menghitung](../counting/), buka **Lacak & Distribusi**. Pilih barang, lalu pilih cara pelacakannya.

| Pelacakan | Yang perlu diisi |
| --- | --- |
| Tidak ada | Tidak ada. Barang diekspor tanpa nomor lot atau seri, dan tanpa barang keluar. |
| LOT | Nomor lot yang unik dan jumlahnya untuk setiap lot. Total semua lot harus sama dengan jumlah fisik. |
| Serial | Satu nomor seri unik untuk setiap unit yang dihitung. |

Pilih **Simpan identitas** untuk menyimpan nomor lot atau seri.

## Catat barang keluar yang sudah disetujui

Kadang ada barang yang sudah disetujui untuk keluar gudang, tetapi baru tercatat di dokumen dan sudah tidak ada di rak. Anda bisa mencatatnya untuk barang LOT dan Serial yang sudah dihitung. Gunakan **Pengeluaran Disetujui**:

1. Isi nomor referensi unik dari dokumen, misalnya nomor surat jalan, beserta jumlahnya. Untuk barang Serial, jumlahnya harus bilangan bulat.
2. Pilih **Simpan pengeluaran tertunda**.

**Total ekspor = jumlah fisik + jumlah pengeluaran tertunda yang disetujui.**

Contoh: ada 8 unit di rak dan 3 unit lagi sudah disetujui untuk keluar. Isi nomor lot atau seri hanya untuk 8 unit di rak. Hasil ekspor menampilkan 11. Di berkas yang diunduh, unit yang tertunda tampil sebagai tanda hubung (-) di kolom nomor lot atau seri. Tanda hubung itu hanya penanda, bukan nomor lot atau seri yang sebenarnya.

## Selesaikan sesi

1. Gunakan filter **Perlu perhatian** dan perbaiki setiap barang yang muncul. Pastikan tidak ada pemindaian yang masih menunggu dan semua barang sudah punya jumlah.
2. Pilih **Selesaikan**. Anda harus memegang kunci sesi dan punya izin **Write**.
3. Jika Anda punya izin **Ekspor**, pilih **Unduh hasil Excel**. Cocokkan totalnya dengan dokumen sumber.

Jika perlu koreksi setelah sesi selesai, petugas dengan izin **Review** bisa memilih **Buka kembali**. Petugas itu akan memegang kunci sesi, dan nomor revisinya bertambah. Perbaiki jumlahnya, selesaikan sesi lagi, lalu unduh berkas yang baru.

## Cetak label untuk barang yang dihitung

Pilih **Kembali ke Penghitungan**. Lalu:

- Centang barang yang diinginkan dan pilih **Cetak Terpilih**, atau
- Jangan centang apa pun, lalu pilih **Cetak Barang** untuk mencetak semua barang di filter saat ini.

Jika antrean cetak sudah berisi baris, atau ada barang tercentang yang sekarang tersembunyi oleh filter, aplikasi meminta Anda memeriksa daftarnya dulu. Pilih **Tambahkan ke antrean** untuk mempertahankan baris yang ada, atau **Ganti antrean** untuk menghapusnya.

Setiap barang mendapat **satu label**, bukan satu label per unit stok. Setelah itu aplikasi membuka pratinjau cetak. Tidak ada yang dicetak sampai Anda memilih untuk mencetak. Lihat [antrean cetak](../../labels/queue/) untuk mengubah jumlah label.
