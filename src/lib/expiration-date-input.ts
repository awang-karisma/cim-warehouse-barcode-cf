/**
 * The Expiration Date field typed while scanning: digits only, shown as
 * `dd/mm/yyyy`, accepting `DDMMYYYY` or `DDMMYY` (years 2000-2099).
 */

/** Keeps at most eight digits of `text` and shows them as `dd/mm/yyyy` while typing. */
export function formatExpirationInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export type ExpirationInputResult =
  | { ok: true; date: string | null }
  | { ok: false };

/**
 * Converts the typed field into the ISO date (`yyyy-mm-dd`) the API expects.
 * An empty field is `null`. Anything other than 6 or 8 digits, or a date that
 * does not exist (31/02, 29/02 outside a leap year, month 13), is rejected.
 */
export function parseExpirationInput(text: string): ExpirationInputResult {
  const digits = text.replace(/\D/g, '');
  if (digits.length === 0) return { ok: true, date: null };
  if (digits.length !== 6 && digits.length !== 8) return { ok: false };
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = digits.length === 8 ? Number(digits.slice(4)) : 2000 + Number(digits.slice(4));
  if (year < 1 || month < 1 || month > 12 || day < 1) return { ok: false };
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > lastDay) return { ok: false };
  const pad = (value: number, width: number) => String(value).padStart(width, '0');
  return { ok: true, date: `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` };
}
