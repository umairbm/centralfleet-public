import { RefreshControl, ScrollView } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ListRow, Notice, styles } from '../../../../components/ui';
import { RouteMap } from '../../../../components/map/route-map';
import { validPoint, type MapPin } from '../../../../components/map/model';
import { colors } from '../../../../design/theme';
import { errorMessage, useAuth } from '../../../../features/auth/provider';
import { CUSTOMER_TRACKING_REFRESH_MS, useOrderTracking } from '../../../../features/customer/queries';
import { ageLabel, customerTrackingHealth, minutesSince } from '../../../../features/carrier/tracking';
import type { LatLng } from '../../../../api/carrier';

const point = (lat: unknown, lng: unknown) => validPoint(Number(lat), Number(lng));

/**
 * Where the customer's vehicle is (the web portal's order tracking map). Read-only; requests run only while
 * this screen is open, at most once a minute.
 */
export default function OrderTracking() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth(); const live = useOrderTracking(id);
  if (live.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Where is my vehicle' }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (live.isError || !live.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Where is my vehicle' }} />
    <Notice error message={errorMessage(live.error)}><Button compact variant="ghost" title="Try again" onPress={() => void live.refetch()} /></Notice></ScrollView>;

  const data = live.data; const health = customerTrackingHealth(data);
  const trail = data.trail.map(p => point(p.lat, p.lon)).filter((p): p is LatLng => Boolean(p));
  const vehicle = data.active && data.device ? point(data.device.lat, data.device.lon) : null;
  const age = ageLabel(minutesSince(data.device?.loc_time_iso));
  const pickup = point(data.order.pickup_lat, data.order.pickup_lng); const delivery = point(data.order.delivery_lat, data.order.delivery_lng);
  const pins: MapPin[] = [
    ...(pickup ? [{ id: 'pickup', kind: 'pickup' as const, ...pickup, title: data.order.pickup_city }] : []),
    ...(delivery ? [{ id: 'delivery', kind: 'delivery' as const, ...delivery, title: data.order.delivery_city }] : []),
    ...(vehicle ? [{ id: 'vehicle', kind: 'vehicle' as const, ...vehicle, title: 'Your vehicle', subtitle: age }] : []),
  ];
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={live.isRefetching} onRefresh={() => void live.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: 'Where is my vehicle' }} />
    {session?.demo && <Notice tone="info" message="Demo tracking · Sample positions." />}
    <RouteMap testID="customer-tracking-map" pins={pins} trail={trail} height={300}
      accessibilityLabel={vehicle ? `Map: your vehicle, last position ${age}, between ${data.order.pickup_city} and ${data.order.delivery_city}` : `Map of ${data.order.pickup_city} to ${data.order.delivery_city}`} />
    <Notice tone={health.tone} title={health.title} message={health.message} />
    {vehicle && <Card style={{ gap: 0, paddingVertical: 6 }}><ListRow icon="time-outline" title="Last position" subtitle={age} /></Card>}
    <AppText tone="caption">Updates every {Math.round(CUSTOMER_TRACKING_REFRESH_MS / 60000)} minute while this screen is open. Pull down to refresh now.</AppText>
  </ScrollView>;
}
