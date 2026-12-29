import 'server-only';
import { getRequestEvent } from '@solidjs/web';
import type { RequestEvent, ResponseStub } from '@solidjs/web';
import type { Permission } from '../domain';
import type { AuthUser, WarehouseResult } from '../types';
import { DomainError, resolveAuthUser } from './auth-repository';
import type { WorkerBindings } from './env';
import { isAuthBypassEnabled, isGoogleAuthConfigured } from './google-auth';
import { readSession, sessionCookie } from './warehouse-session';

export interface WarehouseRequestContext {
  event: RequestEvent & { response: ResponseStub };
  request: Request;
  bindings: WorkerBindings;
  responseHeaders: Headers;
}

export function getWarehouseRequestContext(): WarehouseRequestContext {
  const raw = getRequestEvent();
  if (!raw) {
    throw new Error('Missing request event context');
  }
  const event = raw as RequestEvent & { response?: ResponseStub };
  if (!event.response) {
    throw new Error('Missing response stub on request event');
  }
  const bindings = event.locals.warehouseBindings;
  if (!bindings) {
    throw new Error('Missing warehouseBindings on request locals');
  }
  return {
    event: event as RequestEvent & { response: ResponseStub },
    request: event.request,
    bindings,
    responseHeaders: event.response.headers,
  };
}

export function assertSameOriginMutation(request: Request): void {
  if (request.method.toUpperCase() !== 'POST') {
    throw new DomainError(405, 'Method not allowed');
  }
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== '') {
    let expectedOrigin: string;
    try {
      expectedOrigin = new URL(request.url).origin;
    } catch {
      throw new DomainError(403, 'Invalid request origin');
    }
    if (origin !== expectedOrigin) {
      throw new DomainError(403, 'Cross-origin request forbidden');
    }
  }
}

export function hasPermission(
  user: AuthUser,
  permission: Permission | readonly Permission[],
): boolean {
  if (user.role === 'superadmin' || user.permissions.includes('*')) {
    return true;
  }
  if (Array.isArray(permission)) {
    return permission.some((p) => user.permissions.includes(p));
  }
  return user.permissions.includes(permission as string);
}

export async function authorizeWarehouse(
  request: Request,
  bindings: WorkerBindings,
  responseHeaders: Headers,
  permission?: Permission | readonly Permission[],
): Promise<AuthUser> {
  if (isAuthBypassEnabled(bindings)) {
    return {
      email: 'auth-bypass',
      name: 'Developer',
      picture: '',
      role: 'superadmin',
      locale: 'en',
      permissions: ['*'],
    };
  }

  if (!isGoogleAuthConfigured(bindings)) {
    throw new DomainError(503, 'Authentication is not configured');
  }

  const session = await readSession(request, bindings.JWT_SECRET);
  if (!session) {
    throw new DomainError(401, 'Not authenticated');
  }

  const user = await resolveAuthUser(
    bindings.DB,
    session.email,
    bindings.SUPERADMIN_EMAILS,
  );
  if (!user) {
    responseHeaders.append(
      'set-cookie',
      await sessionCookie(request, bindings.JWT_SECRET, null),
    );
    throw new DomainError(401, 'Not authenticated');
  }

  if (permission !== undefined && !hasPermission(user, permission)) {
    throw new DomainError(403, 'Insufficient permissions');
  }

  return user;
}

function errorCategory(err: unknown): string {
  if (err instanceof Error && err.constructor && err.constructor.name) {
    return err.constructor.name;
  }
  return typeof err;
}

export async function executeWarehouseCall<T>(
  operationLabel: string,
  work: (ctx: WarehouseRequestContext) => Promise<T>,
): Promise<WarehouseResult<T>> {
  try {
    const ctx = getWarehouseRequestContext();
    const data = await work(ctx);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof DomainError) {
      return err.details?.length
        ? { ok: false, status: err.status, message: err.message, details: err.details }
        : { ok: false, status: err.status, message: err.message };
    }
    console.error(`[warehouse] ${operationLabel} failed (${errorCategory(err)})`);
    return { ok: false, status: 500, message: 'Internal server error' };
  }
}

export async function executeAuthorizedCall<T>(
  operationLabel: string,
  options: {
    mutation: boolean;
    permission?: Permission | readonly Permission[];
    pagePermission?: Permission;
  },
  work: (ctx: WarehouseRequestContext & { user: AuthUser }) => Promise<T>,
): Promise<WarehouseResult<T>> {
  return executeWarehouseCall(operationLabel, async (ctx) => {
    if (options.mutation) {
      assertSameOriginMutation(ctx.request);
    }
    const user = await authorizeWarehouse(
      ctx.request,
      ctx.bindings,
      ctx.responseHeaders,
      options.permission,
    );
    if (options.pagePermission !== undefined && !hasPermission(user, options.pagePermission)) {
      throw new DomainError(403, 'Insufficient permissions');
    }
    return work({ ...ctx, user });
  });
}

export function requirePositiveInt(
  value: unknown,
  label: string,
  status = 400,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw new DomainError(status, `${label} must be a positive integer`);
  }
  return value;
}

export function requireString(
  value: unknown,
  label: string,
  status = 400,
): string {
  if (typeof value !== 'string') {
    throw new DomainError(status, `${label} must be a string`);
  }
  return value;
}

export function optionalString(
  value: unknown,
  label: string,
  status = 400,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new DomainError(status, `${label} must be a string`);
  }
  return value;
}

export function requireBoolean(
  value: unknown,
  label: string,
  status = 400,
): boolean {
  if (typeof value !== 'boolean') {
    throw new DomainError(status, `${label} must be a boolean`);
  }
  return value;
}
