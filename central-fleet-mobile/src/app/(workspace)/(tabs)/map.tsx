import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, ScreenHeader, Segmented, StatusPill, styles } from '../../../components/ui';
import { RouteMap } from '../../../components/map/route-map';
import { validPoint, type MapLink, type MapPin } from '../../../components/map/model';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useFleetMap } from '../../../features/carrier/queries';
import type { MapLoad } from '../../../api/carrier';
import { formatDay, place, vehicleTitle } from '../../../lib/format';

type View_ = 'all' | 'pickup' | 'transit';
const nextStop = (load: MapLoad) => load.status === 'in_transit'
  ? { kind: 'delivery' as const, point: validPoint(load.delivery_lat, load.delivery_lng), city: place(load.delivery_city, load.delivery_province), day: load.estimated_delivery_date }
  : { kind: 'pickup' as const, point: validPoint(load.pickup_lat, load.pickup_lng), city: place(load.pickup_city, load.pickup_province), day: load.estimated_pickup_date };

/** Where today's work is: each active load's next stop, with a dashed line to the other end. Saved coordinates only. */
export default function FleetMap() {
  const { session } = useAuth(); const map = useFleetMap();
  const [view, setView] = useState<View_>('all');
  const loads = (map.data?.loads ?? []).filter(load => view === 'all' || (view === 'transit' ? load.status === 'in_transit' : load.status !== 'in_transit'));
  const pins: MapPin[] = []; const links: MapLink[] = []; const unplaced: MapLoad[] = [];
  for (const load of loads) {
    const stop = nextStop(load);
    if (!stop.point) { unplaced.push(load); continue; }
    pins.push({ id: load.id, kind: stop.kind, ...stop.point, title: `${load.id} · ${stop.city}`, subtitle: `${stop.kind === 'pickup' ? 'Pickup' : 'Delivery'} ${formatDay(stop.day)} · tap to open` });
    const other = stop.kind === 'pickup' ? validPoint(load.delivery_lat, load.delivery_lng) : validPoint(load.pickup_lat, load.pickup_lng);
    if (other) links.push({ id: load.id + '-link', from: stop.point, to: other });
  }
  const open = (id: string) => router.push({ pathname: '/(workspace)/loads/[id]', params: { id } });

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={map.isRefetching} onRefresh={() => void map.refetch()} tintColor={colors.brand} />}>
      <ScreenHeader eyebrow="Your active loads" title="Map" subtitle="Each pin is a load's next stop." />
      {session?.demo && <Notice tone="info" message="Demo map · Sample city locations only." />}
      <Segmented<View_> label="Show" value={view} onChange={setView} options={[{ value: 'all', label: 'All active' }, { value: 'pickup', label: 'To pick up' }, { value: 'transit', label: 'In transit' }]} />
      {map.isPending ? <CardSkeleton /> : map.isError ? <Notice error message={errorMessage(map.error)} /> : <>
        <RouteMap testID="fleet-map" pins={pins} links={links} height={340} labels={false} onPinPress={pin => open(pin.id)}
          accessibilityLabel={`Map of ${pins.length} load${pins.length === 1 ? '' : 's'}. The list below has the same loads.`} />
        <View style={[styles.row, { gap: 12, flexWrap: 'wrap' }]}>
          <Pill label="Pickup" tone="info" icon="ellipse" /><Pill label="Delivery" tone="success" icon="ellipse" />
          {map.data?.truncated && <Pill label="Showing the first 100" tone="warning" />}
        </View>
        {loads.length === 0 ? <Card><EmptyState icon="map-outline" title="Nothing on the road" message="Active loads appear here once they are assigned to you." /></Card>
          : <Card style={{ gap: 0, paddingVertical: 6 }}>
            {loads.map(load => { const stop = nextStop(load);
              return <ListRow key={load.id} icon={stop.kind === 'pickup' ? 'arrow-up-circle-outline' : 'flag-outline'} title={`${vehicleTitle(load)} · ${load.id}`}
                subtitle={`${stop.kind === 'pickup' ? 'Pick up in' : 'Deliver to'} ${stop.city} · ${formatDay(stop.day)}${stop.point ? '' : ' · no saved location'}`}
                right={<StatusPill status={load.status} />} onPress={() => open(load.id)} />; })}
          </Card>}
        {unplaced.length > 0 && <AppText tone="caption">{unplaced.length} load{unplaced.length === 1 ? ' has' : 's have'} no saved location yet, so {unplaced.length === 1 ? 'it is' : 'they are'} listed but not pinned.</AppText>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
