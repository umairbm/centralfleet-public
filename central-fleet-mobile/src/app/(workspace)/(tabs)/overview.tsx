import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../../components/ui';
import { BrandBar } from '../../../components/brand-logo';
import { colors, radius } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useCarrier, useIsOnline, useLoads, type LoadFilter } from '../../../features/loads/queries';
import { usePayments, useRateRequests } from '../../../features/carrier/queries';
import { carrierMoney } from '../../../features/carrier/load-money';
import { money } from '../../../api/carrier';
import { requestBucket } from '../../../features/carrier/quote';
import { LoadCard } from '../../../features/loads/components';
import { terminalStatus } from '../../../api/contracts';
import { greeting } from '../../../lib/format';
import { CustomerHome } from '../../../features/customer/home';
import { StaffHome } from '../../../features/staff/home';

import { t, tn } from '../../../i18n';
export default function Overview() {
  const { session } = useAuth();
  if (session?.accountType === 'customer') return <CustomerHome />;
  if (session?.accountType === 'admin') return <StaffHome />;
  return <CarrierOverview />;
}

function CarrierOverview() {
  const { session } = useAuth(); const carrier = useCarrier(); const loads = useLoads(); const online = useIsOnline(); const requests = useRateRequests(); const payments = usePayments();
  const active = (loads.data ?? []).filter(load => !terminalStatus(load.status));
  const awaiting = active.filter(load => load.status === 'carrier_pending_acceptance');
  // Work in pickup order: the soonest stop first, undated loads last.
  const upcoming = active.filter(load => load.status !== 'carrier_pending_acceptance')
    .sort((a, b) => (a.estimated_pickup_date ?? '9999').localeCompare(b.estimated_pickup_date ?? '9999'));
  const firstName = carrier.data?.contact_name?.split(' ')[0];
  const waitingRequests = (requests.data?.batches.length ?? 0) + (requests.data?.route_requests.filter(r => requestBucket(r) === 'waiting').length ?? 0);
  const cash = carrierMoney(active, payments.data?.payments ?? []);
  const showLoads = (filter: LoadFilter) => router.push({ pathname: '/(workspace)/(tabs)/loads', params: { filter } });

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loads.isRefetching} onRefresh={() => { void loads.refetch(); void carrier.refetch(); void requests.refetch(); void payments.refetch(); }} tintColor={colors.brand} enabled={session?.accountType === 'carrier'} />}>
      <BrandBar account={session?.accountType === 'carrier' ? 'Carrier' : session?.accountType === 'customer' ? 'Customer' : 'Admin'} />
      <ScreenHeader title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={carrier.data?.company_name ?? (carrier.isPending && session?.accountType === 'carrier' ? ' ' : t('Your Central Fleet workspace'))} />
      {session?.demo && <Notice tone="info" message={t('Demo workspace · Sample loads only. Nothing you do here is sent.')} />}
      {!online && !session?.demo && <Notice tone="warning" message={t('You are offline. Showing the last loaded information.')} />}
      {session?.accountType !== 'carrier' ? <Card><EmptyState icon="construct-outline" title={t('You’re signed in')}
        message={t('Staff screens are the next phase of the mobile app. Please keep using the web admin for now.')} /></Card> : <>
        <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
          <AppText tone="label" style={{ color: colors.onDeep }}>{t('Your work at a glance')}</AppText>
          <View style={[styles.row, { alignItems: 'stretch', gap: 8 }]}>
            {([{ n: active.length, label: t('Active'), filter: 'active' }, { n: active.filter(l => l.status === 'dispatched').length, label: t('To pick up'), filter: 'active' },
              { n: active.filter(l => l.status === 'in_transit').length, label: t('In transit'), filter: 'transit' }] as const).map(item =>
              <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={t('{0} {1}. Show loads', [loads.data ? item.n : t('Loading'), item.label])} onPress={() => showLoads(item.filter)}
                style={({ pressed }) => ({ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
                <AppText tone="title" style={{ color: '#fff' }}>{loads.data ? item.n : '—'}</AppText>
                <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{item.label}</AppText>
              </Pressable>)}
          </View>
          {loads.hasNextPage && <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{t('Counts include the first 25 active loads.')}</AppText>}
        </Card>

        {loads.isError && <><Notice error message={t('Could not refresh your loads. Check your connection and try again.')} /><Button title={t('Try again')} secondary icon="refresh" onPress={() => void loads.refetch()} /></>}
        {loads.isPending && <><CardSkeleton /><CardSkeleton /></>}

        {awaiting.length > 0 && <><SectionHeader title={t('Needs your response')} />
          <Notice tone="warning" message={tn(awaiting.length, '{0} load is waiting for you to accept or decline.', '{0} loads are waiting for you to accept or decline.')} />
          {awaiting.slice(0, 3).map(load => <LoadCard key={load.id} load={load} />)}</>}

        {waitingRequests > 0 && <Notice tone="info" title={t('Price requests waiting')} message={tn(waitingRequests, 'Central Fleet asked for your price on {0} route.', 'Central Fleet asked for your price on {0} routes.')}>
          <Button compact variant="ghost" title={t('Answer requests')} onPress={() => router.push('/(workspace)/(tabs)/requests')} />
        </Notice>}

        <SectionHeader title={t('Payments')} />
        <View style={[styles.row, { alignItems: 'stretch', gap: 10 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{0} still to be paid. Open payments', [payments.data ? money(cash.owed) : t('Loading')])}
            onPress={() => router.push('/(workspace)/payments')} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}>
            <Card style={{ gap: 2, flex: 1 }}>
              <AppText tone="subheading">{payments.data ? money(cash.owed) : '—'}</AppText>
              <AppText tone="caption">{cash.owedCount ? tn(cash.owedCount, 'Still to be paid · {0} order', 'Still to be paid · {0} orders') : t('Still to be paid')}</AppText>
            </Card>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{0} value of active loads. Show loads', [loads.data ? money(cash.book) : t('Loading')])}
            onPress={() => showLoads('active')} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}>
            <Card style={{ gap: 2, flex: 1 }}>
              <AppText tone="subheading">{loads.data ? money(cash.book) : '—'}</AppText>
              <AppText tone="caption">{t('Value of active loads (before tax)')}</AppText>
            </Card>
          </Pressable>
        </View>
        {payments.isError && <AppText tone="caption">{t('Payments could not be refreshed. Pull down to try again.')}</AppText>}

        {loads.data && <SectionHeader title={t('Up next')} action={upcoming.length > 3 ? <Button compact variant="ghost" title={t('See all')} onPress={() => showLoads('active')} /> : undefined} />}
        {loads.data && !active.length && <Card><EmptyState icon="checkmark-done-circle-outline" title={t('All clear')} message={t('No active loads are assigned to you right now. Pull down to check again.')} /></Card>}
        {loads.data && active.length > 0 && !upcoming.length && <AppText tone="muted">{t('Nothing to pick up or deliver yet.')}</AppText>}
        {upcoming.slice(0, 3).map(load => <LoadCard key={load.id} load={load} />)}
        <Button title={t('View all loads')} secondary icon="list-outline" onPress={() => showLoads('active')} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}
