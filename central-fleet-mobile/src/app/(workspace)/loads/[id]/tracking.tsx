import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, ListRow, Notice, Pill, SectionHeader, styles } from '../../../../components/ui';
import { RouteMap } from '../../../../components/map/route-map';
import { validPoint, type MapPin } from '../../../../components/map/model';
import { colors } from '../../../../design/theme';
import { errorMessage, useAuth } from '../../../../features/auth/provider';
import { LIVE_REFRESH_MS, useCarrierWrite, useFeatures, useLiveTracking, useTrackingTags } from '../../../../features/carrier/queries';
import { ageLabel, batteryTone, DEFAULT_STANDARDS, minutesSince, trackingHealth } from '../../../../features/carrier/tracking';
import type { LatLng, TagReadiness, TrackingTag } from '../../../../api/carrier';

import { t } from '../../../../i18n';
const point = (lat: unknown, lng: unknown) => validPoint(Number(lat), Number(lng));
type Change = { enabled: true; tag_id?: string } | { enabled: false; remove_tag: boolean };

/**
 * Live position of one load. Requests run only while this screen is open, at most once a minute,
 * and only when Central Fleet has tracking switched on.
 */
export default function LoadTracking() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session, api } = useAuth(); const features = useFeatures();
  const live = useLiveTracking(id);
  const [picking, setPicking] = useState(false); const [stopping, setStopping] = useState(false);
  const change = useCarrierWrite<Change>({ run: (client, body) => client.write('PATCH', `/api/carriers/loads/${encodeURIComponent(id)}/live-tracking`, body),
    invalidate: [['live', id], ['tags'], ['load', id], ['map']],
    success: (_out, body) => body.enabled ? t('Tracking started.') : body.remove_tag ? t('Tracking stopped and the tag is back in your inventory.') : t('Tracking paused. The tag stays on this vehicle.') });

  if (!features.live_tracking) return <ScrollView contentContainerStyle={styles.page}>
    <Card><EmptyState icon="radio-outline" title={t('Live tracking is off')} message={t('Central Fleet has switched tracking off for carriers. Your loads work normally without it.')} /></Card>
  </ScrollView>;
  if (live.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (live.isError || !live.data) return <ScrollView contentContainerStyle={styles.page}><Notice error message={errorMessage(live.error)}>
    <Button compact variant="ghost" title={t('Try again')} onPress={() => void live.refetch()} /></Notice></ScrollView>;

  const data = live.data;
  const health = trackingHealth(data);
  const trail = data.trail.map(p => point(p.lat, p.lon)).filter((p): p is LatLng => Boolean(p));
  const vehicle = data.device ? point(data.device.lat, data.device.lon) : null;
  const pickup = point(data.order.pickup_lat, data.order.pickup_lng); const delivery = point(data.order.delivery_lat, data.order.delivery_lng);
  const pins: MapPin[] = [
    ...(pickup ? [{ id: 'pickup', kind: 'pickup' as const, ...pickup, title: data.order.pickup_city }] : []),
    ...(delivery ? [{ id: 'delivery', kind: 'delivery' as const, ...delivery, title: data.order.delivery_city }] : []),
    ...(vehicle ? [{ id: 'vehicle', kind: 'vehicle' as const, ...vehicle, title: t('Vehicle'), subtitle: ageLabel(minutesSince(data.device?.loc_time_iso)) }] : []),
  ];
  const canChange = ['dispatched', 'in_transit'].includes(data.order.status);
  const battery = data.device?.battery_percent ?? null;

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={live.isRefetching} onRefresh={() => void live.refetch()} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message={t('Demo tracking · Sample positions along the 401.')} />}
    <RouteMap testID="tracking-map" pins={pins} trail={trail} height={300}
      accessibilityLabel={vehicle ? t('Map: vehicle last seen {0}, between {1} and {2}', [ageLabel(minutesSince(data.device?.loc_time_iso)), data.order.pickup_city, data.order.delivery_city]) : t('Map of {0} to {1}', [data.order.pickup_city, data.order.delivery_city])} />
    <Notice tone={health.tone} title={health.title} message={health.message} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="time-outline" title={t('Last position')} subtitle={ageLabel(minutesSince(data.device?.loc_time_iso))} />
      <ListRow icon="battery-half-outline" title={t('Tag battery')} subtitle={battery === null ? t('Unknown') : `${battery}%`} right={battery !== null ? <Pill label={`${battery}%`} tone={batteryTone(battery)} /> : undefined} />
      <ListRow icon="pricetag-outline" title={t('Tag')} subtitle={data.tag ? `${data.tag.code}${data.tag.label ? ` · ${data.tag.label}` : ''}` : t('No tag on this vehicle')} />
    </Card>
    <AppText tone="caption">{t('Updates every {0} minute while this screen is open. Pull down to refresh now.', [Math.round(LIVE_REFRESH_MS / 60000)])}</AppText>

    {change.message && <Notice tone={change.demo ? 'info' : 'success'} message={change.message} />}
    {change.error && <Notice error message={change.error} />}
    {!canChange ? <Notice tone="neutral" message={t('Tracking can be changed only while the load is ready for pickup or in transit.')} />
      : data.active ? <View style={{ gap: 10 }}>
        <Button title={t('Pause tracking')} variant="secondary" icon="pause" busy={change.pending} onPress={() => void change.submit({ enabled: false, remove_tag: false })} />
        <Button title={t('Stop and remove tag')} variant="danger" icon="stop-circle-outline" disabled={change.pending} onPress={() => setStopping(true)} />
      </View>
      : data.tag ? <Button title={t('Resume tracking')} icon="play" busy={change.pending} onPress={() => void change.submit({ enabled: true })} />
      : picking ? <TagPicker busy={change.pending} onCancel={() => setPicking(false)} check={async tag => {
          if (session?.demo) return { ok: true, ready: (tag.last_battery_percent ?? 100) >= DEFAULT_STANDARDS.min_battery_percent, battery_percent: tag.last_battery_percent, min_battery_percent: DEFAULT_STANDARDS.min_battery_percent };
          return api!.get<TagReadiness>(`/api/carriers/tracking-tags/${encodeURIComponent(tag.id)}/ready-for-vehicle`);
        }} onStart={tag => void change.submit({ enabled: true, tag_id: tag.id }).then(() => setPicking(false))} />
      : <Button title={t('Start tracking')} icon="radio-outline" disabled={!data.configured} onPress={() => setPicking(true)} />}
    <ConfirmDialog visible={stopping} destructive busy={change.pending} title={t('Stop tracking?')} confirmLabel={t('Stop and remove tag')}
      message={t('The tag goes back to your inventory. Take it off the vehicle so you can use it on your next load.')}
      onCancel={() => setStopping(false)} onConfirm={() => void change.submit({ enabled: false, remove_tag: true }).then(() => setStopping(false))} />
  </ScrollView>;
}

/** Choose a tag from inventory; the battery and signal are checked with the tag service before starting. */
function TagPicker({ busy, check, onStart, onCancel }: { busy: boolean; check(tag: TrackingTag): Promise<TagReadiness>; onStart(tag: TrackingTag): void; onCancel(): void }) {
  const tags = useTrackingTags('with_carrier');
  const [chosen, setChosen] = useState<TrackingTag | null>(null);
  const [readiness, setReadiness] = useState<TagReadiness | null>(null); const [checking, setChecking] = useState(false); const [problem, setProblem] = useState<string | null>(null);
  const standards = tags.data?.standards ?? DEFAULT_STANDARDS;
  async function choose(tag: TrackingTag) {
    setChosen(tag); setReadiness(null); setProblem(null); setChecking(true);
    try { setReadiness(await check(tag)); } catch (error) { setProblem(errorMessage(error)); } finally { setChecking(false); }
  }
  const available = (tags.data?.tags ?? []).filter(tag => tag.status === 'with_carrier');
  return <Card style={{ gap: 10 }}>
    <SectionHeader title={t('Choose a tag')} />
    {tags.isPending ? <CardSkeleton /> : tags.isError ? <Notice error message={errorMessage(tags.error)} />
      : !available.length ? <EmptyState icon="pricetags-outline" title={t('No tags in your inventory')} message={t('Ask Central Fleet to send you tracking tags.')} />
      : available.map(tag => <ListRow key={tag.id} icon={chosen?.id === tag.id ? 'radio-button-on' : 'radio-button-off'} title={tag.code}
        subtitle={t('Battery {0}% · last seen {1}', [tag.last_battery_percent ?? '?', ageLabel(minutesSince(tag.last_loc_time))])} onPress={() => void choose(tag)}
        right={<Pill label={`${tag.last_battery_percent ?? '?'}%`} tone={batteryTone(tag.last_battery_percent, standards)} />} />)}
    {checking && <Notice tone="info" message={t('Checking the tag’s battery and signal…')} />}
    {problem && <Notice error message={problem} />}
    {readiness && (readiness.ready ? <Notice tone="success" message={readiness.battery_percent != null ? t('Ready · battery {0}%. Put it on the dashboard, then start.', [readiness.battery_percent]) : t('Ready. Put it on the dashboard, then start.')} />
      : <Notice tone="warning" message={readiness.error ?? t('Battery must be at least {0}%. Charge it or choose another tag.', [readiness.min_battery_percent])} />)}
    <Button title={t('Start tracking with this tag')} icon="play" busy={busy} disabled={!chosen || !readiness?.ready || checking} onPress={() => chosen && onStart(chosen)} />
    <Button title={t('Cancel')} variant="ghost" disabled={busy} onPress={onCancel} />
  </Card>;
}
