import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { FilterChips } from '../../features/customer/components';
import { useIsOnline } from '../../features/loads/queries';
import { useExceptionsCentre, useExceptionTypes } from '../../features/staff/queries';
import { exceptionTypeLabel, SEVERITY_LABEL, severityTone, words } from '../../api/staff';
import {
  entityCounts, EXCEPTION_FILTERS, exceptionEntity, sortExceptions, type CentreException, type ExceptionEntity, type ExceptionFilter,
} from '../../api/staff-inbox';
import { timeAgo } from '../../lib/format';

import { t, tn } from '../../i18n';
/**
 * Exceptions centre (web /admin/exceptions): every exception with the web's tabs (open, critical, resolved, all) and its
 * orders / carriers / routes split, most urgent first. Tapping one opens its order, where it is resolved (existing flow).
 */
export default function StaffExceptions() {
  const online = useIsOnline();
  const [filter, setFilter] = useState<ExceptionFilter>('open'); const [entity, setEntity] = useState<ExceptionEntity>('all');
  const centre = useExceptionsCentre(filter); const types = useExceptionTypes().data?.options;
  const all = centre.data?.exceptions ?? []; const counts = centre.data?.counts; const split = entityCounts(all);
  const list = sortExceptions(all.filter(item => entity === 'all' || exceptionEntity(item) === entity));
  const filters = EXCEPTION_FILTERS.map(f => ({ value: f.value, label: counts ? `${t(f.label)} ${counts[f.count]}` : t(f.label) }));
  const entities: { value: ExceptionEntity; label: string }[] = [
    { value: 'all', label: t('Everything') }, { value: 'order', label: `${t('Orders')}${split.order ? ' ' + split.order : ''}` },
    { value: 'carrier', label: `${t('Carriers')}${split.carrier ? ' ' + split.carrier : ''}` }, { value: 'route', label: `${t('Routes')}${split.route ? ' ' + split.route : ''}` },
  ];

  return <FlatList testID="staff-exceptions" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[styles.page, { gap: 14 }]} data={list} keyExtractor={item => item.id}
    refreshing={centre.isRefetching} onRefresh={() => void centre.refetch()} renderItem={({ item }) => <ExceptionCard item={item} typeName={exceptionTypeLabel(item.type, types)} />}
    ListHeaderComponent={<View style={{ gap: 12 }}>
      <Stack.Screen options={{ title: t('Exceptions') }} />
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <FilterChips<ExceptionFilter> options={filters} value={filter} onChange={setFilter} />
      <FilterChips<ExceptionEntity> options={entities} value={entity} onChange={setEntity} />
      {centre.isError && <><Notice error message={t('Could not load exceptions. Check your connection and try again.')} />
        <Button title={t('Retry')} secondary icon="refresh" onPress={() => void centre.refetch()} /></>}
      {!centre.isPending && !centre.isError && list.length > 0 && <AppText tone="caption">{tn(list.length, '{0} exception', '{0} exceptions')}</AppText>}
    </View>}
    ListEmptyComponent={centre.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /></View>
      : !centre.isError ? <EmptyState icon="checkmark-circle-outline" title={filter === 'resolved' ? t('Nothing resolved here') : t('No open problems here')} message={t('Pull down to refresh.')} /> : undefined}
  />;
}

function ExceptionCard({ item, typeName }: { item: CentreException; typeName: string }) {
  const open = item.status === 'open';
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open order {0}: {1}', [item.order_id ?? '', typeName])} disabled={!item.order_id}
    onPress={() => item.order_id && router.push({ pathname: '/(workspace)/board/[id]', params: { id: item.order_id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 8 }}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="subheading" numberOfLines={1} style={{ flex: 1 }}>{typeName}</AppText>
        {open ? <Pill label={SEVERITY_LABEL[item.severity ?? 'medium'] ?? words(item.severity ?? '')} tone={severityTone(item.severity)} /> : <Pill label={t('Resolved')} tone="success" />}
      </View>
      <AppText tone="caption" numberOfLines={1}>{[item.order_id, item.customer_name].filter(Boolean).join(' · ')}</AppText>
      {item.description ? <AppText numberOfLines={3}>{item.description}</AppText> : null}
      {!open && item.resolution_note && <AppText tone="muted" numberOfLines={2}>{t('Resolved: {0}', [item.resolution_note])}</AppText>}
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="caption" style={{ flex: 1 }}>{open ? t('Reported {0} by {1}', [timeAgo(item.reported_at ?? item.created_at), words(item.reported_by)])
          : t('Resolved {0}', [item.resolved_at ? timeAgo(item.resolved_at) : '—'])}</AppText>
        {item.carrier_id && <Button compact variant="ghost" title={t('Carrier')} icon="bus-outline"
          onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: item.carrier_id! } })} />}
      </View>
    </Card>
  </Pressable>;
}
