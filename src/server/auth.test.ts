import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerBindings } from './env';
import {
  isAuthBypassEnabled,
  isGoogleAuthConfigured,
  verifyGoogleCredential,
} from './google-auth';
import { authorizeWarehouse } from './request';
import { readSession, sessionCookie } from './warehouse-session';

const STRONG_SECRET = '0123456789abcdef0123456789abcdef';

afterEach(() => {
  vi.useRealTimers();
});

describe('Google credential verification, session cookies, and auth config mode', () => {
  it('verifies valid Google ID token and rejects wrong audience, issuer, expired, or unverified email', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-key-1';
    jwk.alg = 'RS256';
    const jwks = createLocalJWKSet({ keys: [jwk] });

    const sign = async (overrides: {
      aud?: string;
      iss?: string;
      expOffsetSec?: number;
      email_verified?: boolean;
    }) => {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({
        email: 'op@warehouse.example',
        email_verified: overrides.email_verified ?? true,
        name: 'Operator',
        picture: 'https://example.com/a.png',
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
        .setIssuer(overrides.iss ?? 'https://accounts.google.com')
        .setAudience(overrides.aud ?? 'client-123')
        .setExpirationTime(now + (overrides.expOffsetSec ?? 300))
        .sign(privateKey);
    };

    const validJwt = await sign({});
    const identity = await verifyGoogleCredential(validJwt, 'client-123', jwks);
    expect(identity.email).toBe('op@warehouse.example');

    const badAud = await sign({ aud: 'other-client' });
    await expect(verifyGoogleCredential(badAud, 'client-123', jwks)).rejects.toThrow();

    const badIss = await sign({ iss: 'https://evil.example' });
    await expect(verifyGoogleCredential(badIss, 'client-123', jwks)).rejects.toThrow();

    const expired = await sign({ expOffsetSec: -60 });
    await expect(verifyGoogleCredential(expired, 'client-123', jwks)).rejects.toThrow();

    const unverified = await sign({ email_verified: false });
    await expect(verifyGoogleCredential(unverified, 'client-123', jwks)).rejects.toThrow();
  });

  it('signs, verifies, rotates, detects tampering, and enforces server expiry on cookies', async () => {
    const req = new Request('https://warehouse.example/login');
    const header = await sessionCookie(req, STRONG_SECRET, 'user@warehouse.example');
    expect(header).toContain('warehouse_session=');
    expect(header).toContain('HttpOnly');
    expect(header).toContain('Secure');
    expect(header).toContain('SameSite=Lax');

    const pair = header.split(';')[0];
    const valid = await readSession(
      new Request('https://warehouse.example/me', { headers: { cookie: pair } }),
      STRONG_SECRET,
    );
    expect(valid).toEqual({ email: 'user@warehouse.example' });

    const tampered = pair.replace(/warehouse_session=(.)/, (_, c) => `warehouse_session=${c === 'a' ? 'b' : 'a'}`);
    expect(
      await readSession(
        new Request('https://warehouse.example/me', { headers: { cookie: tampered } }),
        STRONG_SECRET,
      ),
    ).toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 86401 * 1000);
    expect(
      await readSession(
        new Request('https://warehouse.example/me', { headers: { cookie: pair } }),
        STRONG_SECRET,
      ),
    ).toBeNull();
  });

  it('disables auth (enables bypass) when GOOGLE_CLIENT_ID is unset, and returns 503 when client ID is set without a strong JWT_SECRET', async () => {
    const noClientEnv = {
      GOOGLE_CLIENT_ID: '',
      JWT_SECRET: '',
    } as WorkerBindings;

    const remoteReq = new Request('https://warehouse.example/opname');
    expect(isAuthBypassEnabled(noClientEnv)).toBe(true);
    expect(isGoogleAuthConfigured(noClientEnv)).toBe(false);

    const bypassUser = await authorizeWarehouse(
      remoteReq,
      noClientEnv,
      new Headers(),
      'opname:read',
    );
    expect(bypassUser.email).toBe('auth-bypass');
    expect(bypassUser.role).toBe('superadmin');

    const partialEnv = {
      GOOGLE_CLIENT_ID: 'client-123',
      JWT_SECRET: 'too-short',
    } as WorkerBindings;
    expect(isAuthBypassEnabled(partialEnv)).toBe(false);
    expect(isGoogleAuthConfigured(partialEnv)).toBe(false);
    await expect(
      authorizeWarehouse(remoteReq, partialEnv, new Headers(), 'opname:read'),
    ).rejects.toMatchObject({ status: 503, message: 'Authentication is not configured' });
  });
});
