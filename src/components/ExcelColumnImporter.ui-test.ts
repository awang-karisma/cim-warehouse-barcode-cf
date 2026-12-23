// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { createComponent, flush } from 'solid-js';
import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { ExcelImportSession } from '~/lib/excel-import-session';

vi.mock('~/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: () => 'en' }) }));
vi.mock('~/lib/warehouse-xlsx-client', () => ({
  ExcelWorkerError: class extends Error {},
  ExcelWorkerSession: class {
    session = new ExcelImportSession();
    request(request: Parameters<ExcelImportSession['execute']>[0]) { return this.session.execute(request); }
    close() {}
  },
}));
import { ExcelColumnImporter } from './ExcelColumnImporter';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('reviews an actual Accurate workbook in the importer and continues when an optional workbook is invalid', async () => {
  vi.stubGlobal('Blob', NodeBlob);
  const snapshot = new NodeFile([readFileSync('src/lib/__fixtures__/accurate/warehouse-quantity-customized.xlsx')], 'snapshot.xlsx') as unknown as File;
  const invalid = new NodeFile([readFileSync('src/lib/__fixtures__/accurate/warehouse-quantity.xlsx')], 'wrong.xlsx') as unknown as File;
  let imported = '';
  render(() => createComponent(ExcelColumnImporter, {
    destination: 'opname', submitLabel: 'Import', nativeContext: { warehouse: 'OMP-OPNAME-TEST-20261222', cutoff: '2026-12-23', onWarehouseChange: () => {} },
    onCommit: async (review) => { imported = await (await review.commitStock()).rows.text(); },
  }));
  fireEvent.change(screen.getByLabelText('excelImport.file'), { target: { files: [snapshot] } });
  await screen.findByText('nativeImport.recognized');
  fireEvent.change(screen.getByLabelText('nativeImport.reference'), { target: { files: [invalid] } });
  await flush();
  fireEvent.click(screen.getByText('nativeImport.review'));
  await screen.findByText(/nativeImport.warning/);
  fireEvent.click(screen.getByText('Import'));
  await waitFor(() => expect(imported).toContain('100001'));
  expect(imported).not.toContain('reference_entry');
});
