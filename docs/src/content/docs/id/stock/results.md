---
title: "Pelacakan dan ekspor"
description: "Catat lot, nomor seri, dan pengeluaran yang disetujui, lalu selesaikan atau buka kembali sesi."
---

Setelah [menghitung stok](../counting/), buka **Lacak & Distribusi**. Pilih barang dan metode pelacakan.

| Metode | Data yang dicatat |
| --- | --- |
| Tidak ada | Tanpa identitas atau pengeluaran. |
| LOT | ID unik dan jumlah per lot. Jumlah seluruh lot harus sama dengan stok fisik. |
| Serial | Satu nomor seri unik per unit fisik. Gunakan bilangan bulat. |

## Cocokkan pengeluaran

Pilih **Simpan identitas**. Untuk barang LOT atau Serial yang sudah dihitung, catat pengeluaran yang disetujui secara terpisah di **Pengeluaran Disetujui**. Gunakan referensi unik dari dokumen untuk setiap pengeluaran, lalu pilih **Simpan pengeluaran tertunda**.

**Total ekspor = stok fisik + pengeluaran tertunda yang disetujui.** Jika ada 8 unit di rak dan 3 unit tertunda, catat identitas untuk 8 unit fisik saja. Total ekspornya 11. Tanda hubung pada baris tertunda bukan nomor lot atau seri.

## Selesaikan sesi

1. Tuntaskan setiap baris di **Perlu perhatian** dan selesaikan antrean pemindaian. Pastikan semua barang sudah dihitung dan siap.
2. Sebagai pemegang kunci dengan izin **Write**, pilih **Selesaikan**. Dengan izin **Export**, pilih **Unduh hasil Excel** lalu cocokkan totalnya dengan dokumen sumber.
3. Jika perlu koreksi, petugas dengan izin **Review** bisa memilih **Buka kembali**. Periksa revisi dan pemegang kunci, perbaiki jumlah, selesaikan lagi, dan unduh berkas baru.

## Kirim barang untuk dicetak

Pilih **Kembali ke Penghitungan**. Gunakan **Cetak Terpilih** untuk baris yang dicentang atau **Cetak Barang** untuk hasil filter jika tidak ada yang dicentang. Periksa pilihan di luar filter sebelum melanjutkan.

Setiap barang menghasilkan **satu salinan**, bukan sebanyak jumlah stok. Periksa pilihan lama di [antrean cetak](../../labels/queue/). Aplikasi membuka pratinjau tanpa langsung mencetak.
