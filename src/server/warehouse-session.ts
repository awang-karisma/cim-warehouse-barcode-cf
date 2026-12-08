import { createCookie } from '@remix-run/cookie';

export const WAREHOUSE_SESSION_COOKIE = 'warehouse_session';
export const SESSION_TTL_SECONDS = 86400;

interface SessionPayload {
  data: { email: string };
  exp: number;
}

export function parseSigningSecrets(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function hasValidPrimarySecret(raw: string | undefined): boolean {
  const secrets = parseSigningSecrets(raw);
  if (secrets.length === 0) return false;
  return new TextEncoder().encode(secrets[0]).byteLength >= 32;
}

function makeCookie(secrets: string[], secure: boolean) {
  return createCookie(WAREHOUSE_SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: SESSION_TTL_SECONDS,
    secrets,
  });
}

function isHttpsRequest(request: Request): boolean {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function readSession(
  request: Request,
  secret: string | undefined,
): Promise<{ email: string } | null> {
  const secrets = parseSigningSecrets(secret);
  if (secrets.length === 0) return null;

  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const cookie = makeCookie(secrets, isHttpsRequest(request));
  let parsed: unknown;
  try {
    parsed = await cookie.parse(cookieHeader);
  } catch {
    return null;
  }
  if (typeof parsed !== 'string') return null;
  let obj: unknown;
  try {
    obj = JSON.parse(parsed);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const payload = obj as Partial<SessionPayload>;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return null;
  }
  if (Date.now() >= payload.exp) {
    return null;
  }
  if (
    !payload.data ||
    typeof payload.data !== 'object' ||
    typeof payload.data.email !== 'string' ||
    payload.data.email.trim().length === 0
  ) {
    return null;
  }

  return { email: payload.data.email };
}

export async function sessionCookie(
  request: Request,
  secret: string | undefined,
  email: string | null,
): Promise<string> {
  const secrets = parseSigningSecrets(secret);
  const secure = isHttpsRequest(request);
  const cookie = makeCookie(secrets, secure);

  if (email === null) {
    return cookie.serialize('', {
      maxAge: 0,
      expires: new Date(0),
    });
  }

  const payload: SessionPayload = {
    data: { email },
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  return cookie.serialize(JSON.stringify(payload));
}
