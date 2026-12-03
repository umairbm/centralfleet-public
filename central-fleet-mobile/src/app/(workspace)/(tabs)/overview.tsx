import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../../components/ui';
import { colors, radius } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useCarrier, useIsOnline, useLoads, type LoadFilter } from '../../../features/loads/queries';
import { useRateRequests } from '../../../features/carrier/queries';
import { requestBucket } from '../../../features/carrier/quote';
import { LoadCard } from '../../../features/loads/components';
import { terminalStatus } from '../../../api/contracts';
import { greeting } from '../../../lib/format';
import { CustomerHome } from '../../../features/customer/home';
import { StaffHome } from '../../../features/staff/home';

export default function Overview() {
  const { session } = useAuth();
  if (session?.accountType === 'customer' && !session.demo) return <CustomerHome />;
  if (session?.accountType === 'admin' && !session.demo) return <StaffHome />;
  return <CarrierOverview />;
}

function CarrierOverview() {
  const { session } = useAuth(); const carrier = useCarrier(); const loads = useLoads(); const online = useIsOnline(); const requests = useRateRequests();
  const active = (loads.data ?? []).filter(load => !terminalStatus(load.status));
  const awaiting = active.filter(load => load.status === 'carrier_pending_acceptance');
  // Work in pickup order: the soonest stop first, undated loads last.
  const upcoming = active.filter(load => load.status !== 'carrier_pending_acceptance')
    .sort((a, b) => (a.estimated_pickup_date ?? '9999').localeCompare(b.estimated_pickup_date ?? '9999'));
  const firstName = carrier.data?.contact_name?.split(' ')[0];
  const waitingRequests = (requests.data?.batches.length ?? 0) + (requests.data?.route_requests.filter(r => requestBucket(r) === 'waiting').length ?? 0);
  const showLoads = (filter: LoadFilter) => router.push({ pathname: '/(workspace)/(tabs)/loads', params: { filter } });

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loads.isRefetching} onRefresh={() => { void loads.refetch(); void carrier.refetch(); void requests.refetch(); }} tintColor={colors.brand} enabled={session?.accountType === 'carrier'} />}>
      <ScreenHeader eyebrow={`Central Fleet · ${session?.accountType ?? ''}`} title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={carrier.data?.company_name ?? (carrier.isPending && session?.accountType === 'carrier' ? ' ' : 'Your Central Fleet workspace')} />
      {session?.demo && <Notice tone="info" message="Demo workspace · Sample loads only. Nothing you do here is sent." />}
      {!online && !session?.demo && <Notice tone="warning" message="You are offline. Showing the last loaded information." />}
      {session?.accountType !== 'carrier' ? <Card><EmptyState icon="construct-outline" title="You’re signed in"
        message="Staff screens are the next phase of the mobile app. Please keep using the web admin for now." /></Card> : <>
        <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
          <AppText tone="label" style={{ color: colors.onDeep }}>Your work at a glance</AppText>
          <View style={[styles.row, { alignItems: 'stretch', gap: 8 }]}>
            {([{ n: active.length, label: 'Active', filter: 'active' }, { n: active.filter(l => l.status === 'dispatched').length, label: 'To pick up', filter: 'active' },
              { n: active.filter(l => l.status === 'in_transit').length, label: 'In transit', filter: 'transit' }] as const).map(item =>
              <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={`${loads.data ? item.n : 'Loading'} ${item.label}. Show loads`} onPress={() => showLoads(item.filter)}
                style={({ pressed }) => ({ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
                <AppText tone="title" style={{ color: '#fff' }}>{loads.data ? item.n : '—'}</AppText>
                <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{item.label}</AppText>
              </Pressable>)}
          </View>
          {loads.hasNextPage && <AppText style={{ color: colors.onDeep, fontSize: 13 }}>Counts include the first 25 active loads.</AppText>}
        </Card>

        {loads.isError && <><Notice error message="Could not refresh your loads. Check your connection and try again." /><Button title="Try again" secondary icon="refresh" onPress={() => void loads.refetch()} /></>}
        {loads.isPending && <><CardSkeleton /><CardSkeleton /></>}

        {awaiting.length > 0 && <><SectionHeader title="Needs your response" />
          <Notice tone="warning" message={`${awaiting.length} load${awaiting.length === 1 ? ' is' : 's are'} waiting for you to accept or decline.`} />
          {awaiting.slice(0, 3).map(load => <LoadCard key={load.id} load={load} />)}</>}

        {waitingRequests > 0 && <Notice tone="info" title="Price requests waiting" message={`Central Fleet asked for your price on ${waitingRequests} route${waitingRequests === 1 ? '' : 's'}.`}>
          <Button compact variant="ghost" title="Answer requests" onPress={() => router.push('/(workspace)/(tabs)/requests')} />
        </Notice>}

        {loads.data && <SectionHeader title="Up next" action={upcoming.length > 3 ? <Button compact variant="ghost" title="See all" onPress={() => showLoads('active')} /> : undefined} />}
        {loads.data && !active.length && <Card><EmptyState icon="checkmark-done-circle-outline" title="All clear" message="No active loads are assigned to you right now. Pull down to check again." /></Card>}
        {loads.data && active.length > 0 && !upcoming.length && <AppText tone="muted">Nothing to pick up or deliver yet.</AppText>}
        {upcoming.slice(0, 3).map(load => <LoadCard key={load.id} load={load} />)}
        <Button title="View all loads" secondary icon="list-outline" onPress={() => showLoads('active')} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}
