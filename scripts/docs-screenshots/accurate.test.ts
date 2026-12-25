import { describe, expect, it } from 'vitest';
import { DOCS_DATA_USAHA, classifyLogin, isWriteRequest, readAccurateSettings, redact } from './accurate.ts';

const credentials = { ACCURATE_EMAIL: 'docs@example.test', ACCURATE_PASSWORD: 'secret' };

describe('readAccurateSettings', () => {
  it('skips Accurate entries without credentials', () => {
    expect(readAccurateSettings({}, '')).toEqual({
      skip: 'ACCURATE_EMAIL and ACCURATE_PASSWORD are not set',
    });
  });

  it('reads the test account from .env and uses the fixed docs Data Usaha', () => {
    const dotenv = 'GOOGLE_CLIENT_ID=x\nACCURATE_EMAIL=docs@example.test\nACCURATE_PASSWORD="secret"\n';
    expect(readAccurateSettings({}, dotenv)).toEqual({
      email: 'docs@example.test',
      password: 'secret',
      dataUsaha: DOCS_DATA_USAHA,
    });
  });

  it('prefers the process environment (CI secrets) over .env', () => {
    const dotenv = 'ACCURATE_EMAIL=other@example.test\nACCURATE_PASSWORD=other\n';
    expect(readAccurateSettings(credentials, dotenv)).toMatchObject({ email: 'docs@example.test', password: 'secret' });
  });

  it('accepts an override that is still a docs mock Data Usaha', () => {
    expect(readAccurateSettings({ ...credentials, ACCURATE_DOCS_DATA_USAHA: 'Docs Mock Data 2' }, '')).toMatchObject({
      dataUsaha: 'Docs Mock Data 2',
    });
  });

  it('refuses an override naming any other Data Usaha', () => {
    expect(readAccurateSettings({ ...credentials, ACCURATE_DOCS_DATA_USAHA: 'Demo CIM' }, '')).toEqual({
      skip: 'ACCURATE_DOCS_DATA_USAHA "Demo CIM" is not a docs Data Usaha: its name must start with "Docs Mock"',
    });
  });
});

describe('classifyLogin', () => {
  const login = { url: 'https://account.accurate.id/', visibleText: '', captchaChallenge: false, oneTimeCodeRequested: false };

  it('accepts the Data Usaha list as a finished login', () => {
    expect(classifyLogin({ ...login, url: 'https://account.accurate.id/manage' })).toEqual({ ok: true });
  });

  it('stops at a captcha challenge', () => {
    expect(classifyLogin({ ...login, captchaChallenge: true })).toEqual({
      ok: false,
      blocked: 'captcha',
      reason: 'Accurate login asked for a captcha',
    });
  });

  it('stops at a one-time code', () => {
    expect(classifyLogin({ ...login, visibleText: 'Masukkan kode OTP yang dikirim ke email Anda' })).toMatchObject({
      ok: false,
      blocked: 'one-time code',
    });
  });

  it('stops when Accurate asks for a 2FA code', () => {
    expect(classifyLogin({ ...login, oneTimeCodeRequested: true })).toMatchObject({ ok: false, blocked: 'one-time code' });
  });

  it('stops at a rejected password', () => {
    expect(classifyLogin({ ...login, visibleText: 'No Handphone/Email/Password salah' })).toEqual({
      ok: false,
      blocked: 'rejected login',
      reason: 'Accurate rejected the login (No Handphone/Email/Password salah)',
    });
  });

  it('stops at a locked account', () => {
    expect(classifyLogin({ ...login, visibleText: 'Akun Anda terkunci sementara' })).toMatchObject({
      ok: false,
      blocked: 'locked account',
    });
  });

  it('reports a login still waiting', () => {
    expect(classifyLogin(login)).toEqual({ ok: false, reason: 'Accurate login did not finish (still on /)' });
  });
});

describe('isWriteRequest', () => {
  it('blocks Accurate save, delete and process calls', () => {
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/api/stock-opname-order/save.do')).toBe(true);
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/api/stock-opname-order/delete.do')).toBe(true);
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/api/stock-opname-order/process-opname.do')).toBe(true);
  });

  it('lets screens load', () => {
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/api/stock-opname-order/list.do')).toBe(false);
    expect(isWriteRequest('GET', 'https://odin.accurate.id/accurate/api/stock-opname-order/detail.do?id=1')).toBe(false);
  });
});

describe('redact', () => {
  it('removes the account email and password from messages', () => {
    expect(redact('fill("docs@example.test") then "secret" failed', ['docs@example.test', 'secret'])).toBe(
      'fill("<redacted>") then "<redacted>" failed',
    );
  });
});
