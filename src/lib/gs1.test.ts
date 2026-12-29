import { describe, expect, it } from 'vitest';
import { gs1DateToIso, isoToExpirationDigits, parseGs1, validGtinCheckDigit } from './gs1';

const GS = '\x1d';
const GTIN = '09501101530003';
const NOW = new Date(2026, 11, 29);
const parse = (text: string) => parseGs1(text, NOW);

describe('parseGs1 forms', () => {
  it('reads raw GS-separated strings with each symbology identifier', () => {
    for (const prefix of [']C1', ']d2', ']Q3', ']e0', '']) {
      expect(parse(`${prefix}01${GTIN}17280315` + `10LOT-7${GS}21SN9`)).toEqual({
        lot: 'LOT-7',
        expirationDate: '2028-03-15',
        elements: [
          { ai: '01', value: GTIN },
          { ai: '17', value: '280315' },
          { ai: '10', value: 'LOT-7' },
          { ai: '21', value: 'SN9' },
        ],
      });
    }
  });

  it('accepts a leading GS, a GS after a fixed field and a trailing newline', () => {
    expect(parse(`${GS}01${GTIN}${GS}10ABC${GS}17280315\r\n`)).toMatchObject({ lot: 'ABC', expirationDate: '2028-03-15' });
  });

  it('reads a symbology-prefixed string without AI 01', () => {
    expect(parse(`]C110B12${GS}17300600`)).toMatchObject({ lot: 'B12', expirationDate: '2030-06-30' });
  });

  it('reads the bracketed human-readable form', () => {
    expect(parse(`(01)${GTIN}(17)280315(10)LOT 1`)).toBeNull(); // space is not in the GS1 character set
    expect(parse(`(01)${GTIN}(10)LOT-1(17)280315`)).toMatchObject({ lot: 'LOT-1', expirationDate: '2028-03-15' });
    expect(parse('(10)ABC(17)290229')).toBeNull(); // 2029 is not a leap year
    expect(parse('(17)280229(10)ABC')).toMatchObject({ lot: 'ABC', expirationDate: '2028-02-29' });
  });

  it('reads unbracketed digits starting with AI 01, the last variable field running to the end', () => {
    expect(parse(`01${GTIN}1728031510LOT9`)).toMatchObject({ lot: 'LOT9', expirationDate: '2028-03-15' });
    expect(parse(`01${GTIN}17280315`)).toMatchObject({ lot: null, expirationDate: '2028-03-15' });
    expect(parse(`01${GTIN}10LOT1728`)).toMatchObject({ lot: 'LOT1728', expirationDate: null });
  });
});

describe('parseGs1 elements', () => {
  it('uses AI 21 as the lot when AI 10 is absent, and prefers AI 10', () => {
    expect(parse(`01${GTIN}21SER-1`)).toMatchObject({ lot: 'SER-1' });
    expect(parse(`]d221SER-1${GS}10LOT-2`)).toMatchObject({ lot: 'LOT-2' });
  });

  it('skips the other common fixed-length AIs and other dates without using them as expiry', () => {
    const data = parse(`]C1${'00'}${'0'.repeat(17)}0` + `01${GTIN}11250101` + `13250201` + `15270101` + `16270201` + `3103001250` + `4101234567890128` + `2017` + `17280401` + `10L`);
    expect(data).toMatchObject({ lot: 'L', expirationDate: '2028-04-01' });
    expect(data?.elements.map((e) => e.ai)).toEqual(['00', '01', '11', '13', '15', '16', '3103', '410', '20', '17', '10']);
    expect(parse(`01${GTIN}15280315`)).toMatchObject({ lot: null, expirationDate: null });
  });

  it('reads day 00 as the last day of the month', () => {
    expect(parse(`01${GTIN}17280200`)?.expirationDate).toBe('2028-02-29');
    expect(parse(`01${GTIN}17290200`)?.expirationDate).toBe('2029-02-28');
    expect(parse(`01${GTIN}17281100`)?.expirationDate).toBe('2028-11-30');
  });
});

describe('parseGs1 rejects plain codes', () => {
  it.each([
    'ITEM-001',
    'item',
    '12345',
    '8991234567895', // EAN-13
    '08991234567895', // GTIN-14 alone
    `01${GTIN}`, // AI 01 alone
    '0112345678901234', // 16-digit numeric code
    '011234567890123417280315', // bad GTIN check digit
    `01${GTIN}17281332`, // month 13
    `01${GTIN}17280231`, // 31 February
    `01${GTIN}99`, // empty variable value
    `01${GTIN}10${'A'.repeat(21)}`, // lot over 20 characters
    `01${GTIN}8812`, // unknown AI
    '10LOT1', // starts with an AI but no GS, prefix or brackets
    '17280315',
    '(ITEM)001',
    '(01)123',
    `]C1ITEM`,
    'A\x1dB',
    '',
  ])('%j is not GS1', (text) => {
    expect(parse(text)).toBeNull();
  });
});

describe('gs1DateToIso century window', () => {
  it('follows the GS1 rule relative to the current year', () => {
    const at = (year: number) => new Date(year, 5, 1);
    expect(gs1DateToIso('760101', at(2026))).toBe('2076-01-01'); // diff 50 → current century
    expect(gs1DateToIso('770101', at(2026))).toBe('1977-01-01'); // diff 51 → previous
    expect(gs1DateToIso('000101', at(2026))).toBe('2000-01-01');
    expect(gs1DateToIso('490101', at(2099))).toBe('2149-01-01'); // diff -50 → next
    expect(gs1DateToIso('500101', at(2099))).toBe('2050-01-01'); // diff -49 → current
    expect(gs1DateToIso('991231', at(2000))).toBe('1999-12-31');
  });

  it('rejects malformed dates', () => {
    expect(gs1DateToIso('2801', NOW)).toBeNull();
    expect(gs1DateToIso('280001', NOW)).toBeNull();
    expect(gs1DateToIso('280432', NOW)).toBeNull();
  });
});

describe('helpers', () => {
  it('checks GTIN-14 check digits', () => {
    expect(validGtinCheckDigit(GTIN)).toBe(true);
    expect(validGtinCheckDigit('09501101530004')).toBe(false);
  });

  it('turns an ISO date into the ED field digits', () => {
    expect(isoToExpirationDigits('2028-03-15')).toBe('15032028');
  });
});
