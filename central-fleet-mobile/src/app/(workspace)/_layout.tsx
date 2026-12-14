import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../../features/auth/provider';
import { colors, useTheme } from '../../design/theme';
import { t } from '../../i18n';
export default function WorkspaceLayout() {
  const { session, ready } = useAuth();
  // A colour change (More > App colours) redraws every signed-in screen in the new theme.
  const theme = useTheme();
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.brand} size="large" accessibilityLabel={t('Loading')} /></View>;
  if (!session) return <Redirect href="/login" />;
  return <Stack key={theme} screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.brand,
    headerTitleStyle: { fontWeight: '700', color: colors.ink }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    <Stack.Screen name="loads/[id]" options={{ title: t('Load details') }} />
    <Stack.Screen name="loads/[id]/inspection" options={{ title: t('Stop report') }} />
    <Stack.Screen name="loads/[id]/tracking" options={{ title: t('Live tracking') }} />
    <Stack.Screen name="loads/[id]/issue" options={{ title: t('Report a problem') }} />
    <Stack.Screen name="requests/[id]" options={{ title: t('Price request') }} />
    <Stack.Screen name="payments/index" options={{ title: t('Payments') }} />
    <Stack.Screen name="payments/[id]" options={{ title: t('Purchase order') }} />
    <Stack.Screen name="documents" options={{ title: t('Company documents') }} />
    <Stack.Screen name="rates/index" options={{ title: t('My rates') }} />
    <Stack.Screen name="rates/[routeId]" options={{ title: t('My price') }} />
    <Stack.Screen name="rates/add" options={{ title: t('Add a route') }} />
    <Stack.Screen name="find-vin" options={{ title: t('Find by VIN') }} />
    <Stack.Screen name="tracking-tags" options={{ title: t('Tracking tags') }} />
    <Stack.Screen name="profile" options={{ title: t('Company profile') }} />
    <Stack.Screen name="coverage" options={{ title: t('Coverage and equipment') }} />
    <Stack.Screen name="orders/[id]" options={{ title: t('Order') }} />
    <Stack.Screen name="quotes/[id]" options={{ title: t('Quote') }} />
    <Stack.Screen name="orders/[id]/messages" options={{ title: t('Messages') }} />
    <Stack.Screen name="orders/[id]/change" options={{ title: t('Change or cancel') }} />
    <Stack.Screen name="orders/[id]/tracking" options={{ title: t('Where is my vehicle') }} />
    <Stack.Screen name="addresses" options={{ title: t('Saved addresses') }} />
    <Stack.Screen name="balance" options={{ title: t('Pay by card') }} />
    <Stack.Screen name="invoices/index" options={{ title: t('Invoices') }} />
    <Stack.Screen name="invoices/[id]" options={{ title: t('Invoice') }} />
    <Stack.Screen name="book" options={{ title: t('Request transport') }} />
    <Stack.Screen name="my-profile" options={{ title: t('My profile') }} />
    <Stack.Screen name="settings" options={{ title: t('Settings') }} />
    <Stack.Screen name="estimator" options={{ title: t('Get an estimate') }} />
    <Stack.Screen name="board/[id]" options={{ title: t('Order') }} />
    <Stack.Screen name="staff-carriers/[id]" options={{ title: t('Carrier') }} />
    <Stack.Screen name="staff-carriers/new" options={{ title: t('New carrier') }} />
    <Stack.Screen name="staff-customers/index" options={{ title: t('Customers') }} />
    <Stack.Screen name="staff-customers/[id]" options={{ title: t('Customer') }} />
    <Stack.Screen name="staff-customers/new" options={{ title: t('New customer') }} />
    <Stack.Screen name="staff-exceptions" options={{ title: t('Exceptions') }} />
    <Stack.Screen name="staff-notifications" options={{ title: t('Notifications') }} />
    <Stack.Screen name="staff-messages/index" options={{ title: t('Text messages') }} />
    <Stack.Screen name="staff-messages/[id]" options={{ title: t('Conversation') }} />
  </Stack>;
}
