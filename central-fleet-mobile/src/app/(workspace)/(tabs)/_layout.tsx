import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';

type Icon = ComponentProps<typeof Ionicons>['name'];
function icon(on: Icon, off: Icon) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Ionicons name={focused ? on : off} size={24} color={focused ? colors.deep : colors.subtle} />;
  };
}

/** Carrier: Today, Loads, Map, Requests, More. Customer: Today, Orders, Quotes, More. Staff: Today, Orders (board), Carriers, More. */
export default function TabLayout() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const carrierOnly = session?.accountType === 'carrier' ? undefined : null;
  const customerOnly = session?.accountType === 'customer' ? undefined : null;
  // Staff tabs need a live staff session (the demo is a carrier workspace). The server checks every permission.
  const staffOnly = session?.accountType === 'admin' && !session.demo ? undefined : null;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.deep, tabBarInactiveTintColor: colors.subtle,
    // Item = 5px padding + 24px icon + 16px label + 5px padding. Earlier fixed heights left ~6px for labels, clipping them.
    tabBarStyle: { backgroundColor: '#fff', borderTopColor: colors.border, height: 62 + insets.bottom, paddingTop: 4, paddingBottom: 4 + insets.bottom },
    tabBarLabelStyle: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  }}>
    <Tabs.Screen name="overview" options={{ title: 'Today', tabBarIcon: icon('today', 'today-outline') }} />
    <Tabs.Screen name="loads" options={{ title: 'Loads', href: carrierOnly, tabBarIcon: icon('car', 'car-outline') }} />
    {/* The map mounts only when opened (lazy tabs), so map tiles never load in the background. */}
    <Tabs.Screen name="map" options={{ title: 'Map', href: carrierOnly, tabBarIcon: icon('map', 'map-outline') }} />
    <Tabs.Screen name="requests" options={{ title: 'Requests', href: carrierOnly, tabBarIcon: icon('pricetag', 'pricetag-outline') }} />
    <Tabs.Screen name="orders" options={{ title: 'Orders', href: customerOnly, tabBarIcon: icon('car', 'car-outline') }} />
    <Tabs.Screen name="quotes" options={{ title: 'Quotes', href: customerOnly, tabBarIcon: icon('pricetag', 'pricetag-outline') }} />
    <Tabs.Screen name="board" options={{ title: 'Orders', href: staffOnly, tabBarIcon: icon('clipboard', 'clipboard-outline') }} />
    <Tabs.Screen name="carriers" options={{ title: 'Carriers', href: staffOnly, tabBarIcon: icon('people', 'people-outline') }} />
    <Tabs.Screen name="account" options={{ title: 'More', tabBarIcon: icon('menu', 'menu-outline') }} />
  </Tabs>;
}
