import { describe, expect, it } from 'vitest';
import { localizeStockMessage } from './readiness-messages';

describe('localizeStockMessage', () => {
  it.each([
    ['Check incoming identifier A against the physical count: IN-1', 'Periksa nomor masuk A terhadap hitungan fisik: IN-1'],
    ['Allocate incoming and outgoing units separately before confirming the Tracking Reference', 'Alokasikan unit masuk dan keluar secara terpisah sebelum mengonfirmasi Referensi Pelacakan'],
    ['Choose incoming Lots or serials for IN-1, or confirm the matching Tracking Reference', 'Pilih lot atau nomor seri masuk untuk IN-1, atau konfirmasi Referensi Pelacakan yang sesuai'],
    ['Unresolved difference 1 pcs: check the count and pending movements or correct the Stok Opname Form', 'Selisih 1 pcs belum diselesaikan: periksa hitungan dan pergerakan tertunda atau perbaiki Formulir Stok Opname'],
    ['Pending receipts exceed the physical count', 'Penerimaan tertunda melebihi hitungan fisik'],
    ['Enter the arrival date and sender for the pending receipt', 'Isi tanggal kedatangan dan pengirim untuk penerimaan tertunda'],
    ['New identifier: A', 'Nomor baru: A'],
    ['Suggested from the Tracking Reference: B × 2. Record these outgoing units on SJ-1 to confirm', 'Saran dari Referensi Pelacakan: B × 2. Catat unit keluar ini pada SJ-1 untuk mengonfirmasi'],
    ['Suggested from the Tracking Reference: A × 2. Record these incoming units on IN-1 to confirm', 'Saran dari Referensi Pelacakan: A × 2. Catat unit masuk ini pada IN-1 untuk mengonfirmasi'],
    ['Allocate the missing 2 pcs on SJ-1, SJ-2: the Tracking Reference does not identify a unique difference', 'Alokasikan 2 pcs yang belum tercatat pada SJ-1, SJ-2: Referensi Pelacakan tidak menunjukkan selisih yang pasti'],
    ['Reconciled quantity is invalid or out of range', 'Kuantitas Rekonsiliasi tidak valid atau di luar batas'],
  ])('translates %s', (message, translated) => {
    expect(localizeStockMessage(message, 'id')).toBe(translated);
    expect(localizeStockMessage(message, 'en')).toBe(message);
  });

  it('passes an unknown message through unchanged', () => {
    expect(localizeStockMessage('Something new', 'id')).toBe('Something new');
  });
});
