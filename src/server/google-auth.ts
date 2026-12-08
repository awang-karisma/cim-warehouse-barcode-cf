import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { WorkerBindings } from './env';
import { hasValidPrimarySecret } from './warehouse-session';
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export interface GoogleIdentity {
  email: string;
  name: string;
  picture: string;
}

export async function verifyGoogleCredential(
  credential: string,
  clientId: string,
  jwks: JWTVerifyGetKey = GOOGLE_JWKS,
): Promise<GoogleIdentity> {
  const { payload } = await jwtVerify(credential, jwks, {
    algorithms: ['RS256'],
    audience: clientId,
    issuer: GOOGLE_ISSUERS,
    requiredClaims: ['exp'],
  });

  if (payload.email_verified !== true) {
    throw new Error('Google email is not verified');
  }
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (!email) {
    throw new Error('Google token missing email');
  }
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const picture = typeof payload.picture === 'string' ? payload.picture.trim() : '';

  return { email, name, picture };
}

export function isAuthBypassEnabled(
  env: Pick<WorkerBindings, 'GOOGLE_CLIENT_ID'>,
): boolean {
  return (env.GOOGLE_CLIENT_ID ?? '').trim().length === 0;
}

export function isGoogleAuthConfigured(
  env: Pick<WorkerBindings, 'GOOGLE_CLIENT_ID' | 'JWT_SECRET'>,
): boolean {
  const clientId = (env.GOOGLE_CLIENT_ID ?? '').trim();
  return clientId.length > 0 && hasValidPrimarySecret(env.JWT_SECRET);
}

export function parseSuperadminEmails(raw: string | undefined): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(',')) {
    const email = part.trim().toLowerCase();
    if (email) set.add(email);
  }
  return set;
}
