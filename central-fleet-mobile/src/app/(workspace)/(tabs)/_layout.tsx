import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
export default function TabLayout() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.brand, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: '#fff', borderTopColor: colors.border, height: 64 + insets.bottom, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8) }, tabBarLabelStyle: { fontSize: 12, lineHeight: 16 },
  }}>
    <Tabs.Screen name="overview" options={{ title: 'Overview', tabBarIcon: ({ focused, size }) => <Ionicons name="grid-outline" size={size} color={focused ? colors.brand : colors.muted} /> }} />
    <Tabs.Screen name="loads" options={{ title: 'My loads', href: session?.accountType === 'carrier' ? undefined : null, tabBarIcon: ({ focused, size }) => <Ionicons name="car-outline" size={size} color={focused ? colors.brand : colors.muted} /> }} />
    <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ focused, size }) => <Ionicons name="person-circle-outline" size={size} color={focused ? colors.brand : colors.muted} /> }} />
  </Tabs>;
}
