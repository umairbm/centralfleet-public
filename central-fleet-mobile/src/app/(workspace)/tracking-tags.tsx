import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, SectionHeader, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useCarrierWrite, useFeatures, useTagAlerts, useTrackingTags } from '../../features/carrier/queries';
import { ageLabel, batteryTone, minutesSince } from '../../features/carrier/tracking';
import { timeAgo } from '../../lib/format';

import { t } from '../../i18n';
/** The carrier's tracking tags: what is free, what is on a vehicle, and open battery alerts. */
export default function TrackingTags() {
  const { session } = useAuth(); const features = useFeatures();
  const tags = useTrackingTags('all'); const alerts = useTagAlerts();
  const ack = useCarrierWrite<number[]>({ run: (api, ids) => api.write('PATCH', '/api/carriers/tracking-tag-alerts', { ids }), invalidate: [['tag-alerts']], success: t('Alert dismissed.') });
  if (!features.live_tracking) return <ScrollView contentContainerStyle={styles.page}>
    <Card><EmptyState icon="radio-outline" title={t('Live tracking is off')} message={t('Central Fleet has switched tracking off for carriers.')} /></Card></ScrollView>;
  const standards = tags.data?.standards;
  const counts = tags.data?.counts;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={tags.isRefetching} onRefresh={() => { void tags.refetch(); void alerts.refetch(); }} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message={t('Demo tags · Sample devices only.')} />}
    <View style={[styles.row, { gap: 10 }]}>
      {([[t('All'), counts?.all], [t('Available'), counts?.available], [t('On a load'), counts?.on_order]] as const).map(([label, n]) =>
        <Card key={label} style={{ flex: 1, gap: 2, padding: 14 }}><AppText tone="title">{n ?? '—'}</AppText><AppText tone="caption">{label}</AppText></Card>)}
    </View>
    {ack.message && <Notice tone={ack.demo ? 'info' : 'success'} message={ack.message} />}
    {ack.error && <Notice error message={ack.error} />}
    {(alerts.data?.length ?? 0) > 0 && <><SectionHeader title={t('Alerts')} />
      {alerts.data!.map(alert => <Notice key={alert.id} tone="warning" title={`${alert.tag_code} · ${timeAgo(alert.created_at)}`} message={alert.message}>
        <Button compact variant="ghost" title={t('Dismiss')} disabled={ack.pending} onPress={() => void ack.submit([alert.id])} />
      </Notice>)}</>}
    <SectionHeader title={t('Your tags')} />
    {tags.isPending ? <CardSkeleton /> : tags.isError ? <Notice error message={errorMessage(tags.error)} />
      : !tags.data?.tags.length ? <Card><EmptyState icon="pricetags-outline" title={t('No tags yet')} message={t('Central Fleet assigns tags to carriers who track loads.')} /></Card>
      : <Card style={{ gap: 0, paddingVertical: 6 }}>{tags.data.tags.map(tag => <ListRow key={tag.id} icon={tag.order ? 'car-outline' : 'pricetag-outline'}
        title={tag.code} subtitle={tag.order ? t('On {0} · {1} → {2}', [tag.order.id, tag.order.pickup_city, tag.order.delivery_city]) : t('In your inventory · last seen {0}', [ageLabel(minutesSince(tag.last_loc_time))])}
        right={<Pill label={tag.last_battery_percent == null ? '?' : `${tag.last_battery_percent}%`} tone={batteryTone(tag.last_battery_percent, standards)} />}
        onPress={tag.order ? () => router.push({ pathname: '/(workspace)/loads/[id]/tracking', params: { id: tag.order!.id } }) : undefined} />)}</Card>}
    {standards && <AppText tone="caption">{t('A tag needs at least {0}% battery to go on a vehicle, and should report at least every {1} hours.', [standards.min_battery_percent, Math.round(standards.max_ping_age_minutes / 60)])}</AppText>}
  </ScrollView>;
}
