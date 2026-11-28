import { useSyncExternalStore } from 'react';
import { en, type TranslationDict, type TranslationKey } from './en';
import { vi } from './vi';

export type SupportedLocale = 'en' | 'vi';

export const LOCALE_OPTIONS: ReadonlyArray<{
  id: SupportedLocale;
  label: string;
  nativeLabel: string;
}> = [
  { id: 'en', label: 'English', nativeLabel: 'English' },
  { id: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
];

const DICTIONARIES: Record<SupportedLocale, TranslationDict> = { en, vi };
const STORAGE_KEY = 'chess-analysis:locale';
const listeners = new Set<() => void>();

function readInitialLocale(): SupportedLocale {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && stored in DICTIONARIES) {
        return stored as SupportedLocale;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

let currentLocale: SupportedLocale = readInitialLocale();

/** Return the active UI locale. */
export function getLocale(): SupportedLocale {
  return currentLocale;
}

/** Switch the active locale, persist it to localStorage, and notify React subscribers. */
export function setLocale(locale: SupportedLocale): void {
  if (!(locale in DICTIONARIES) || locale === currentLocale) return;
  currentLocale = locale;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, locale);
    }
  } catch {
    // Ignore storage errors
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Translate a key with optional `{name}` variable interpolation. */
export function translate(
  key: TranslationKey,
  vars?: Record<string, string | number>,
  locale: SupportedLocale = currentLocale
): string {
  const dict = DICTIONARIES[locale] ?? en;
  let text = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

/** React hook subscribing to locale changes and returning `{ t, locale, setLocale }`. */
export function useTranslation() {
  const locale = useSyncExternalStore(subscribe, getLocale, getLocale);
  return {
    locale,
    setLocale,
    t: (key: TranslationKey, vars?: Record<string, string | number>) =>
      translate(key, vars, locale),
  };
}

export type { TranslationKey };
