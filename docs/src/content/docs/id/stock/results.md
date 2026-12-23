---
title: "Pelacakan dan ekspor"
description: "Catat pelacakan dan pengeluaran, verifikasi sesi, lalu unduh berkas yang sesuai."
---

Setelah [menghitung](../counting/), buka **Lacak & Distribusi**. Pilih barang, lalu pilih cara pelacakannya.

| Pelacakan | Yang perlu diisi |
| --- | --- |
| Tidak ada | Tidak ada. Gunakan hanya untuk barang yang memang tidak memerlukan nomor lot atau seri di Accurate. |
| LOT | Nomor lot yang unik dan jumlahnya untuk setiap lot. Total semua lot harus sama dengan jumlah fisik. |
| Serial | Satu nomor seri unik untuk setiap unit yang dihitung. |

Pilih **Simpan identitas** untuk menyimpan nomor lot atau seri. Jika tidak semua unit dapat diidentifikasi, catat hanya yang diamati. Jumlah dapat diverifikasi meskipun pelacakan belum lengkap. Catat tanggal kedaluwarsa secara terpisah jika diketahui; jangan mengarang tanggal.

## Catat Pengeluaran Tertunda

Catat barang yang sudah keluar dengan Surat Jalan tetapi belum dibukukan di Accurate. Pengeluaran dapat dicatat untuk semua barang, termasuk sebelum dihitung. Isi referensi surat jalan, penerima, dan jumlah. Catatan, Nomor Lot atau Seri, serta tanggal kedaluwarsa bersifat opsional. Jika barang keluar setelah dihitung, koreksi Jumlah Fisik terlebih dahulu agar barang tidak dihitung dua kali.

Usulan Jumlah Rekonsiliasi menambahkan pengeluaran ke Jumlah Fisik. Surat jalan diterima sebagai bagian dari verifikasi sesi. Impor Accurate diblokir jika alokasi nomor yang diperlukan belum lengkap; gunakan [Referensi Pelacakan](../sessions/#ekspor-stok-dan-referensi-pelacakan-dari-accurate-online) untuk memeriksanya. Jangan gunakan tanda hubung sebagai nomor pengganti atau menetapkan barang yang dilacak menjadi Tidak ada hanya agar bisa diekspor.

## Ajukan, verifikasi, dan ekspor

1. Gunakan filter **Perlu Ditinjau** untuk memeriksa kekurangan, kelebihan, surat jalan, jumlah yang belum dihitung, dan pelacakan yang bermasalah. Jumlah fisik setiap barang harus selesai untuk verifikasi, kecuali seluruh jumlah acuan tercakup oleh surat jalan terkonfirmasi.
2. Pilih **Ajukan untuk peninjauan** saat memegang Kunci Penghitungan dan memiliki izin **Impor & Hitung**. Pengajuan mengunci jumlah fisik, entri pelacakan, dan catatan pengeluaran.
3. Pemeriksa memilih **Verifikasi sesi** untuk menerima seluruh selisih yang telah ditinjau. Kekurangan dan kelebihan yang sah tetap terlihat. Kontributor memerlukan **Persetujuan Sendiri** untuk memverifikasi pekerjaannya sendiri; jika tidak, pemeriksa lain harus memverifikasi.
4. Pilih **Kembalikan untuk koreksi** untuk melepas kunci kepada operator lain, atau **Kembalikan dan edit** jika memiliki **Impor & Hitung** dan ingin mengambil kunci yang dilepas. Mengedit sesi Terverifikasi membatalkan verifikasi sebelumnya.
5. Sesi terverifikasi yang siap diekspor menyediakan **Impor Accurate** dalam format asli Accurate. Sesi terverifikasi dengan pelacakan belum lengkap tetap menyediakan **Laporan Rekonsiliasi**, tetapi bukan impor asli. Keduanya memerlukan izin **Ekspor** dan memakai revisi terverifikasi yang tepat.
6. Pada **Hasil Stok Opname**, pilih perintah yang sesuai, lalu pilih **Ambil → Impor dari Excel**. Unggah **Impor Accurate**, cocokkan pratinjau dengan jumlah dan nomor yang telah diverifikasi, lalu simpan Hasil. Tinjau selisih pada **Perintah Stok Opname** sebelum memilih **Proses Opname**. Periksa saldo gudang dan saldo per nomor, termasuk tanggal kedaluwarsa lot baru. Catat pengiriman tertunda hanya setelah proses selesai.

Unduhan berkas tidak membuktikan bahwa Accurate telah mengimpor atau memprosesnya. Mengembalikan sesi setelah mengunduh Impor Accurate menampilkan peringatan tambahan; rekonsiliasi hasil yang sudah diproses di Accurate sebelum mengimpor pengganti.

Gunakan **Laporan Rekonsiliasi** untuk membandingkan tanggal kedaluwarsa yang dicatat dengan Referensi Pelacakan. Periksa tanggal yang tidak tersedia atau berbeda. **Impor Accurate** tidak memiliki kolom tanggal kedaluwarsa dan tidak memperbarui tanggal di Accurate. Selisih perlu diperiksa, bukan langsung dijadikan alasan untuk mengubah tanggal. Laporan juga memuat jumlah, selisih, asal data pelacakan, bukti pengiriman, dan hambatan ekspor.

Untuk barang Serial, aplikasi hanya mengizinkan ekspor asli jika jumlahnya positif dan daftar nomor seri tidak berubah menurut Referensi Pelacakan yang cocok. Gunakan laporan untuk memeriksa perubahan atau bukti yang kurang. Jangan mengganti nomor seri saat mengunduh.

## Cetak label untuk barang yang dihitung

Pilih **Kembali ke Penghitungan**. Lalu:

- Centang barang yang diinginkan dan pilih **Cetak Terpilih**, atau
- Jangan centang apa pun, lalu pilih **Cetak Barang** untuk mencetak semua barang di filter saat ini.

Jika antrean cetak sudah berisi baris, atau ada barang tercentang yang sekarang tersembunyi oleh filter, aplikasi meminta Anda memeriksa daftarnya dulu. Pilih **Tambahkan ke antrean** untuk mempertahankan baris yang ada, atau **Ganti antrean** untuk menghapusnya.

Setiap barang mendapat **satu label**, bukan satu label per unit stok. Setelah itu aplikasi membuka pratinjau cetak. Tidak ada yang dicetak sampai Anda memilih untuk mencetak. Lihat [antrean cetak](../../labels/queue/) untuk mengubah jumlah label.
