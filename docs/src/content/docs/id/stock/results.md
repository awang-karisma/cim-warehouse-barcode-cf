---
title: "Pelacakan dan ekspor"
description: "Catat nomor lot dan seri, catat barang keluar yang sudah disetujui, lalu selesaikan atau buka kembali sesi."
---

Setelah [menghitung](../counting/), buka **Lacak & Distribusi**. Pilih barang, lalu pilih cara pelacakannya.

| Pelacakan | Yang perlu diisi |
| --- | --- |
| Tidak ada | Tidak ada. Gunakan hanya untuk barang yang memang tidak memerlukan nomor lot atau seri di Accurate. |
| LOT | Nomor lot yang unik dan jumlahnya untuk setiap lot. Total semua lot harus sama dengan jumlah fisik. |
| Serial | Satu nomor seri unik untuk setiap unit yang dihitung. |

Pilih **Simpan identitas** untuk menyimpan nomor lot atau seri.

## Catat barang keluar yang sudah disetujui

Kadang ada barang yang sudah keluar dari gudang dengan surat jalan, tetapi transaksi pengeluarannya belum tercatat di Accurate. Anda bisa mencatatnya untuk barang LOT dan Serial yang sudah dihitung. Gunakan **Pengeluaran Disetujui**:

1. Isi nomor referensi unik dari surat jalan beserta jumlahnya. Untuk barang Serial, jumlahnya harus bilangan bulat.
2. Pilih **Simpan pengeluaran tertunda**.

**Total ekspor = jumlah fisik + jumlah pengeluaran tertunda yang disetujui.**

Contoh: ada 8 unit di rak dan 3 unit lagi sudah dikirim tetapi belum dicatat di Accurate. Isi nomor lot atau seri hanya untuk 8 unit di rak. Ekspor saat ini menampilkan 11 dan mengisi tanda hubung (-) untuk unit yang tertunda. **Jangan langsung mengimpor berkas yang memuat penanda tersebut tanpa koreksi.** Pada pengujian Accurate, tanda hubung menjadi catatan lot sungguhan, dan baris Excel bertanda `TIDAK` untuk barang dengan lot ditolak saat menyimpan Hasil Stok Opname. Ganti identitas yang belum diketahui dengan identitas yang benar dan terverifikasi sebelum mengimpor; gunakan [laporan referensi pelacakan](../sessions/#ekspor-stok-dan-referensi-pelacakan-dari-accurate-online) untuk pemeriksaan. Format impor hasil opname Accurate saat ini tidak memiliki kolom tanggal kedaluwarsa.

## Selesaikan sesi

1. Gunakan filter **Perlu perhatian** dan perbaiki setiap barang yang muncul. Pastikan tidak ada pemindaian yang masih menunggu dan semua barang sudah punya jumlah.
2. Pilih **Selesaikan**. Anda harus memegang kunci sesi dan punya izin **Write**.
3. Jika Anda punya izin **Ekspor**, pilih **Unduh hasil Excel**. Cocokkan totalnya dengan dokumen sumber.
4. Impor dan simpan hasil pada **Hasil Stok Opname** yang masih aktif di Accurate Online. Buka **Perintah Stok Opname** terkait, lalu pilih **Proses Opname** untuk membuat penyesuaian persediaan. Periksa hasilnya sebelum melanjutkan transaksi persediaan gudang tersebut. Lihat [panduan proses opname Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/hasil-stok-opname/mencatat-proses-stok-opname/).

Jika perlu koreksi setelah sesi selesai, petugas dengan izin **Review** bisa memilih **Buka kembali**. Petugas itu akan memegang kunci sesi, dan nomor revisinya bertambah. Perbaiki jumlahnya, selesaikan sesi lagi, lalu unduh berkas yang baru.

### Alur verifikasi yang direncanakan (belum tersedia)

Alur verifikasi sesi yang diusulkan memisahkan penghitungan dari persetujuan. Setelah penghitung mengajukan sesi untuk verifikasi, jumlah fisik, entri pelacakan, dan catatan pengeluaran terkunci. Pemeriksa memulai dengan filter **Perlu Ditinjau**, yang mencakup kekurangan, kelebihan, surat jalan, dan pelacakan tidak lengkap. Satu tindakan verifikasi sesi menerima seluruh selisih yang telah ditinjau. Kekurangan dan kelebihan yang sah tetap terlihat, bukan diubah agar sama dengan Snapshot.

Barang yang belum dihitung dapat diajukan untuk ditinjau, tetapi verifikasi mengharuskan jumlah setiap barang telah diselesaikan. Barang yang seluruh jumlah acuannya sudah tercakup oleh surat jalan terkonfirmasi tidak memerlukan penghitungan fisik nol secara terpisah. Barang lain yang belum dihitung memerlukan penghitungan fisik, termasuk pencatatan nol jika sesuai. Pelacakan yang belum lengkap saja tidak menghalangi verifikasi.

Jika Referensi Pelacakan tidak sesuai dengan Snapshot, tampilkan barang, gudang, jumlah acuan, jumlah referensi, dan selisihnya. Penghitungan dapat dilanjutkan, tetapi referensi yang tidak konsisten tidak boleh digunakan kembali secara otomatis untuk ekspor. Tipe Pelacakan yang belum diketahui juga harus dikonfirmasi sebelum ekspor ke Accurate.

Untuk mengoreksi sesi yang diajukan atau terverifikasi, pemeriksa dapat memilih **Kembalikan untuk koreksi**, yang melepas Kunci Penghitungan agar penghitung berwenang dapat melanjutkan pekerjaan. Pemeriksa dengan izin **Impor & Hitung** dapat memilih **Kembalikan dan edit** untuk memperoleh kunci yang baru dilepas tanpa izin **Ambil Alih Kunci**. Penghitung lain tetap dapat mengedit jika kemudian memperoleh Kunci Penghitungan. Mengembalikan sesi terverifikasi membatalkan persetujuannya. Setiap pengguna yang membuat atau berkontribusi pada sesi tersebut, termasuk pemeriksa yang mengeditnya, memerlukan wewenang **Persetujuan Sendiri** untuk memverifikasi pekerjaannya sendiri; jika tidak, pemeriksa lain harus memverifikasinya. Ekspor ke Accurate memerlukan sesi terverifikasi dengan informasi pelacakan ekspor yang valid.

Dua unduhan direncanakan: **Impor Accurate**, menggunakan format hasil opname asli Accurate dengan alokasi lot atau seri yang valid, dan **Laporan Rekonsiliasi**, yang mencakup jumlah fisik, pengeluaran, identitas, tanggal kedaluwarsa, selisih, dan detail verifikasi. Laporan terperinci menandai tanggal kedaluwarsa yang belum tersedia, berubah, atau terkait lot baru untuk ditindaklanjuti di Accurate. Tanggal kedaluwarsa bukan kolom dalam format impor hasil opname asli.

Membuka kembali sesi terverifikasi setelah ekspor Accurate menampilkan peringatan tambahan. Riwayat ekspor menunjukkan revisi sesi yang diunduh; unduhan tidak membuktikan bahwa hasil telah diimpor atau diproses di Accurate. Jika sudah diproses, rekonsiliasi perubahan di Accurate sebelum mengimpor hasil pengganti.

## Cetak label untuk barang yang dihitung

Pilih **Kembali ke Penghitungan**. Lalu:

- Centang barang yang diinginkan dan pilih **Cetak Terpilih**, atau
- Jangan centang apa pun, lalu pilih **Cetak Barang** untuk mencetak semua barang di filter saat ini.

Jika antrean cetak sudah berisi baris, atau ada barang tercentang yang sekarang tersembunyi oleh filter, aplikasi meminta Anda memeriksa daftarnya dulu. Pilih **Tambahkan ke antrean** untuk mempertahankan baris yang ada, atau **Ganti antrean** untuk menghapusnya.

Setiap barang mendapat **satu label**, bukan satu label per unit stok. Setelah itu aplikasi membuka pratinjau cetak. Tidak ada yang dicetak sampai Anda memilih untuk mencetak. Lihat [antrean cetak](../../labels/queue/) untuk mengubah jumlah label.
