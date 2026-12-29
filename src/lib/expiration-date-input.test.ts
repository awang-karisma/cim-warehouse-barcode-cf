import { describe, expect, it } from 'vitest';
import { formatExpirationInput, parseExpirationInput } from './expiration-date-input';

describe('formatExpirationInput', () => {
  it('masks digits as dd/mm/yyyy while typing', () => {
    expect(formatExpirationInput('')).toBe('');
    expect(formatExpirationInput('3')).toBe('3');
    expect(formatExpirationInput('31')).toBe('31');
    expect(formatExpirationInput('311')).toBe('31/1');
    expect(formatExpirationInput('3112')).toBe('31/12');
    expect(formatExpirationInput('31122')).toBe('31/12/2');
    expect(formatExpirationInput('31122028')).toBe('31/12/2028');
  });

  it('drops non-digits and anything past eight digits', () => {
    expect(formatExpirationInput('31/12/2028')).toBe('31/12/2028');
    expect(formatExpirationInput('ab31-12x28')).toBe('31/12/28');
    expect(formatExpirationInput('311220289')).toBe('31/12/2028');
  });
});

describe('parseExpirationInput', () => {
  it('treats an empty field as no date', () => {
    expect(parseExpirationInput('')).toEqual({ ok: true, date: null });
    expect(parseExpirationInput(' / ')).toEqual({ ok: true, date: null });
  });

  it('accepts DDMMYYYY and DDMMYY, masked or not', () => {
    expect(parseExpirationInput('31122028')).toEqual({ ok: true, date: '2028-12-31' });
    expect(parseExpirationInput('31/12/2028')).toEqual({ ok: true, date: '2028-12-31' });
    expect(parseExpirationInput('010328')).toEqual({ ok: true, date: '2028-03-01' });
    expect(parseExpirationInput('01/03/28')).toEqual({ ok: true, date: '2028-03-01' });
    expect(parseExpirationInput('29022028')).toEqual({ ok: true, date: '2028-02-29' });
  });

  it('rejects incomplete and impossible dates', () => {
    for (const text of ['1', '3112', '3112202', '31022028', '29022027', '00012028', '01132028', '01002028', '01010000']) {
      expect(parseExpirationInput(text), text).toEqual({ ok: false });
    }
  });
});
