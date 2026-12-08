import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { deviceLanguage, language, setLanguage, type Language } from './index';

const KEY = 'centralfleet.language.v1';
const valid = (value: unknown): value is Language => value === 'en' || value === 'fr';

/** The saved choice, else the phone's language. Not a secret: the OS store is used only because it is already here. */
export async function loadLanguage(): Promise<Language> {
  let saved: string | null = null;
  try {
    saved = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
  } catch { saved = null; }
  const next = valid(saved) ? saved : deviceLanguage();
  setLanguage(next);
  return next;
}

/** Switch and remember. The whole app redraws in the new language. */
export async function chooseLanguage(next: Language) {
  setLanguage(next);
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, next);
    else await SecureStore.setItemAsync(KEY, next);
  } catch { /* Not remembered; this session still uses it. */ }
  return language();
}
