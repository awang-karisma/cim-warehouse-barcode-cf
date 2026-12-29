/**
 * GS1 element strings read by a scanner or camera: the Lot and expiry they
 * carry, for filling the Last Scan card (and the camera dialog's batch list).
 *
 * Accepted forms:
 * - raw, with FNC1 sent as ASCII GS (`\x1d`), optionally after a symbology
 *   identifier (`]C1` GS1-128, `]d2` GS1 DataMatrix, `]Q3` GS1 QR, `]e0`
 *   GS1 DataBar) or a leading GS;
 * - the human-readable bracketed form `(01)…(17)…(10)…`;
 * - unbracketed digits that start with AI 01 and a valid GTIN-14, with at
 *   least one more element after it. A variable-length element (10, 21, …)
 *   then runs to the end of the text, as GS1 requires when FNC1 is lost.
 *
 * Detection is conservative so a plain item code is never taken for GS1:
 * every Application Identifier must be one this module knows, every value
 * must fit its length and character set, dates must exist and an AI 01 GTIN
 * must pass its check digit. Anything else returns `null`.
 */

/** `lot` is AI 10, else AI 21 (serial-tracked items carry the serial there). */
export type Gs1Data = {
  /** AI 10 Batch/Lot, else AI 21 Serial, else `null`. */
  lot: string | null;
  /** AI 17 expiry as an ISO date (`yyyy-mm-dd`), else `null`. */
  expirationDate: string | null;
  /** Every decoded element in order, keyed by AI. */
  elements: { ai: string; value: string }[];
};

type AiSpec = { ai: string; fixed?: number; max?: number; numeric: boolean; date?: boolean };

const SYMBOLOGY_PREFIXES = [']C1', ']d2', ']Q3', ']e0'];
const GS = '\x1d';

/** The AIs this parser decodes or skips. Unknown AIs make the text "not GS1". */
const AI_SPECS: AiSpec[] = [
  { ai: '00', fixed: 18, numeric: true },
  { ai: '01', fixed: 14, numeric: true },
  { ai: '02', fixed: 14, numeric: true },
  { ai: '10', max: 20, numeric: false },
  { ai: '11', fixed: 6, numeric: true, date: true },
  { ai: '12', fixed: 6, numeric: true, date: true },
  { ai: '13', fixed: 6, numeric: true, date: true },
  { ai: '15', fixed: 6, numeric: true, date: true },
  { ai: '16', fixed: 6, numeric: true, date: true },
  { ai: '17', fixed: 6, numeric: true, date: true },
  { ai: '20', fixed: 2, numeric: true },
  { ai: '21', max: 20, numeric: false },
  { ai: '22', max: 20, numeric: false },
  { ai: '240', max: 30, numeric: false },
  { ai: '241', max: 30, numeric: false },
  { ai: '30', max: 8, numeric: true },
  { ai: '37', max: 8, numeric: true },
  { ai: '400', max: 30, numeric: false },
  ...['410', '411', '412', '413', '414', '415', '416', '417'].map((ai) => ({ ai, fixed: 13, numeric: true })),
  // Trade measures 310n-369n: four-digit AI, the last digit is the decimal point position.
  ...Array.from({ length: 6 * 10 * 10 }, (_, i) => ({
    ai: `3${1 + Math.floor(i / 100)}${Math.floor(i / 10) % 10}${i % 10}`,
    fixed: 6,
    numeric: true,
  })),
  { ai: '90', max: 30, numeric: false },
  ...['91', '92', '93', '94', '95', '96', '97', '98', '99'].map((ai) => ({ ai, max: 90, numeric: false })),
];
const AI_BY_CODE = new Map(AI_SPECS.map((spec) => [spec.ai, spec]));

// GS1 AI encodable character set 82.
const CSET82 = /^[!"%&'()*+,\-./0-9:;<=>?A-Z_a-z]+$/;
const DIGITS = /^\d+$/;

function findAi(text: string, at: number): AiSpec | undefined {
  for (const length of [2, 3, 4]) {
    const spec = AI_BY_CODE.get(text.slice(at, at + length));
    if (spec) return spec;
  }
  return undefined;
}

function validValue(spec: AiSpec, value: string, now: Date): boolean {
  if (value.length === 0) return false;
  if (spec.fixed !== undefined && value.length !== spec.fixed) return false;
  if (spec.max !== undefined && value.length > spec.max) return false;
  if (!(spec.numeric ? DIGITS : CSET82).test(value)) return false;
  if (spec.date && gs1DateToIso(value, now) === null) return false;
  if (spec.ai === '01' || spec.ai === '02') return validGtinCheckDigit(value);
  return true;
}

/** GTIN-14 check digit (mod 10, weights 3/1 from the right). */
export function validGtinCheckDigit(gtin: string): boolean {
  if (!/^\d{14}$/.test(gtin)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i += 1) sum += Number(gtin[i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(gtin[13]);
}

/**
 * Converts a GS1 `YYMMDD` date to ISO. The century follows the GS1 General
 * Specifications (section 7.12): with `diff = YY - current two-digit year`,
 * 51..99 is the previous century, -99..-50 the next one, otherwise the
 * current century. Day `00` means the last day of that month.
 */
export function gs1DateToIso(yymmdd: string, now: Date = new Date()): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const month = Number(yymmdd.slice(2, 4));
  let day = Number(yymmdd.slice(4, 6));
  if (month < 1 || month > 12) return null;
  const currentYear = now.getFullYear();
  const currentCentury = Math.floor(currentYear / 100) * 100;
  const diff = yy - (currentYear % 100);
  const century = diff >= 51 ? currentCentury - 100 : diff <= -50 ? currentCentury + 100 : currentCentury;
  const year = century + yy;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day === 0) day = lastDay;
  if (day > lastDay) return null;
  const pad = (value: number, width: number) => String(value).padStart(width, '0');
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

type Element = { ai: string; value: string };

/** Raw form: AIs run back to back, a variable-length value ends at GS or the end. */
function parseRaw(data: string, now: Date): Element[] | null {
  const elements: Element[] = [];
  let at = 0;
  while (at < data.length) {
    if (data[at] === GS) {
      at += 1;
      continue;
    }
    const spec = findAi(data, at);
    if (!spec) return null;
    at += spec.ai.length;
    let value: string;
    if (spec.fixed !== undefined) {
      value = data.slice(at, at + spec.fixed);
      at += spec.fixed;
    } else {
      const end = data.indexOf(GS, at);
      value = data.slice(at, end === -1 ? data.length : end);
      at += value.length;
    }
    if (!validValue(spec, value, now)) return null;
    elements.push({ ai: spec.ai, value });
  }
  return elements.length > 0 ? elements : null;
}

const BRACKETED = /^(?:\(\d{2,4}\)[^()]+)+$/;

function parseBracketed(text: string, now: Date): Element[] | null {
  if (!BRACKETED.test(text)) return null;
  const elements: Element[] = [];
  for (const match of text.matchAll(/\((\d{2,4})\)([^()]+)/g)) {
    const spec = AI_BY_CODE.get(match[1]);
    if (!spec || !validValue(spec, match[2], now)) return null;
    elements.push({ ai: spec.ai, value: match[2] });
  }
  return elements;
}

/**
 * Parses `text` as a GS1 element string, or returns `null` when it is not
 * one. `now` sets the reference year for the YYMMDD century rule.
 */
export function parseGs1(text: string, now: Date = new Date()): Gs1Data | null {
  const trimmed = text.replace(/^[ \r\n\t]+|[ \r\n\t]+$/g, '');
  let elements: Element[] | null = null;
  const prefix = SYMBOLOGY_PREFIXES.find((p) => trimmed.startsWith(p));
  if (prefix) {
    elements = parseRaw(trimmed.slice(prefix.length), now);
  } else if (trimmed.startsWith('(')) {
    elements = parseBracketed(trimmed, now);
  } else if (trimmed.includes(GS)) {
    elements = parseRaw(trimmed, now);
  } else if (/^01\d{14}./.test(trimmed)) {
    elements = parseRaw(trimmed, now);
    if (elements && elements.length < 2) elements = null;
  }
  if (!elements) return null;
  const first = (ai: string) => elements.find((element) => element.ai === ai)?.value ?? null;
  const expiry = first('17');
  return {
    lot: first('10') ?? first('21'),
    expirationDate: expiry === null ? null : gs1DateToIso(expiry, now),
    elements,
  };
}

/** `yyyy-mm-dd` → `DDMMYYYY`, the digits the ED field's mask expects. */
export function isoToExpirationDigits(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}${month}${year}`;
}
