import * as i18n from '@solid-primitives/i18n';
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  untrack,
  useContext,
  type Accessor,
  type ParentComponent,
} from 'solid-js';
import { setUserLocale as apiSetUserLocale } from '~/api';
import { useAuth, type AuthContextValue } from '~/auth';
import { LOCALE, type Locale } from '~/domain';
import { dict as en_dict, type Dictionary, type RawDictionary } from './en';
import { dict as id_dict } from './id';

const dicts: Record<Locale, Dictionary> = {
  [LOCALE.ENGLISH]: i18n.flatten(en_dict),
  [LOCALE.INDONESIAN]: i18n.flatten(id_dict),
};

function detectLocale(email?: string | null): Locale {
  if (typeof window === 'undefined') return LOCALE.INDONESIAN;
  const key = email ? `warehouse-ui-locale:${email}` : 'warehouse-ui-locale';
  const stored = localStorage.getItem(key);
  if (stored === LOCALE.ENGLISH || stored === LOCALE.INDONESIAN) return stored;
  const globalStored = localStorage.getItem('warehouse-ui-locale');
  if (globalStored === LOCALE.ENGLISH || globalStored === LOCALE.INDONESIAN) {
    return globalStored;
  }
  if (
    typeof navigator !== 'undefined' &&
    navigator.language?.startsWith(LOCALE.INDONESIAN)
  ) {
    return LOCALE.INDONESIAN;
  }
  return LOCALE.INDONESIAN;
}

export interface I18nContextValue {
  locale: Accessor<Locale>;
  setLocale: (l: Locale) => void;
  t: i18n.Translator<Dictionary>;
  intlLocale: Accessor<string>;
  formatDate: (
    date: Date | string,
    options?: Intl.DateTimeFormatOptions,
  ) => string;
  formatRelativeTime: (date: Date, now: number) => string;
}

/**
 * Adapter over `i18n.translator`: it keeps the accessor and reads it inside
 * every `t()` call, so `t()` in JSX, a memo or an effect tracks the locale and
 * re-runs on a language switch. Never pass it an already-read dictionary.
 */
export function createTranslator(
  dict: Accessor<Dictionary>,
): i18n.Translator<Dictionary> {
  return i18n.translator(dict, i18n.resolveTemplate);
}

const I18nContext = createContext<I18nContextValue>();

export const I18nProvider: ParentComponent = (props) => {
  let auth: AuthContextValue | undefined;
  try {
    auth = useAuth();
  } catch {
    // Outside AuthProvider fallback
  }

  const [locale, setLocaleSignal] = createSignal<Locale>(
    detectLocale(untrack(() => auth?.user()?.email)),
  );

  let lastUserEmail: string | null | undefined = undefined;

  createEffect(
    () => auth?.user(),
    (user) => {
      if (user === undefined) return;
      const currentEmail = user?.email ?? null;
      if (currentEmail !== lastUserEmail) {
        lastUserEmail = currentEmail;
        if (
          user &&
          (user.locale === LOCALE.ENGLISH || user.locale === LOCALE.INDONESIAN)
        ) {
          setLocaleSignal(user.locale);
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(
              user.email
                ? `warehouse-ui-locale:${user.email}`
                : 'warehouse-ui-locale',
              user.locale,
            );
          }
        } else {
          setLocaleSignal(detectLocale(currentEmail));
        }
      }
    },
  );

  createEffect(
    () => locale(),
    (l) => {
      if (typeof document !== 'undefined') {
        document.documentElement.lang = l;
      }
    },
  );

  const setLocale = (l: Locale) => {
    setLocaleSignal(l);
    auth?.setUserLocale?.(l);
    const userEmail = auth?.user()?.email;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        userEmail ? `warehouse-ui-locale:${userEmail}` : 'warehouse-ui-locale',
        l,
      );
      localStorage.setItem('warehouse-ui-locale', l);
    }
    if (userEmail) {
      void apiSetUserLocale(l).catch(() => {});
    }
  };

  const t = createTranslator(() => dicts[locale()]);
  const intlLocale = createMemo(() =>
    locale() === LOCALE.INDONESIAN ? 'id-ID' : 'en-US',
  );

  const formatDate = (
    date: Date | string,
    options?: Intl.DateTimeFormatOptions,
  ): string => {
    const d = typeof date === 'string' ? new Date(date) : date;
    if (Number.isNaN(d.getTime())) return String(date);
    return d.toLocaleString(intlLocale(), options);
  };

  const formatRelativeTime = (date: Date, now: number): string => {
    const diffMs = Math.max(0, now - date.getTime());
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return t('sync.justNow');
    if (diffMins < 60) return t('sync.minAgo', { count: diffMins });
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return t('sync.hAgo', { count: diffHours });
    const diffDays = Math.floor(diffHours / 24);
    return t('sync.dAgo', { count: diffDays });
  };

  const value: I18nContextValue = {
    locale,
    setLocale,
    t,
    intlLocale,
    formatDate,
    formatRelativeTime,
  };

  return <I18nContext value={value}>{props.children}</I18nContext>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type { Locale, Dictionary, RawDictionary };
