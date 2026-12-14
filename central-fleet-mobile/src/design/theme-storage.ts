import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_THEME, isThemeName, setTheme, theme, type ThemeName } from './theme';

const KEY = 'centralfleet.theme.v1';

/** The saved colour theme, else Graphite. Not a secret: the OS store is used only because it is already here. */
export async function loadTheme(): Promise<ThemeName> {
  let saved: string | null = null;
  try {
    saved = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
  } catch { saved = null; }
  setTheme(isThemeName(saved) ? saved : DEFAULT_THEME);
  return theme();
}

/** Switch and remember. The whole app redraws in the new colours. */
export async function chooseTheme(next: ThemeName) {
  setTheme(next);
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, next);
    else await SecureStore.setItemAsync(KEY, next);
  } catch { /* Not remembered; this session still uses it. */ }
  return theme();
}
