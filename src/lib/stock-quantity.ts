export const STOCK_MICRO_SCALE = 1_000_000n;
export const MAX_STOCK_MICROS = 999_000_000_000_000_000n;
export const MIN_STOCK_MICROS = -999_000_000_000_000_000n;

const STOCK_QTY_REGEX = /^-?[0-9]+(?:\.[0-9]{0,6})?$/;

/**
 * Parse a decimal quantity string into signed integer millionths (micros).
 * Accepts optional leading '-' and up to 6 fractional digits (e.g. "1." or "001").
 * Rejects '+', leading '.', scientific notation, >6 fractional digits, or Unicode digits.
 */
export function parseStockQuantity(value: string): bigint {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Quantity is required');
  }
  if (!STOCK_QTY_REGEX.test(trimmed)) {
    throw new Error(`Invalid quantity: ${value}`);
  }

  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const dotIdx = unsigned.indexOf('.');
  const intPartStr = dotIdx === -1 ? unsigned : unsigned.slice(0, dotIdx);
  const fracPartStr = dotIdx === -1 ? '' : unsigned.slice(dotIdx + 1);

  const intPart = BigInt(intPartStr);
  const fracPart = BigInt(fracPartStr.padEnd(6, '0'));
  const micros = (negative ? -1n : 1n) * (intPart * STOCK_MICRO_SCALE + fracPart);

  if (micros > MAX_STOCK_MICROS || micros < MIN_STOCK_MICROS) {
    throw new Error(`Quantity out of range: ${value}`);
  }

  return micros;
}

/**
 * Format signed integer millionths (micros) into a canonical decimal string
 * with no trailing fractional zeros.
 */
export function formatStockQuantity(micros: bigint): string {
  if (micros === 0n) {
    return '0';
  }
  const sign = micros < 0n ? '-' : '';
  const abs = micros < 0n ? -micros : micros;
  const intPart = abs / STOCK_MICRO_SCALE;
  const fracPart = abs % STOCK_MICRO_SCALE;
  if (fracPart === 0n) {
    return `${sign}${intPart.toString()}`;
  }
  const fracStr = fracPart.toString().padStart(6, '0').replace(/0+$/, '');
  return `${sign}${intPart.toString()}.${fracStr}`;
}

export function normalizeScanQuantity(input: string): string | undefined {
  try {
    const micros = parseStockQuantity(input.trim() || '1');
    if (micros > 0n) return formatStockQuantity(micros);
  } catch {
    return undefined;
  }
}

/**
 * Normalize an item code or tracking identifier into a trimmed uppercase key
 * per Unicode code point without multi-character case expansion.
 */
export function stockCodeKey(code: string): string {
  const trimmed = code.trim();
  let out = '';
  for (const ch of trimmed) {
    const up = ch.toUpperCase();
    out += [...up].length === 1 ? up : ch;
  }
  return out;
}

export function codePointLength(value: string): number {
  let count = 0;
  for (const _ of value) {
    count++;
  }
  return count;
}
