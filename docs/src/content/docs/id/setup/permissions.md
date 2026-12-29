---
title: "Menambah izin"
description: "Lindungi halaman, tindakan, atau panggilan API baru dengan izin peran, mulai dari daftar izin sampai pemeriksaan di server, tampilan, dan matriks Manajemen Peran."
---

Pengguna mendapat izin hanya melalui perannya. Izin berupa pasangan `resource:verb`, misalnya `opname:review` atau `role:update`, dan server memeriksanya di setiap panggilan. Untuk melindungi sesuatu yang baru, ikuti langkah di bawah secara berurutan. Menyembunyikan tombol saja tidak cukup, karena siapa pun tetap bisa memanggil server.

## 1. Tambahkan ke daftar izin

Semua izin ada di `PERMISSION_RESOURCES` dalam `src/domain.ts`. Tambahkan verb ke resource yang sudah ada, atau tambahkan resource baru beserta label dan verb-nya:

```ts
export const PERMISSION_RESOURCES = {
  // ...
  report: { label: 'Reports', verbs: ['read', 'export'] },
} as const;
```

Tipe `Permission` dibuat dari daftar ini. Setelah langkah ini, TypeScript menerima `'report:read'` dan menolak izin yang salah ketik di seluruh kode. Server juga menolak menyimpan peran dengan izin yang tidak ada di daftar.

Jika izin itu milik sebuah halaman di aplikasi, tambahkan resource-nya ke halaman tersebut di `PERMISSION_PAGES` (di berkas yang sama), agar Manajemen Peran menampilkannya di bawah nama halaman. Resource yang tidak ada di halaman mana pun tampil di kelompoknya sendiri, dengan `label`-nya.

## 2. Periksa di server

Setiap fungsi server yang membaca atau mengubah data yang dilindungi berjalan melalui `executeAuthorizedCall` (`src/server/request.ts`). Berikan izinnya di opsi:

```ts
export async function exportReport(id: number) {
  'use server';
  return executeAuthorizedCall('exportReport', { mutation: true, permission: 'report:export' }, async ({ bindings, user }) => {
    // Hanya berjalan untuk pengguna yang sudah masuk dan perannya punya report:export.
  });
}
```

- `permission` menerima satu izin atau daftar. Dengan daftar, salah satu saja sudah cukup, misalnya `['opname:read', 'opname:read-all']`.
- Tanpa izin itu, panggilan mengembalikan 403 "Insufficient permissions" dan isi fungsi tidak pernah dijalankan.
- Isi `mutation: true` untuk apa pun yang mengubah data. Panggilan dari situs lain lalu juga ditolak.
- Untuk keputusan di dalam fungsi, misalnya "hanya sesi sendiri" atau "semua sesi", gunakan `hasPermission(user, 'opname:read-all')` dari berkas yang sama.

Peran superadmin dan bypass masuk lokal lolos semua pemeriksaan.

## 3. Tampilkan di aplikasi

Di komponen, gunakan `<PermissionGuard>` atau `useAuth()` dari `src/auth.tsx`. Keduanya hanya menentukan apa yang dilihat pengguna; pemeriksaan server di langkah 2 yang benar-benar melindungi data.

```tsx
<PermissionGuard permission="report:export" fallback={<DisabledExportButton />}>
  <ExportButton />
</PermissionGuard>
```

```tsx
const auth = useAuth();
const canExport = createMemo(() => auth.hasPermission('report:export'));
const canSeeReports = createMemo(() => auth.hasAnyPermission('report:read', 'report:export'));
```

- Sembunyikan atau nonaktifkan tombol dengan `<PermissionGuard>`. Tanpa `fallback`, tidak ada yang ditampilkan.
- Tampilkan item menu samping hanya jika pengguna bisa membuka halamannya, seperti di `src/components/app-sidebar.tsx`.
- Blokir seluruh halaman lewat rute seperti yang dilakukan `src/components/barcode/LabelPrintRouteGuard.tsx` untuk Barcode Printer.

## 4. Berikan ke peran

Izin baru belum diberikan ke peran mana pun. Superadmin tetap lolos karena lolos semua pemeriksaan. Berikan ke peran bawaan yang membutuhkannya dalam migrasi baru. Beri nomor berikutnya yang belum dipakai di `migrations/`, misalnya `migrations/0015_report_permissions.sql` jika yang terakhir `0014_remove_audit_sheet.sql`:

```sql
INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'report:read' FROM roles WHERE name IN ('user', 'admin') AND is_system = 1;

INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'report:export' FROM roles WHERE name = 'admin' AND is_system = 1;
```

`INSERT OR IGNORE` membuat migrasi aman diterapkan ke database yang sudah punya izin itu. Terapkan secara lokal dengan `pnpm db:migrate:local`; penerapan menjalankannya otomatis (lihat [Migrasi D1](../migrations/)). Jangan sertakan guest dan superadmin: izin keduanya tidak bisa diubah.

Administrator lalu bisa mengatur siapa yang punya izin itu di **Manajemen Peran**. Buat, baca, ubah, dan hapus punya kolom sendiri di sana. Verb lain menjadi baris tersendiri dengan sakelar **Aktif**, berlabel nama verb-nya. Untuk memberi nama baris yang lebih jelas, seperti Stok Opname (**Sesi Sendiri**, **Semua Sesi**, **Setujui Sendiri**), tambahkan resource-nya ke `RESOURCE_ROWS` di `src/pages/RoleManagement.tsx`, lalu tambahkan setiap label ke `roleManagement` di `src/i18n/en.ts` dan `src/i18n/id.ts`.

## 5. Uji

1. Jalankan `pnpm test`.
2. Masuk sebagai pengguna uji yang perannya **tidak** punya izin itu. Pastikan tombol atau halaman tersembunyi dan panggilan server ditolak. Bypass masuk lokal tidak bisa menunjukkan ini, karena Anda masuk sebagai superadmin.
3. Aktifkan izin itu untuk peran tersebut, simpan, muat ulang, lalu pastikan berfungsi.
4. Jelaskan izin baru untuk administrator di [Pengguna dan peran](../../access/), dalam kedua bahasa.
