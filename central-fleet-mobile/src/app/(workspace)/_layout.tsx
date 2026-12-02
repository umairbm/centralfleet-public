import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { useAuth } from '../../features/auth/provider';
import { colors } from '../../design/theme';
export default function WorkspaceLayout() {
  const { session, ready } = useAuth();
  if (!ready) return <ActivityIndicator accessibilityLabel="Loading" />;
  if (!session) return <Redirect href="/login" />;
  return <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerTintColor: colors.deep, headerShadowVisible: false }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    <Stack.Screen name="loads/[id]" options={{ title: 'Load details' }} />
    <Stack.Screen name="loads/[id]/inspection" options={{ title: 'Stop report' }} />
  </Stack>;
}
