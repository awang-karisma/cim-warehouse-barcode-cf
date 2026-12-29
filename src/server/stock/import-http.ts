import 'server-only';
import { DomainError } from '../auth-repository';
import type { WorkerBindings } from '../env';
import { assertSameOriginMutation, authorizeWarehouse, hasPermission } from '../request';
import { parseStockImport } from './import-ndjson';
import { importStockCountSession } from './repository';

function isNdjsonContentType(header: string | null): boolean {
  if (!header) return false;
  const parts = header.split(';').map((p) => p.trim().toLowerCase());
  if (parts[0] !== 'application/x-ndjson') {
    return false;
  }
  for (let i = 1; i < parts.length; i++) {
    const param = parts[i];
    if (!param) continue;
    const eq = param.indexOf('=');
    if (eq === -1) return false;
    const key = param.slice(0, eq).trim();
    const val = param.slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
    if (key === 'charset' && val !== 'utf-8' && val !== 'utf8') {
      return false;
    }
  }
  return true;
}

function jsonErrorResponse(
  status: number,
  message: string,
  extraHeaders?: Headers,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Cache-Control', 'no-store');
  return Response.json({ error: message }, { status, headers });
}

export async function handleStockImport(
  request: Request,
  bindings: WorkerBindings,
): Promise<Response> {
  const responseHeaders = new Headers();
  try {
    assertSameOriginMutation(request);
    const user = await authorizeWarehouse(
      request,
      bindings,
      responseHeaders,
      'opname:write',
    );
    if (!hasPermission(user, ['opname:read', 'opname:read-all'])) {
      throw new DomainError(403, 'Insufficient permissions');
    }

    if (!isNdjsonContentType(request.headers.get('content-type'))) {
      return jsonErrorResponse(
        415,
        'expected application/x-ndjson',
        responseHeaders,
      );
    }

    if (!request.body) {
      return jsonErrorResponse(
        422,
        'Import request body is required',
        responseHeaders,
      );
    }

    const { metadata, chunks, references } = await parseStockImport(request.body);
    const result = await importStockCountSession(
      bindings.DB,
      {
        warehouse_name: metadata.warehouse_name,
        snapshot_at: metadata.snapshot_at,
        source_filename: metadata.source_filename,
        company_name: metadata.company_name ?? null,
        actor: user.email,
      },
      chunks,
      references,
    );

    responseHeaders.set('Cache-Control', 'no-store');
    return Response.json(result, { status: 201, headers: responseHeaders });
  } catch (err) {
    if (err instanceof DomainError) {
      return jsonErrorResponse(err.status, err.message, responseHeaders);
    }
    const category =
      err instanceof Error && err.constructor?.name
        ? err.constructor.name
        : typeof err;
    console.error(`[warehouse] handleStockImport failed (${category})`);
    return jsonErrorResponse(500, 'Internal server error', responseHeaders);
  }
}
