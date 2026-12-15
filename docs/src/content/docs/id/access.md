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

Di **Manajemen Peran** (`/admin/roles`), pilih peran yang ada atau pilih **Buat Peran**. Isi nama dan deskripsi, lalu simpan. Di tabel izin, aktifkan hanya izin yang dibutuhkan peran tersebut.

| Agar pengguna bisa… | Aktifkan |
| --- | --- |
| Membuka ruang kerja cetak label | Barcode Printer → Read |
| Melihat sesi stok opname | Stok Opname → Read |
| Mengimpor berkas, menghitung stok, dan menyelesaikan sesi | Tambahkan Stok Opname → Write |
| Membuka kembali sesi yang sudah selesai | Tambahkan Stok Opname → Review |
| Mengunduh hasil stok opname | Tambahkan Stok Opname → Ekspor |

Desain label yang disimpan punya izin sendiri di baris **Page Designs** dan **Label Presets**. **Template RBAC** (`/admin/rbac-template`) adalah halaman contoh untuk pengembang. Izin tidak bisa diubah di sana.

Pilih **Simpan Izin**, muat ulang halaman, lalu periksa tabelnya. Perubahan berlaku untuk semua pengguna dengan peran tersebut. Izin peran guest dan superadmin tidak bisa diubah. Sebelum menghapus peran, pindahkan penggunanya ke peran lain.
