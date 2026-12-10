import { RefreshControl, ScrollView } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ListRow, Notice, styles } from '../../../../components/ui';
import { RouteMap } from '../../../../components/map/route-map';
import { validPoint, type MapPin } from '../../../../components/map/model';
import { colors } from '../../../../design/theme';
import { errorMessage, useAuth } from '../../../../features/auth/provider';
import { STAFF_TRACKING_REFRESH_MS, useStaffOrderTracking } from '../../../../features/staff/queries';
import { ageLabel, customerTrackingHealth, minutesSince } from '../../../../features/carrier/tracking';
import type { LatLng } from '../../../../api/carrier';
import { formatDateTime } from '../../../../lib/format';

import { t } from '../../../../i18n';
const point = (lat: unknown, lng: unknown) => validPoint(Number(lat), Number(lng));

/**
 * Where the vehicle is (web: live tracking panel on the order page): tracker position, trail and tag.
 * Read-only; requests run only while this screen is open, at most once a minute.
 */
export default function StaffOrderTracking() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth(); const live = useStaffOrderTracking(id);
  if (live.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Live tracking') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (live.isError || !live.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Live tracking') }} />
    <Notice error message={errorMessage(live.error)}><Button compact variant="ghost" title={t('Try again')} onPress={() => void live.refetch()} /></Notice></ScrollView>;

  const data = live.data; const health = customerTrackingHealth(data);
  const trail = data.trail.map(p => point(p.lat, p.lon)).filter((p): p is LatLng => Boolean(p));
  const vehicle = data.active && data.device ? point(data.device.lat, data.device.lon) : null;
  const age = ageLabel(minutesSince(data.device?.loc_time_iso));
  const pickup = point(data.order.pickup_lat, data.order.pickup_lng); const delivery = point(data.order.delivery_lat, data.order.delivery_lng);
  const pins: MapPin[] = [
    ...(pickup ? [{ id: 'pickup', kind: 'pickup' as const, ...pickup, title: data.order.pickup_city }] : []),
    ...(delivery ? [{ id: 'delivery', kind: 'delivery' as const, ...delivery, title: data.order.delivery_city }] : []),
    ...(vehicle ? [{ id: 'vehicle', kind: 'vehicle' as const, ...vehicle, title: t('Vehicle'), subtitle: age }] : []),
  ];
  const battery = data.device?.battery_percent;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={live.isRefetching} onRefresh={() => void live.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: t('Live tracking · {0}', [id]) }} />
    {session?.demo && <Notice tone="info" message={t('Demo tracking · Sample positions.')} />}
    <RouteMap testID="staff-tracking-map" pins={pins} trail={trail} height={320}
      accessibilityLabel={vehicle ? t('Map: vehicle, last position {0}, between {1} and {2}', [age, data.order.pickup_city, data.order.delivery_city]) : t('Map of {0} to {1}', [data.order.pickup_city, data.order.delivery_city])} />
    <Notice tone={health.tone} title={health.title} message={health.message} />
    {data.error && <Notice tone="warning" message={data.error} />}
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {vehicle && <ListRow icon="time-outline" title={t('Last position')} subtitle={age} />}
      {data.tag && <ListRow icon="hardware-chip-outline" title={t('Tracker {0}', [data.tag.code])}
        subtitle={[data.tag.label, data.tag.attached_at ? t('Attached {0}', [formatDateTime(data.tag.attached_at)]) : null].filter(Boolean).join(' · ') || undefined} />}
      {battery != null && <ListRow icon="battery-half-outline" title={t('Tracker battery')} subtitle={`${battery}%`} />}
      {!data.tag && <ListRow icon="hardware-chip-outline" title={t('No tracker on this order')} subtitle={t('Trackers are attached and managed on the web admin.')} />}
    </Card>
    <AppText tone="caption">{t('Updates every {0} minute while this screen is open. Pull down to refresh now.', [Math.round(STAFF_TRACKING_REFRESH_MS / 60000)])}</AppText>
  </ScrollView>;
}
