export function referenceMessage(message: string, indonesian: boolean): string {
  if (!indonesian) return message;
  if (message.startsWith('Not a supported Accurate')) return 'Berkas bukan laporan Stok Nomor Seri/Produksi per Gudang Accurate yang didukung.';
  if (message.includes('cutoff does not match')) return 'Tanggal laporan referensi tidak sama dengan Snapshot.';
  if (message.includes('warehouse is not present')) return 'Gudang yang dipilih tidak ada dalam laporan referensi.';
  if (message.includes('supplied item code conflicts')) return 'Kode barang yang dimasukkan berbeda dari kode dalam laporan.';
  if (message.includes('supplied item code is not in')) return 'Kode barang yang dimasukkan tidak ada dalam Snapshot.';
  if (message.includes('exceeds supported limits')) return 'Referensi Pelacakan melebihi batas yang didukung.';
  if (message.includes('Unrecognized Tracking Reference columns')) return 'Kolom Referensi Pelacakan tidak dikenali.';
  if (message.includes('Invalid Tracking Reference quantity on row ')) return message.replace('Invalid Tracking Reference quantity on row ', 'Kuantitas Referensi Pelacakan tidak valid pada baris ');
  if (message.includes('Invalid expiration date on row ')) return message.replace('Invalid expiration date on row ', 'Tanggal kedaluwarsa tidak valid pada baris ');
  if (message.includes('Tracking identifier must be stored as text on row ')) return message.replace('Tracking identifier must be stored as text on row ', 'Nomor pelacakan harus disimpan sebagai teks pada baris ');
  if (message === 'duplicate reference item group') return 'Grup referensi barang duplikat; jangan gunakan kembali secara otomatis.';
  if (message.startsWith('Unrecognized item heading on row ')) return message.replace('Unrecognized item heading on row ', 'Judul barang tidak dikenali pada baris ');
  if (message.startsWith('Unrecognized item identity on row ')) return message.replace('Unrecognized item identity on row ', 'Identitas barang tidak dikenali pada baris ');
  if (message.startsWith('Unrecognized report section on row ')) return message.replace('Unrecognized report section on row ', 'Bagian laporan tidak dikenali pada baris ');
  if (message.startsWith('Missing item name on row ')) return message.replace('Missing item name on row ', 'Nama barang tidak tersedia pada baris ');
  if (message.startsWith('Tracking detail without warehouse on row ')) return message.replace('Tracking detail without warehouse on row ', 'Rincian pelacakan tanpa gudang pada baris ');
  if (message.startsWith('unresolved item code')) return 'Kode barang belum diketahui; jangan cocokkan berdasarkan nama saja.';
  if (message === 'item is not present in the Snapshot') return 'Barang tidak ada dalam Snapshot.';
  if (message.startsWith('duplicate identifier ')) return message.replace('duplicate identifier ', 'Nomor duplikat ').replace(' on row ', ' pada baris ');
  if (message.startsWith('serial ')) return message.replace('serial ', 'Nomor seri ').replace(' has quantity ', ' memiliki kuantitas ');
  if (message === 'reference is incompatible with untracked item') return 'Referensi tidak sesuai dengan barang tanpa pelacakan.';
  if (message === 'tracking type is unknown') return 'Jenis pelacakan belum diketahui.';
  if (message === 'reference total differs from Snapshot') return 'Total referensi berbeda dari Snapshot.';
  if (message === 'Tracking Reference missing') return 'Referensi Pelacakan tidak tersedia.';
  return message;
}
