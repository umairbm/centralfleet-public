import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, IconButton, Notice, Pill, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useLaneRates, useRateSummary } from '../../../features/carrier/queries';
import { laneName, money, vehicleTypeLabel, type RateStatus, type VehicleType } from '../../../api/carrier';
import { formatDay } from '../../../lib/format';

import { labels, t, tn } from '../../../i18n';
const statusText: Record<RateStatus, string> = labels({ current: 'Current', due_soon: 'Ending soon', expired: 'Expired', declined: 'Not available' });

/** The carrier's own price sheet: lanes grouped by whether the price is current, ending soon or expired. */
export default function MyRates() {
  const { session } = useAuth(); const summary = useRateSummary();
  const [status, setStatus] = useState<RateStatus>('current');
  const [text, setText] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(timer); }, [text]);
  const lanes = useLaneRates(status, q);
  const counts = summary.data?.counts;
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={lanes.isRefetching} onRefresh={() => { void lanes.refetch(); void summary.refetch(); }} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message={t('Demo rates · Changes are not sent.')} />}
    {counts && (counts.due_soon > 0 || counts.expired > 0) && <Notice tone="warning" message={tn(counts.due_soon, '{0} price ending soon and {1} expired. Current prices win more work.', '{0} prices ending soon and {1} expired. Current prices win more work.', [counts.expired])} />}
    <Segmented<RateStatus> label={t('Rate status')} value={status} onChange={setStatus}
      options={(['current', 'due_soon', 'expired', 'declined'] as const).map(value => ({ value, label: `${t(statusText[value])}${counts ? ` ${counts[value]}` : ''}` }))} />
    <View style={[styles.input, styles.row, { gap: 8, paddingVertical: 0 }]}>
      <Ionicons name="search" size={18} color={colors.subtle} accessible={false} />
      <TextInput accessibilityLabel={t('Search routes')} value={text} onChangeText={setText} placeholder={t('Search a city or province')} placeholderTextColor={colors.subtle}
        style={{ flex: 1, minHeight: 46, fontSize: 16, color: colors.ink }} autoCorrect={false} />
      {text ? <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setText('')} /> : null}
    </View>
    <Button title={t('Add a route I run')} icon="add-circle-outline" variant="secondary" onPress={() => router.push('/(workspace)/rates/add')} />
    {lanes.isPending ? <><CardSkeleton /><CardSkeleton /></> : lanes.isError ? <Notice error message={errorMessage(lanes.error)} />
      : !lanes.data?.lanes.length ? <Card><EmptyState icon="pricetags-outline" title={q ? t('No matching routes') : t('No {0} prices', [t(statusText[status]).toLowerCase()])}
        message={status === 'current' ? t('Add the routes you run so Central Fleet can send you work.') : t('Nothing here right now.')} /></Card>
      : lanes.data.lanes.map(lane => <Pressable key={lane.id} accessibilityRole="button" accessibilityLabel={t('Edit price {0}', [laneName(lane)])}
        onPress={() => router.push({ pathname: '/(workspace)/rates/[routeId]', params: { routeId: lane.route_id, status, q } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <AppText tone="subheading" style={{ flex: 1 }}>{laneName(lane)}</AppText>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
            {(Object.entries(lane.rates) as [VehicleType, number][]).map(([type, rate]) => <Pill key={type} label={`${vehicleTypeLabel[type] ?? type} ${money(rate)}`} tone="neutral" />)}
          </View>
          <AppText tone="caption">{[lane.contract_end_date ? t('Valid until {0}', [formatDay(lane.contract_end_date)]) : t('No end date'), t('{0} loads shipped on this route', [lane.total_orders])].join(' · ')}</AppText>
        </Card>
      </Pressable>)}
    {lanes.data && lanes.data.totalPages > 1 && <AppText tone="caption">{t('Showing the busiest 50 of {0}. Search to find others.', [lanes.data.total])}</AppText>}
  </ScrollView>;
}
