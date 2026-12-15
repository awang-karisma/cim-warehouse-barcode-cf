import type { StartMiddleware } from '@solidjs/vite-plugin';
import type { WorkerBindings } from './server/env';
import { handleStockImport } from './server/stock/import-http';
import { handleBarcodeQueueSync } from './server/barcode-queue-sync';
import { BUILD_INFO } from './lib/version';

function hasPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

let cachedEnv: WorkerBindings | undefined;

async function resolveCloudflareEnv(): Promise<WorkerBindings | undefined> {
  if (cachedEnv) return cachedEnv;
  // Lazy import: `cloudflare:workers` does not exist in Node during Solid's client-mode shell prerender.
  try {
    const mod = await import('cloudflare:workers');
    cachedEnv = mod.env as unknown as WorkerBindings;
    return cachedEnv;
  } catch {
    return undefined;
  }
}

const warehouseMiddleware: StartMiddleware = async (event, next) => {
  const bindings = await resolveCloudflareEnv();
  if (bindings) {
    event.locals.warehouseBindings = bindings;
  }

  const url = new URL(event.request.url);
  const { pathname } = url;
  const method = event.request.method.toUpperCase();

  if (pathname === '/health') {
    if (method !== 'GET') {
      return Response.json(
        { error: 'Method not allowed' },
        { status: 405, headers: { Allow: 'GET' } },
      );
    }
    return Response.json(
      {
        status: 'ok',
        version: BUILD_INFO.version,
        commit: BUILD_INFO.commit,
        buildDate: BUILD_INFO.buildDate,
        mode: BUILD_INFO.buildMode,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (pathname === '/_warehouse/stock-import') {
    if (method !== 'POST') {
      return Response.json(
        { error: 'Method not allowed' },
        {
          status: 405,
          headers: { Allow: 'POST', 'Cache-Control': 'no-store' },
        },
      );
    }
    if (!bindings) {
      return Response.json(
        { error: 'Worker bindings unavailable' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return handleStockImport(event.request, bindings);
  }

  if (pathname === '/_warehouse/barcode-queue-sync') {
    if (!bindings) return Response.json({ error: 'Worker bindings unavailable' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    return handleBarcodeQueueSync(event.request, bindings);
  }

  // Cloudflare serves matching documentation assets before invoking the Worker.
  // Keep missing pages out of the Solid router as well.
  if (hasPathPrefix(pathname, '/docs')) {
    if (bindings?.ASSETS && (method === 'GET' || method === 'HEAD')) {
      const page = await bindings.ASSETS.fetch(new URL('/docs/404', url));
      return new Response(method === 'HEAD' ? null : page.body, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(null, { status: 404 });
  }

  if (
    hasPathPrefix(pathname, '/api') ||
    hasPathPrefix(pathname, '/auth') ||
    hasPathPrefix(pathname, '/_warehouse') ||
    pathname === '/openapi' ||
    pathname === '/openapi.json'
  ) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  if (hasPathPrefix(pathname, '/_server')) {
    event.response.headers.set('Cache-Control', 'no-store');
  }

  return next();
};

export default [warehouseMiddleware] satisfies StartMiddleware[];
