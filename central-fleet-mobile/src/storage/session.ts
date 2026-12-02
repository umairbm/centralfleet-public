import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { SavedSession } from '../api/contracts';

const key = 'centralfleet.session.v1';
// Browser preview deliberately keeps credentials in memory; native uses the OS vault.
let previewSession: SavedSession | null = null;
export const sessionStorage = {
  async read(): Promise<SavedSession | null> {
    if (Platform.OS === 'web') return previewSession;
    const value = await SecureStore.getItemAsync(key);
    if (!value) return null;
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed.refreshToken === 'string' && ['carrier', 'customer', 'admin'].includes(parsed.accountType)) return parsed;
    } catch { /* Remove invalid stored state rather than using it. */ }
    await SecureStore.deleteItemAsync(key);
    return null;
  },
  async write(value: SavedSession) {
    if (Platform.OS === 'web') { previewSession = value; return; }
    await SecureStore.setItemAsync(key, JSON.stringify(value), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async clear() {
    previewSession = null;
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(key);
  },
};
