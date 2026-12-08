// App language: English (default) or Canadian French. The English text is the key, so the code stays
// readable and anything not yet translated falls back to English. French wording follows the web
// (customer portal dictionaries and the French emails) so the app and the website say the same thing.
//
//   t('Sign in')                          -> 'Se connecter'
//   t('Showing {0} of {1}', [shown, all]) -> placeholders by position
//   tn(count, '{0} load', '{0} loads')    -> French uses the singular for 0 and 1
//
// The language is a module value, not React state: the root layout re-mounts the navigation when it
// changes (useLanguage), so every screen and every helper (dates, money, labels) reads the new value.
import { useSyncExternalStore } from 'react';
import { fr } from './fr';

export type Language = 'en' | 'fr';
export const LANGUAGES: { value: Language; label: string }[] = [{ value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }];

let current: Language = 'en';
const listeners = new Set<() => void>();

export const language = () => current;
/** Locale for dates and money: Canadian English or Canadian French. */
export const locale = () => (current === 'fr' ? 'fr-CA' : 'en-CA');

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}
export function useLanguage(): Language {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, language, language);
}

/** The phone's own language, when it is French; otherwise English. */
export function deviceLanguage(): Language {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    return tag.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  } catch { return 'en'; }
}

type Vars = readonly (string | number | null | undefined)[] | Record<string, string | number | null | undefined>;
function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = Array.isArray(vars) ? vars[Number(name)] : (vars as Record<string, unknown>)[name];
    return value === undefined || value === null ? match : String(value);
  });
}

/** Translate English text (the key). Unknown text is returned as it is. */
export function t(text: string, vars?: Vars): string {
  return fill(current === 'fr' ? fr[text] ?? text : text, vars);
}
/** Count-dependent text. {0} is the count. French: 0 and 1 take the singular. */
export function tn(count: number, one: string, other: string, vars?: readonly (string | number | null | undefined)[]): string {
  const singular = current === 'fr' ? Math.abs(count) < 2 : count === 1;
  return t(singular ? one : other, [count, ...(vars ?? [])]);
}
/**
 * The same English word that needs a different French word in one place: tc('trailer', 'Open') looks up
 * 'trailer|Open' first, then 'Open'. English always shows the plain text.
 */
export function tc(context: string, text: string, vars?: Vars): string {
  return current === 'fr' && fr[`${context}|${text}`] !== undefined ? fill(fr[`${context}|${text}`], vars) : t(text, vars);
}
/** Translate a value that may be empty (labels from data). */
export const tMaybe = (text: string | null | undefined) => (text ? t(text) : text ?? '');
/**
 * A fixed table of English labels (status words, vehicle types) that reads in the current language:
 * map[key] returns the translation at the moment it is read, so tables built once at start-up follow
 * a language switch. Keys, Object.keys and missing keys behave as on the plain object.
 */
export function labels<T extends Record<string, string>>(map: T, context?: string): T {
  return new Proxy(map, {
    get: (target, key, receiver) => {
      const value = Reflect.get(target, key, receiver);
      if (typeof key !== 'string' || typeof value !== 'string') return value;
      return context ? tc(context, value) : t(value);
    },
  });
}
