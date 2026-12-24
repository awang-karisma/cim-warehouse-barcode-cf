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
| Mengimpor berkas, menghitung stok, dan menyelesaikan sesi | Stok Opname → Impor & Hitung → Aktif, serta akses melihat |
| Mengambil alih kunci penghitungan aktif | Stok Opname → Ambil Alih Kunci → Aktif, serta Impor & Hitung → Aktif dan akses melihat |
| Membuka kembali sesi yang sudah selesai | Stok Opname → Tinjau → Aktif, serta akses melihat |
| Mengunduh hasil stok opname | Stok Opname → Ekspor → Aktif, serta akses melihat |
| Menghapus sesi sendiri yang terlihat | Tanpa izin tambahan |
| Menghapus sesi pengguna lain yang terlihat | Stok Opname → Semua Sesi → Hapus, serta Semua Sesi → Baca |

Izin ini terpisah: Semua Sesi → Baca saja membuka Stok Opname dan mencakup sesi sendiri. Semua Sesi → Hapus tidak memberi akses melihat. Menghapus sesi sendiri yang terlihat sudah diizinkan tanpa tombol izin terpisah. Tinjau saja tidak mengizinkan pengambilalihan kunci aktif; Ambil Alih Kunci juga memerlukan Impor & Hitung dan akses melihat. Peran bawaan user dapat menghapus sesi sendiri yang terlihat; admin bawaan memiliki Semua Sesi → Baca dan Ambil Alih Kunci → Aktif. Saat pembaruan, izin Hapus yang ada menjadi Semua Sesi → Hapus, tetapi izin melihat yang ada tidak diperluas.

**Cetak Barcode → Aktif** mengatur akses ke ruang kerja. **Page Designs** dan **Label Presets** memiliki izin terpisah untuk desain dan preset yang disimpan. Mematikan akses halaman tidak mengubah izin tersebut; izin tetap tersimpan dan hanya berlaku ketika halaman aktif. Izin tersebut tetap dapat diubah saat akses halaman tidak aktif.

**Template RBAC** (`/admin/rbac-template`) adalah halaman contoh untuk pengembang. Izin tidak bisa diubah di sana.

Pilih **Simpan Izin**, muat ulang halaman, lalu periksa izinnya. Perubahan berlaku untuk semua pengguna dengan peran tersebut. Izin peran guest dan superadmin tidak bisa diubah. Sebelum menghapus peran, pindahkan penggunanya ke peran lain.
