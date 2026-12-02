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

const statusText: Record<RateStatus, string> = { current: 'Current', due_soon: 'Ending soon', expired: 'Expired', declined: 'Not available' };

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
    {session?.demo && <Notice tone="info" message="Demo rates · Changes are not sent." />}
    {counts && (counts.due_soon > 0 || counts.expired > 0) && <Notice tone="warning" message={`${counts.due_soon} price${counts.due_soon === 1 ? '' : 's'} ending soon and ${counts.expired} expired. Current prices win more work.`} />}
    <Segmented<RateStatus> label="Rate status" value={status} onChange={setStatus}
      options={(['current', 'due_soon', 'expired', 'declined'] as const).map(value => ({ value, label: `${statusText[value]}${counts ? ` ${counts[value]}` : ''}` }))} />
    <View style={[styles.input, styles.row, { gap: 8, paddingVertical: 0 }]}>
      <Ionicons name="search" size={18} color={colors.subtle} accessible={false} />
      <TextInput accessibilityLabel="Search routes" value={text} onChangeText={setText} placeholder="Search a city or province" placeholderTextColor={colors.subtle}
        style={{ flex: 1, minHeight: 46, fontSize: 16, color: colors.ink }} autoCorrect={false} />
      {text ? <IconButton icon="close-circle" label="Clear search" onPress={() => setText('')} /> : null}
    </View>
    <Button title="Add a route I run" icon="add-circle-outline" variant="secondary" onPress={() => router.push('/(workspace)/rates/add')} />
    {lanes.isPending ? <><CardSkeleton /><CardSkeleton /></> : lanes.isError ? <Notice error message={errorMessage(lanes.error)} />
      : !lanes.data?.lanes.length ? <Card><EmptyState icon="pricetags-outline" title={q ? 'No matching routes' : `No ${statusText[status].toLowerCase()} prices`}
        message={status === 'current' ? 'Add the routes you run so Central Fleet can send you work.' : 'Nothing here right now.'} /></Card>
      : lanes.data.lanes.map(lane => <Pressable key={lane.id} accessibilityRole="button" accessibilityLabel={`Edit price ${laneName(lane)}`}
        onPress={() => router.push({ pathname: '/(workspace)/rates/[routeId]', params: { routeId: lane.route_id, status, q } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <AppText tone="subheading" style={{ flex: 1 }}>{laneName(lane)}</AppText>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
            {(Object.entries(lane.rates) as [VehicleType, number][]).map(([type, rate]) => <Pill key={type} label={`${vehicleTypeLabel[type] ?? type} ${money(rate)}`} tone="neutral" />)}
          </View>
          <AppText tone="caption">{[lane.contract_end_date ? `Valid until ${formatDay(lane.contract_end_date)}` : 'No end date', `${lane.total_orders} loads shipped on this route`].join(' · ')}</AppText>
        </Card>
      </Pressable>)}
    {lanes.data && lanes.data.totalPages > 1 && <AppText tone="caption">Showing the busiest 50 of {lanes.data.total}. Search to find others.</AppText>}
  </ScrollView>;
}
