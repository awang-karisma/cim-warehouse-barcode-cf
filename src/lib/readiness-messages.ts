/**
 * Indonesian text for readiness issues and stock movement errors. The server
 * keeps English messages as stable identifiers; the UI and the Stok Opname
 * Form translate them here.
 */
/**
 * Refusal of a Lot attach whose ED differs from the Lot's stored ED (stale
 * client state). The Counting step reloads and shows the conflict popup.
 */
export const LOT_EXPIRATION_CONFLICT_MESSAGE = 'This Lot already has a different Expiration Date in this session';

const exact: Record<string, string> = {
  'Reconciled Quantity is unresolved': 'Kuantitas rekonsiliasi belum diketahui',
  'Tracking Type is unclassified': 'Jenis pelacakan belum ditentukan',
  'Expiration requirement is unclassified': 'Kebutuhan tanggal kedaluwarsa belum ditentukan',
  'Physical Expiration Date is missing': 'Tanggal kedaluwarsa fisik belum lengkap',
  'Tracking identifiers conflict with None': 'Nomor pelacakan bertentangan dengan jenis Tanpa pelacakan',
  'Physical identifiers do not cover Physical Quantity': 'Nomor fisik belum mencakup seluruh kuantitas fisik',
  'Actual identifiers do not cover Reconciled Quantity': 'Nomor aktual belum mencakup seluruh kuantitas rekonsiliasi',
  'Tracking Reference is missing, ambiguous or has an inconsistent total': 'Referensi pelacakan tidak ada, ambigu, atau totalnya tidak sesuai',
  'Tracking Reference confirmation is stale; review and confirm again': 'Konfirmasi referensi sudah tidak berlaku; tinjau dan konfirmasi lagi',
  'Tracking Reference warehouse or cutoff is unproven': 'Gudang atau tanggal referensi belum terbukti',
  'Tracking Reference warehouse or cutoff conflicts with Snapshot': 'Gudang atau tanggal referensi bertentangan dengan Snapshot',
  'Physical identifiers exceed Physical Quantity': 'Nomor fisik melebihi kuantitas fisik',
  'Tracking Reference contains an unresolved matching item identity': 'Identitas barang pada referensi yang cocok belum ditentukan',
  'Reference Expiration Dates are insufficient to compare documented dates': 'Tanggal kedaluwarsa referensi belum cukup untuk dibandingkan dengan tanggal yang dicatat',
  'Tracking Reference unit conflicts with Snapshot': 'Satuan referensi bertentangan dengan Snapshot',
  'Tracking Reference total is out of range': 'Total referensi pelacakan di luar batas',
  'This Serial result has not been established as compatible with Accurate': 'Impor Accurate hanya tersedia untuk jumlah seri positif yang tidak berubah. Periksa nomor seri dan konfirmasi satuan pada Referensi Pelacakan yang sesuai.',
  'Reconciled Quantity cannot be represented safely in Excel': 'Kuantitas rekonsiliasi tidak dapat disimpan secara akurat di Excel',
  'Tracking identifier contains an ambiguous delimiter or whitespace': 'Nomor pelacakan mengandung pemisah atau spasi yang tidak valid',
  'Serial numbers differ from the Tracking Reference; check the final identifiers before exporting': 'Nomor seri berbeda dari Referensi Pelacakan; periksa nomor akhir sebelum mengekspor',
  'Allocate incoming and outgoing units separately before confirming the Tracking Reference': 'Alokasikan unit masuk dan keluar secara terpisah sebelum mengonfirmasi Referensi Pelacakan',
  // Last Scan save errors returned by the server.
  'A Serial Number attaches only to a quantity of 1': 'Nomor seri hanya dapat dilampirkan ke jumlah 1',
  'This Serial Number is already recorded for this item': 'Nomor seri ini sudah tercatat untuk barang ini',
  'Enter the Lot first: this item is tracked by Lot or Serial': 'Isi Lot terlebih dahulu: barang ini dilacak per Lot atau nomor seri',
  [LOT_EXPIRATION_CONFLICT_MESSAGE]: 'Lot ini sudah memiliki tanggal kedaluwarsa lain di sesi ini',
  // Stock movement errors returned by the server.
  'Enter the arrival date and sender for the pending receipt': 'Isi tanggal kedatangan dan pengirim untuk penerimaan tertunda',
  'Pending receipts exceed the physical count': 'Penerimaan tertunda melebihi hitungan fisik',
  'invalid pending issue': 'Pergerakan tertunda tidak valid: isi referensi, pihak terkait dan kuantitas positif',
  'duplicate pending reference': 'Referensi pergerakan tertunda sudah digunakan',
  'invalid movement allocation': 'Alokasi nomor pergerakan tidak valid',
  'invalid dispatch allocation': 'Alokasi nomor pengiriman tidak valid',
  'movement allocations exceed quantity': 'Alokasi nomor melebihi kuantitas pergerakan',
};

const prefixes: Record<string, string> = {
  'Invalid identifier allocation': 'Alokasi nomor tidak valid',
  'Conflicting actual allocation': 'Alokasi aktual bertentangan',
  'New identifier': 'Nomor baru',
  'Expiration Date differs': 'Tanggal kedaluwarsa berbeda',
  'Reference Expiration Date missing': 'Tanggal kedaluwarsa referensi tidak ada',
  'Tracking Reference contradicts actual allocation': 'Referensi bertentangan dengan alokasi aktual',
  'Dispatch identifiers incomplete': 'Nomor pengiriman belum lengkap',
  'Dispatch identifiers exceed quantity': 'Nomor pengiriman melebihi kuantitas',
  'Dispatch Expiration Date conflicts': 'Tanggal kedaluwarsa pengiriman bertentangan',
  'Tracking Reference contradicts documented Expiration Date': 'Referensi bertentangan dengan tanggal kedaluwarsa yang dicatat',
};

const patterns: Array<[RegExp, string]> = [
  [/^Unresolved difference (.*): check the count and pending movements or correct the Stok Opname Form$/, 'Selisih $1 belum diselesaikan: periksa hitungan dan pergerakan tertunda atau perbaiki Formulir Stok Opname'],
  [/^Choose incoming Lots or serials for (.*), or confirm the matching Tracking Reference$/, 'Pilih lot atau nomor seri masuk untuk $1, atau konfirmasi Referensi Pelacakan yang sesuai'],
  [/^Check incoming identifier (.*) against the physical count: (.*)$/, 'Periksa nomor masuk $1 terhadap hitungan fisik: $2'],
  [/^Suggested from the Tracking Reference: (.*)\. Record these outgoing units on (.*) to confirm$/, 'Saran dari Referensi Pelacakan: $1. Catat unit keluar ini pada $2 untuk mengonfirmasi'],
  [/^Suggested from the Tracking Reference: (.*)\. Record these incoming units on (.*) to confirm$/, 'Saran dari Referensi Pelacakan: $1. Catat unit masuk ini pada $2 untuk mengonfirmasi'],
  [/^Allocate the missing (.*) on (.*): the Tracking Reference does not identify a unique difference$/, 'Alokasikan $1 yang belum tercatat pada $2: Referensi Pelacakan tidak menunjukkan selisih yang pasti'],
];

const quantityLabels: Record<string, string> = { Snapshot: 'Snapshot', Physical: 'Fisik', Reconciled: 'Rekonsiliasi', 'Physical identifier': 'Nomor fisik', 'Physical expiration': 'Kedaluwarsa fisik', Dispatch: 'Pengiriman', 'Dispatch identifier': 'Nomor pengiriman', Reference: 'Referensi' };

export function localizeStockMessage(message: string, locale: string): string {
  if (locale !== 'id') return message;
  if (exact[message]) return exact[message];
  for (const [pattern, replacement] of patterns) if (pattern.test(message)) return message.replace(pattern, replacement);
  const quantityIssue = /^(Snapshot|Physical|Reconciled|Physical identifier|Physical expiration|Dispatch|Dispatch identifier|Reference) quantity is invalid or out of range(?:: (.*))?$/i.exec(message);
  if (quantityIssue) {
    const label = quantityLabels[quantityIssue[1]] ?? quantityLabels[quantityIssue[1][0].toUpperCase() + quantityIssue[1].slice(1)] ?? quantityIssue[1];
    return `Kuantitas ${label} tidak valid atau di luar batas${quantityIssue[2] ? `: ${quantityIssue[2]}` : ''}`;
  }
  const split = message.indexOf(':');
  return split > 0 && prefixes[message.slice(0, split)] ? `${prefixes[message.slice(0, split)]}${message.slice(split)}` : message;
}
