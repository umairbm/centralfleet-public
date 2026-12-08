import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../../features/auth/provider';
import { colors } from '../../design/theme';
export default function WorkspaceLayout() {
  const { session, ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.brand} size="large" accessibilityLabel="Loading" /></View>;
  if (!session) return <Redirect href="/login" />;
  return <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.deep,
    headerTitleStyle: { fontWeight: '700', color: colors.ink }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    <Stack.Screen name="loads/[id]" options={{ title: 'Load details' }} />
    <Stack.Screen name="loads/[id]/inspection" options={{ title: 'Stop report' }} />
    <Stack.Screen name="loads/[id]/tracking" options={{ title: 'Live tracking' }} />
    <Stack.Screen name="loads/[id]/issue" options={{ title: 'Report a problem' }} />
    <Stack.Screen name="requests/[id]" options={{ title: 'Price request' }} />
    <Stack.Screen name="payments/index" options={{ title: 'Payments' }} />
    <Stack.Screen name="payments/[id]" options={{ title: 'Purchase order' }} />
    <Stack.Screen name="documents" options={{ title: 'Company documents' }} />
    <Stack.Screen name="rates/index" options={{ title: 'My rates' }} />
    <Stack.Screen name="rates/[routeId]" options={{ title: 'My price' }} />
    <Stack.Screen name="rates/add" options={{ title: 'Add a route' }} />
    <Stack.Screen name="find-vin" options={{ title: 'Find by VIN' }} />
    <Stack.Screen name="tracking-tags" options={{ title: 'Tracking tags' }} />
    <Stack.Screen name="profile" options={{ title: 'Company profile' }} />
    <Stack.Screen name="coverage" options={{ title: 'Coverage and equipment' }} />
    <Stack.Screen name="orders/[id]" options={{ title: 'Order' }} />
    <Stack.Screen name="quotes/[id]" options={{ title: 'Quote' }} />
    <Stack.Screen name="orders/[id]/messages" options={{ title: 'Messages' }} />
    <Stack.Screen name="orders/[id]/change" options={{ title: 'Change or cancel' }} />
    <Stack.Screen name="orders/[id]/tracking" options={{ title: 'Where is my vehicle' }} />
    <Stack.Screen name="addresses" options={{ title: 'Saved addresses' }} />
    <Stack.Screen name="balance" options={{ title: 'Pay by card' }} />
    <Stack.Screen name="invoices/index" options={{ title: 'Invoices' }} />
    <Stack.Screen name="invoices/[id]" options={{ title: 'Invoice' }} />
    <Stack.Screen name="book" options={{ title: 'Request transport' }} />
    <Stack.Screen name="my-profile" options={{ title: 'My profile' }} />
    <Stack.Screen name="board/[id]" options={{ title: 'Order' }} />
    <Stack.Screen name="staff-carriers/[id]" options={{ title: 'Carrier' }} />
  </Stack>;
}
