import type { LabelLayout } from '~/types';
import type { ResolvedPrintGrid } from './barcode-print-layout';
import {
  buildBarcodePrintRequest,
  generateZpl,
  UnsupportedBarcodeElementError,
  type BarcodeDpi,
  type BarcodePrintRequest,
  type MediaTracking,
} from './barcode-print-request';
import type { BarcodeItem, BarcodePresetSettings } from '~/types';
import { createPrintHelperClient, type HelperFailure, type HelperStatus, type PrintHelperClient } from './print-helper';

export type { BarcodePrintRequest, BarcodeDpi, MediaTracking } from './barcode-print-request';
export { buildBarcodePrintRequest, generateZpl } from './barcode-print-request';
export type BarcodePrintSubmission = { printer: string };
export type BarcodePrintErrorKind =
  | 'unavailable'
  | 'permission'
  | 'printer-not-found'
  | 'out-of-paper'
  | 'cover-open'
  | 'paused'
  | 'printer-not-answering'
  | 'interrupted'
  | 'failed'
  | 'unsupported-element'
  | 'invalid-request';

export interface BarcodePrintError {
  kind: BarcodePrintErrorKind;
  message: string;
  mayHaveSent: boolean;
  code?: string;
  cause?: unknown;
}

export type PrintResult<T> = { ok: true; value: T } | { ok: false; error: BarcodePrintError };

export interface BarcodePrintClient {
  status(): Promise<PrintResult<HelperStatus>>;
  print(request: BarcodePrintRequest): Promise<PrintResult<BarcodePrintSubmission>>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function codeKind(code: string): BarcodePrintErrorKind {
  switch (code) {
    case 'printer_not_found': return 'printer-not-found';
    case 'out_of_paper': return 'out-of-paper';
    case 'cover_open': return 'cover-open';
    case 'paused': return 'paused';
    case 'printer_not_answering': return 'printer-not-answering';
    case 'interrupted': return 'interrupted';
    case 'address_not_allowed': return 'permission';
    case 'invalid_request':
    case 'unsupported_language':
    case 'request_too_large': return 'invalid-request';
    case 'connection_lost': return 'unavailable';
    default: return 'failed';
  }
}

function failureFromHelper(failure: Pick<HelperFailure, 'code' | 'mayHaveSent'> & { message?: string }, cause?: unknown): BarcodePrintError {
  return { kind: codeKind(failure.code), message: failure.message ?? `The print Helper returned ${failure.code}.`, mayHaveSent: failure.mayHaveSent, code: failure.code, cause };
}

function failureFromUnknown(error: unknown): BarcodePrintError {
  const message = errorMessage(error);
  if (error instanceof UnsupportedBarcodeElementError) return { kind: 'unsupported-element', message, mayHaveSent: false, cause: error };
  const normalized = message.toLowerCase();
  const kind: BarcodePrintErrorKind = normalized.includes('permission') || normalized.includes('security') ? 'permission' : normalized.includes('invalid') ? 'invalid-request' : 'failed';
  return { kind, message, mayHaveSent: false, cause: error };
}

export function createBarcodePrintClient(helper: PrintHelperClient = createPrintHelperClient()): BarcodePrintClient {
  return {
    async status(): Promise<PrintResult<HelperStatus>> {
      try {
        const status = await helper.status();
        if (!status) return { ok: false, error: { kind: 'unavailable', message: 'The print Helper could not be reached.', mayHaveSent: false } };
        if (!status.ready) {
          if (status.error) return { ok: false, error: failureFromHelper(status.error) };
          return { ok: false, error: { kind: 'unavailable', message: 'The print Helper reported that the printer is not ready.', mayHaveSent: false } };
        }
        return { ok: true, value: status };
      } catch (error: unknown) {
        return { ok: false, error: failureFromUnknown(error) };
      }
    },
    async print(request: BarcodePrintRequest): Promise<PrintResult<BarcodePrintSubmission>> {
      try {
        const result = await helper.printZpl(generateZpl(request));
        if (!result.ok) return { ok: false, error: failureFromHelper(result) };
        return { ok: true, value: { printer: result.printer } };
      } catch (error: unknown) {
        return { ok: false, error: failureFromUnknown(error) };
      }
    },
  };
}

export function makeBarcodePrintRequest(
  items: readonly (BarcodeItem | undefined)[],
  grid: ResolvedPrintGrid,
  layout: LabelLayout,
  dpi: BarcodeDpi,
  mediaTracking: MediaTracking,
  settings?: Pick<BarcodePresetSettings, 'symbology' | 'font_size' | 'barcode_height'>,
): BarcodePrintRequest {
  return buildBarcodePrintRequest(items, grid, layout, dpi, mediaTracking, settings);
}
