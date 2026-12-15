---
title: "Pengguna dan peran"
description: "Setujui akun yang sudah diverifikasi dan berikan izin sesuai tugasnya."
---

Persetujuan memungkinkan pengguna masuk. Peran menentukan menu dan tindakan yang tersedia bagi pengguna tersebut.

## Setujui akun

1. Buka **Manajemen Pengguna** (`/admin/users`). Konfirmasikan email yang menunggu persetujuan dan tugas pengguna kepada penanggung jawab akses.
2. Pilih **Setujui**. Segarkan daftar dan pastikan perannya `user`. Jika perlu peran lain, periksa izinnya sebelum memilih. Perubahan langsung berlaku.
3. Minta pengguna memilih **Periksa Status Lagi** dan memastikan menu yang diperlukan sudah bisa dibuka.

Persetujuan memerlukan izin **Create** atau **Update** di Manajemen Pengguna. Penggantian peran membutuhkan **Update** serta **Read** di Manajemen Peran untuk melihat pilihan. Anda tidak dapat mengubah peran sendiri atau akun superadmin yang dilindungi di sini.

## Atur peran

Di **Manajemen Peran** (`/admin/roles`), pilih peran atau pilih **Buat Peran**, isi nama dan deskripsi, lalu simpan. Gunakan matriks izin untuk memberikan akses sesuai kebutuhan.

| Tugas | Izin |
| --- | --- |
| Buka menu cetak | Cetak Barcode → Read |
| Lihat sesi stok | Stok Opname → Read |
| Impor, hitung, dan selesaikan sesi | Tambahkan Write |
| Buka kembali sesi selesai | Tambahkan Review |
| Unduh hasil stok | Tambahkan Export |

Desain halaman dan preset label memiliki izin tersendiri. **Template RBAC** (`/admin/rbac-template`) adalah referensi, bukan tempat mengubah izin.

Pilih **Simpan Izin**, segarkan halaman, lalu periksa matriks. Perubahan berlaku bagi semua pengguna dengan peran tersebut. Izin guest dan superadmin dilindungi. Pindahkan pengguna ke peran lain sebelum menghapus peran lama.
