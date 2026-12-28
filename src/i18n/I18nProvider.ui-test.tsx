// @vitest-environment jsdom
import { createMemo, createRoot, createSignal, flush } from 'solid-js';
import { cleanup, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { LOCALE, type Locale } from '~/domain';

vi.mock('~/api', () => ({ setUserLocale: vi.fn(() => Promise.resolve()) }));
import { createTranslator, I18nProvider, useI18n } from './index';
import { dict as en } from './en';
import { dict as id } from './id';

afterEach(() => { cleanup(); localStorage.clear(); });

it('re-renders translated text and derived memos when the locale switches', () => {
  localStorage.setItem('warehouse-ui-locale', LOCALE.INDONESIAN);
  let setLocale!: (l: Locale) => void;
  const Probe = () => {
    const i18n = useI18n();
    setLocale = i18n.setLocale;
    const label = createMemo(() => `[${i18n.t('sync.justNow')}]`);
    return <><span data-testid="jsx">{i18n.t('sync.justNow')}</span><span data-testid="memo">{label()}</span></>;
  };
  render(() => <I18nProvider><Probe /></I18nProvider>);
  expect(screen.getByTestId('jsx').textContent).toBe(id.sync.justNow);
  expect(screen.getByTestId('memo').textContent).toBe(`[${id.sync.justNow}]`);

  setLocale(LOCALE.ENGLISH);
  flush();
  expect(screen.getByTestId('jsx').textContent).toBe(en.sync.justNow);
  expect(screen.getByTestId('memo').textContent).toBe(`[${en.sync.justNow}]`);
  expect(document.documentElement.lang).toBe(LOCALE.ENGLISH);
});

it('createTranslator reads the dictionary accessor on every call', () => {
  const [dict, setDict] = createSignal({ greeting: 'halo {{ name }}' } as never);
  const t = createTranslator(dict) as unknown as (key: string, args?: Record<string, string>) => string;
  const root = createRoot((dispose) => {
    const greeting = createMemo(() => t('greeting', { name: 'A' }));
    return { greeting, dispose };
  });
  const { greeting, dispose } = root;
  expect(greeting()).toBe('halo A');
  setDict({ greeting: 'hello {{ name }}' } as never);
  flush();
  expect(greeting()).toBe('hello A');
  dispose();
});
