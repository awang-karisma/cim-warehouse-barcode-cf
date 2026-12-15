import { afterEach, expect, it, vi } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal-single-thread';
import type { ExcelSessionWorkerRequest, ExcelSessionWorkerResponse } from './warehouse-xlsx.worker';

afterEach(() => vi.unstubAllGlobals());

it('serializes workbook requests and returns correlated responses', async () => {
  const received: ExcelSessionWorkerResponse[] = [];
  const { promise: done, resolve: complete } = Promise.withResolvers<void>();
  const scope = {
    onmessage: undefined as undefined | ((event: MessageEvent<ExcelSessionWorkerRequest>) => void),
    postMessage(message: ExcelSessionWorkerResponse) {
      received.push(message);
      if (received.length === 3) complete();
    },
  };
  vi.stubGlobal('self', scope);
  // The worker module must load after installing its worker-global test scope.
  await import('./warehouse-xlsx.worker');
  const blob = await writeXlsxFile([[{ value: 'SKU', type: String }]], { sheet: 'Stock' }).toBlob();
  const send = (message: ExcelSessionWorkerRequest) => scope.onmessage!({ data: message } as MessageEvent<ExcelSessionWorkerRequest>);
  send({ id: 1, request: { kind: 'open', file: new File([blob], 'stock.xlsx'), destination: 'opname' } });
  send({ id: 2, request: { kind: 'sheet', sheet: 'Stock' } });
  send({ id: 3, request: { kind: 'headers', headerRow: 1 } });
  await done;
  expect(received).toEqual([
    { id: 1, ok: true, result: { sheets: ['Stock'] } },
    { id: 2, ok: true, result: { rowExtent: 1 } },
    { id: 3, ok: true, result: { columns: [{ column: 1, heading: 'SKU' }], suggestions: { item_code: 1 } } },
  ]);
});
