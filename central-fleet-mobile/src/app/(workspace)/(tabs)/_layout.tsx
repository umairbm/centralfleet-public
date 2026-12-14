import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useStaffMe } from '../../../features/staff/queries';
import { QUOTES_VIEW } from '../../../api/staff-quotes';

import { language, t } from '../../../i18n';
type Icon = ComponentProps<typeof Ionicons>['name'];
function icon(on: Icon, off: Icon) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Ionicons name={focused ? on : off} size={24} color={focused ? colors.brand : colors.subtle} />;
  };
}

/** Carrier: Today, Loads, Map, Requests, More. Customer: Today, Orders, Quotes, More. Staff: Today, Orders (board), Quotes (with "View quotes"), Carriers, More. */
export default function TabLayout() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const carrierOnly = session?.accountType === 'carrier' ? undefined : null;
  const customerOnly = session?.accountType === 'customer' ? undefined : null;
  // Staff tabs: a staff session or the staff demo. The server checks every permission.
  const staffOnly = session?.accountType === 'admin' ? undefined : null;
  // Quotes is a main item on the web admin too; shown once the staff profile says the person may view quotes.
  const staffMe = useStaffMe();
  const staffQuotes = session?.accountType === 'admin' && staffMe.data?.permissions.includes(QUOTES_VIEW) ? undefined : null;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.brand, tabBarInactiveTintColor: colors.subtle,
    // Item = 5px padding + 24px icon + 16px label + 5px padding. Earlier fixed heights left ~6px for labels, clipping them.
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 62 + insets.bottom, paddingTop: 4, paddingBottom: 4 + insets.bottom, boxShadow: '0 -4px 16px rgba(14, 23, 38, 0.05)' },
    // French tab names are longer (Chargements, Soumissions): one point smaller so they fit five across.
    tabBarLabelStyle: { fontSize: language() === 'fr' ? 11 : 12, lineHeight: 16, fontWeight: '600' },
  }}>
    <Tabs.Screen name="overview" options={{ title: t('Today'), tabBarIcon: icon('today', 'today-outline') }} />
    <Tabs.Screen name="loads" options={{ title: t('Loads'), href: carrierOnly, tabBarIcon: icon('car', 'car-outline') }} />
    {/* The map mounts only when opened (lazy tabs), so map tiles never load in the background. */}
    <Tabs.Screen name="map" options={{ title: t('Map'), href: carrierOnly, tabBarIcon: icon('map', 'map-outline') }} />
    <Tabs.Screen name="requests" options={{ title: t('Requests'), href: carrierOnly, tabBarIcon: icon('pricetag', 'pricetag-outline') }} />
    <Tabs.Screen name="orders" options={{ title: t('Orders'), href: customerOnly, tabBarIcon: icon('car', 'car-outline') }} />
    <Tabs.Screen name="quotes" options={{ title: t('Quotes'), href: customerOnly, tabBarIcon: icon('pricetag', 'pricetag-outline') }} />
    <Tabs.Screen name="board" options={{ title: t('Orders'), href: staffOnly, tabBarIcon: icon('clipboard', 'clipboard-outline') }} />
    <Tabs.Screen name="staff-quotes" options={{ title: t('Quotes'), href: staffQuotes, tabBarIcon: icon('pricetags', 'pricetags-outline') }} />
    <Tabs.Screen name="carriers" options={{ title: t('Carriers'), href: staffOnly, tabBarIcon: icon('people', 'people-outline') }} />
    <Tabs.Screen name="account" options={{ title: t('More'), tabBarIcon: icon('menu', 'menu-outline') }} />
  </Tabs>;
}
