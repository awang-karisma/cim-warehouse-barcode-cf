import { describe, expect, it } from 'vitest';
import { SCREENSHOTS, type AccurateScreenshot } from '../../docs/src/screenshots.ts';
import { DOCS_DATA_USAHA, allowRequest, classifyLogin, isWriteRequest, privateTerms, readAccurateSettings, redact, unsafeStep } from './accurate.ts';

const credentials = { ACCURATE_EMAIL: 'docs@example.test', ACCURATE_PASSWORD: 'secret', DOCS_ACCURATE: '1' };

describe('readAccurateSettings', () => {
  it('skips Accurate entries without credentials', () => {
    expect(readAccurateSettings({}, '')).toEqual({
      skip: 'ACCURATE_EMAIL and ACCURATE_PASSWORD are not set',
    });
  });

  it('skips Accurate entries when credentials are present but Accurate capture is not enabled', () => {
    const dotenv = 'ACCURATE_EMAIL=docs@example.test\nACCURATE_PASSWORD=secret\nDOCS_ACCURATE=1\n';
    const skip = { skip: 'Accurate capture is not enabled: set DOCS_ACCURATE=1 to capture with the Accurate test account' };
    expect(readAccurateSettings({ ACCURATE_EMAIL: 'docs@example.test', ACCURATE_PASSWORD: 'secret' }, '')).toEqual(skip);
    expect(readAccurateSettings({ ...credentials, DOCS_ACCURATE: 'true' }, '')).toEqual(skip);
    // The switch is an explicit opt-in of the run, never read from .env.
    expect(readAccurateSettings({}, dotenv)).toEqual(skip);
  });

  it('reads the test account from .env and uses the fixed docs Data Usaha', () => {
    const dotenv = 'GOOGLE_CLIENT_ID=x\nACCURATE_EMAIL=docs@example.test\nACCURATE_PASSWORD="secret"\n';
    expect(readAccurateSettings({ DOCS_ACCURATE: '1' }, dotenv)).toEqual({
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

  it('blocks Accurate imports, uploads and memorized reports', () => {
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/inventory/execute-import-item.do')).toBe(true);
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/data-import/upload.do')).toBe(true);
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/report/memorize-report.do')).toBe(true);
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/inventory/bg-save-stock-opname-order.do')).toBe(true);
  });

  it('lets screens load', () => {
    expect(isWriteRequest('POST', 'https://odin.accurate.id/accurate/api/stock-opname-order/list.do')).toBe(false);
    expect(isWriteRequest('GET', 'https://odin.accurate.id/accurate/api/stock-opname-order/detail.do?id=1')).toBe(false);
  });
});

describe('allowRequest', () => {
  const docs = 'YWJj+ZGVm/Z2hp==';
  const save = ['POST', 'https://odin.accurate.id/accurate/inventory/save-warehouse.do'] as const;
  const docsBody = `param.name=GUDANG+PUSAT&_dsi=${encodeURIComponent(docs)}`;

  it('aborts every write while capturing', () => {
    expect(allowRequest(...save, docsBody, { seeding: false, dsi: docs })).toBe(false);
  });

  it('lets the seed save in the docs Data Usaha', () => {
    expect(allowRequest(...save, docsBody, { seeding: true, dsi: docs })).toBe(true);
  });

  it('lets the seed upload a workbook to the docs Data Usaha', () => {
    const multipart = `------B\r\nContent-Disposition: form-data; name="_dsi"\r\n\r\n${docs}\r\n------B--`;
    expect(allowRequest('POST', 'https://odin.accurate.id/accurate/data-import/upload.do', multipart, { seeding: true, dsi: docs })).toBe(true);
  });

  it('aborts a seed write that names any other Data Usaha, or none', () => {
    expect(allowRequest(...save, 'param.name=X&_dsi=b3RoZXI%3D', { seeding: true, dsi: docs })).toBe(false);
    expect(allowRequest(...save, 'param.name=X', { seeding: true, dsi: docs })).toBe(false);
    expect(allowRequest(...save, docsBody, { seeding: true, dsi: '' })).toBe(false);
  });

  it('lets screens load while capturing', () => {
    expect(allowRequest('POST', 'https://odin.accurate.id/accurate/inventory/search-item.do', 'keywords=', { seeding: false, dsi: docs })).toBe(true);
  });
});

describe('redact', () => {
  it('removes the account email and password from messages', () => {
    expect(redact('fill("docs@example.test") then "secret" failed', ['docs@example.test', 'secret'])).toBe(
      'fill("<redacted>") then "<redacted>" failed',
    );
  });
});

describe('privateTerms', () => {
  it('masks the account holder name, each part of it and the email', () => {
    expect(privateTerms('Rina Ayu Lestari', 'rina.l@example.test')).toEqual([
      { text: 'Rina Ayu Lestari', word: false },
      { text: 'Rina', word: true },
      { text: 'Ayu', word: true },
      { text: 'Lestari', word: true },
      { text: 'rina.l@example.test', word: false },
      { text: 'rina.l', word: false },
    ]);
  });

  it('skips name parts too short to mean anything and repeats', () => {
    expect(privateTerms('  Jo  Jo ', 'jo@example.test')).toEqual([
      { text: 'Jo  Jo', word: false },
      { text: 'jo@example.test', word: false },
    ]);
  });

  it('still masks the email when the name is unknown', () => {
    expect(privateTerms('', 'ops@example.test')).toEqual([
      { text: 'ops@example.test', word: false },
      { text: 'ops', word: false },
    ]);
  });
});

describe('unsafeStep', () => {
  it('refuses steps that click save, delete, process or memorize controls', () => {
    expect(unsafeStep({ click: '#module-x i#btnSave:visible' })).toBe(true);
    expect(unsafeStep({ click: '#module-x button[name=btnProcessAdjustment]' })).toBe(true);
    expect(unsafeStep({ click: 'button[data-bind*="deleteMemorized"]' })).toBe(true);
    expect(unsafeStep({ click: 'button[data-bind*="memorize"]' })).toBe(true);
    expect(unsafeStep({ click: '.window:visible button:has-text("Simpan")' })).toBe(true);
    expect(unsafeStep({ click: '.window:visible >> text="Ya"' })).toBe(true);
  });

  it('refuses every Memorize action: the toolbar button, a Memorize button by its text and the memorize dialog', () => {
    expect(unsafeStep({ click: '#module-accurate__report__report button[data-bind*="Memorize"]:visible' })).toBe(true);
    expect(unsafeStep({ click: '#module-accurate__report__report button:has-text("Memorize")' })).toBe(true);
    expect(unsafeStep({ click: '#module-accurate__report__report >> text="Memorize" >> button' })).toBe(true);
    expect(unsafeStep({ click: '.window:visible:has(input[name=usedAllUser]) button[name=btnNext]' })).toBe(true);
    expect(unsafeStep({ click: '.window:visible:has-text("Memorize Laporan") button[name=btnNext]' })).toBe(true);
    expect(unsafeStep({ click: '#module-accurate__report__report button[data-bind*="memorise"]' })).toBe(true);
  });

  it('allows the Daftar Laporan "Memorize" category, which only lists memorized reports', () => {
    expect(unsafeStep({ click: '#module-accurate__report__report >> text="Memorize" >> visible=true' })).toBe(false);
  });

  it('allows opening screens, tabs, lookups and menus', () => {
    expect(unsafeStep({ click: '#module-x a[title="Informasi Proses Stok Opname"]:visible' })).toBe(false);
    expect(unsafeStep({ waitFor: '#module-x button[name=btnProcessAdjustment]:visible' })).toBe(false);
    expect(unsafeStep({ pick: 'input[name=order]', text: 'OPO' })).toBe(false);
  });

  it('holds for every Accurate entry in the capture list', () => {
    const accurate = SCREENSHOTS.filter((entry): entry is AccurateScreenshot => entry.source === 'accurate');
    const unsafe = accurate.flatMap((entry) => (entry.screen.steps ?? []).filter(unsafeStep).map((step) => `${entry.id}: ${JSON.stringify(step)}`));
    expect(unsafe).toEqual([]);
  });
});
