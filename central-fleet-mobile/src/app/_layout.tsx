import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../features/auth/provider';
import { colors } from '../design/theme';

export default function RootLayout() {
  return <SafeAreaProvider><AuthProvider><StatusBar style="dark" /><Stack screenOptions={{
    headerTintColor: colors.deep, headerShadowVisible: false, contentStyle: { backgroundColor: colors.background },
  }}><Stack.Screen name="index" options={{ headerShown: false }} /><Stack.Screen name="login" options={{ headerShown: false }} /><Stack.Screen name="(workspace)" options={{ headerShown: false }} /></Stack></AuthProvider></SafeAreaProvider>;
}
