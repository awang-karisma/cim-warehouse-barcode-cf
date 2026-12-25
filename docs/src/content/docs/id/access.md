---
title: "Pengguna dan peran"
description: "Setujui pengguna baru dan berikan akses yang benar-benar dibutuhkan untuk pekerjaannya."
---

Pengguna baru belum bisa melakukan apa pun sampai disetujui administrator. Setelah disetujui, peran pengguna menentukan ruang kerja yang bisa dibuka dan tindakan yang bisa dilakukan.

## Setujui pengguna baru

1. Buka **Manajemen Pengguna** (`/admin/users`). Sebelum menyetujui, pastikan kepada penanggung jawab akses bahwa alamat email tersebut benar dan orangnya memang memerlukan akses.
2. Pilih **Setujui**. Pengguna akan mendapat peran `user`. Muat ulang halaman untuk memastikannya. Jika orang tersebut memerlukan peran lain, periksa dulu izin peran itu, lalu pilih dari daftar peran. Perubahan langsung berlaku.
3. Minta pengguna memilih **Periksa Status Lagi** dan memastikan ruang kerja yang diperlukan sudah bisa dibuka.

Untuk menyetujui pengguna, Anda memerlukan izin **Create** atau **Update** pada Manajemen Pengguna. Untuk mengganti peran pengguna, Anda memerlukan **Update** pada Manajemen Pengguna dan **Read** pada Manajemen Peran agar daftar peran bisa tampil. Anda tidak bisa mengubah peran Anda sendiri atau peran akun superadmin.

## Atur peran

Di **Manajemen Peran** (`/admin/roles`), pilih peran yang ada atau pilih **Buat Peran**. Isi nama dan deskripsi, lalu simpan. Matriks izin memiliki kolom **Buat**, **Baca**, **Ubah**, **Hapus**, dan **Aktif**. Aktifkan hanya izin yang dibutuhkan peran; sel yang tidak tersedia tidak memiliki tombol izin.

| Agar pengguna bisa… | Aktifkan |
| --- | --- |
| Membuka ruang kerja cetak label | Cetak Barcode → Aktif (akses halaman) |
| Melihat sesi yang dibuat sendiri | Stok Opname → Sesi Sendiri → Baca |
| Melihat semua sesi, termasuk sesi sendiri | Stok Opname → Semua Sesi → Baca |
| Mengimpor berkas dan menghitung stok | Stok Opname → Impor & Hitung → Aktif, serta akses melihat |
| Mengajukan sesi untuk verifikasi | Stok Opname → Impor & Hitung → Aktif, serta Kunci Penghitungan |
| Memverifikasi sesi kontributor lain | Stok Opname → Tinjau → Aktif, serta akses melihat |
| Memverifikasi sesi yang dikerjakan sendiri | Stok Opname → Persetujuan Sendiri → Aktif, serta akses melihat |
| Mengembalikan sesi untuk koreksi | Tinjau atau Persetujuan Sendiri, sesuai kontribusi, serta akses melihat |
| Mengembalikan dan mengedit sesi | Tinjau/Persetujuan Sendiri, Impor & Hitung, dan Kunci yang dilepas |
| Mengunduh Impor Accurate atau Laporan Rekonsiliasi | Stok Opname → Ekspor → Aktif, serta akses melihat |
| Menghapus sesi sendiri yang terlihat | Tanpa izin tambahan |
| Menghapus sesi pengguna lain yang terlihat | Stok Opname → Semua Sesi → Hapus, serta Semua Sesi → Baca |

Izin ini terpisah. Tinjau tidak memberi Persetujuan Sendiri, dan Persetujuan Sendiri tidak memberi hak meninjau sesi yang tidak dikerjakan sendiri. Ambil Alih Kunci tetap diperlukan untuk mengambil kunci aktif yang sedang dipegang; mengambil kunci yang dilepas melalui Kembalikan untuk koreksi tidak memerlukan Ambil Alih Kunci.

**Periksa izin dengan pengguna biasa.** Mode lokal tanpa login memberi akses superadmin terlepas dari pengaturan peran. Untuk menguji pembatasan, masuk sebagai pengguna uji dengan peran yang sesuai. Coba satu tindakan yang diizinkan dan satu yang seharusnya ditolak.

**Cetak Barcode → Aktif** mengatur akses ke ruang kerja. **Page Designs** dan **Label Presets** memiliki izin terpisah untuk desain dan preset yang disimpan. Mematikan akses halaman tidak mengubah izin tersebut; izin tetap tersimpan dan hanya berlaku ketika halaman aktif. Izin tersebut tetap dapat diubah saat akses halaman tidak aktif.

**Template RBAC** (`/admin/rbac-template`) adalah halaman contoh untuk pengembang. Izin tidak bisa diubah di sana.

Pilih **Simpan Izin**, muat ulang halaman, lalu periksa izinnya. Perubahan berlaku untuk semua pengguna dengan peran tersebut. Izin peran guest dan superadmin tidak bisa diubah. Sebelum menghapus peran, pindahkan penggunanya ke peran lain.
