import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../features/auth/provider';
import { colors, useTheme } from '../design/theme';
import { loadTheme } from '../design/theme-storage';
import { useLanguage } from '../i18n';
import { loadLanguage } from '../i18n/storage';

export default function RootLayout() {
  // The navigation is keyed by the language: switching re-mounts every screen in the new language,
  // while the sign-in (AuthProvider, above it) stays.
  const language = useLanguage();
  // Re-render on a colour change so the stack's header and background follow (screens redraw themselves).
  useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => { void Promise.all([loadLanguage(), loadTheme()]).finally(() => setReady(true)); }, []);
  return <SafeAreaProvider><AuthProvider><StatusBar style="dark" />{ready && <Stack key={language} screenOptions={{
    headerTintColor: colors.brand, headerShadowVisible: false, contentStyle: { backgroundColor: colors.background },
  }}><Stack.Screen name="index" options={{ headerShown: false }} /><Stack.Screen name="login" options={{ headerShown: false }} /><Stack.Screen name="(workspace)" options={{ headerShown: false }} /></Stack>}</AuthProvider></SafeAreaProvider>;
}
