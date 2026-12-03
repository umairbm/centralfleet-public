import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../components/ui';
import { colors, radius } from '../../design/theme';
import { useIsOnline } from '../loads/queries';
import { greeting } from '../../lib/format';
import { useCustomerMe, useCustomerOrders, useCustomerQuotes, useOrderCounts } from './queries';
import { OrderCard } from './components';

/** Customer "Today": four live counts, quotes waiting for an answer and the latest active orders. Four small requests. */
export function CustomerHome() {
  const me = useCustomerMe(); const counts = useOrderCounts(); const orders = useCustomerOrders('active'); const waiting = useCustomerQuotes('pending_response');
  const online = useIsOnline();
  const firstName = me.data?.contact.name.split(' ')[0];
  const companies = me.data?.accessible_organizations ?? [];
  const companyNames = new Map(companies.map(org => [org.id, org.company_name]));
  const c = counts.data;
  const tiles = [
    { n: c?.needs_carrier, label: 'Being scheduled', filter: 'active' },
    { n: c?.in_transit, label: 'In transit', filter: 'active' },
    { n: c?.late, label: 'Late', filter: 'active' },
    { n: c?.completed, label: 'Delivered', filter: 'delivered' },
  ] as const;
  const refresh = () => { void counts.refetch(); void orders.refetch(); void waiting.refetch(); void me.refetch(); };

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={counts.isRefetching || orders.isRefetching} onRefresh={refresh} tintColor={colors.brand} />}>
      <ScreenHeader eyebrow="Central Fleet" title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={companies.length > 1 ? `${companies.length} dealerships` : me.data?.customer.company_name ?? ' '} />
      {!online && <Notice tone="warning" message="You are offline. Showing the last loaded information." />}

      <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
        <AppText tone="label" style={{ color: colors.onDeep }}>Your vehicles at a glance</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tiles.map(tile => <Pressable key={tile.label} accessibilityRole="button" accessibilityLabel={`${tile.n ?? 'Loading'} ${tile.label}. Show orders`}
            onPress={() => router.push({ pathname: '/(workspace)/(tabs)/orders', params: { filter: tile.filter } })}
            style={({ pressed }) => ({ flexGrow: 1, flexBasis: '45%', padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
            <AppText tone="title" style={{ color: tile.label === 'Late' && tile.n ? '#ffb4a8' : '#fff' }}>{tile.n ?? '—'}</AppText>
            <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{tile.label}</AppText>
          </Pressable>)}
        </View>
      </Card>
      {counts.isError && <Notice error message="Could not load your counts. Pull down to try again." />}

      {(waiting.data?.length ?? 0) > 0 && <Notice tone="warning" title="Prices ready for you"
        message={`${waiting.data!.length} quote${waiting.data!.length === 1 ? ' is' : 's are'} waiting for your answer.`}>
        <Button compact variant="ghost" title="Review quotes" onPress={() => router.push({ pathname: '/(workspace)/(tabs)/quotes', params: { filter: 'pending_response' } })} />
      </Notice>}

      <SectionHeader title="Latest active orders" action={(orders.data?.length ?? 0) > 3 ? <Button compact variant="ghost" title="See all" onPress={() => router.push({ pathname: '/(workspace)/(tabs)/orders', params: { filter: 'active' } })} /> : undefined} />
      {orders.isPending && <><CardSkeleton /><CardSkeleton /></>}
      {orders.isError && <><Notice error message="Could not load your orders." /><Button title="Try again" secondary icon="refresh" onPress={() => void orders.refetch()} /></>}
      {orders.data && orders.data.length === 0 && <Card><EmptyState icon="checkmark-done-circle-outline" title="Nothing on the road" message="You have no active orders right now." /></Card>}
      {orders.data?.slice(0, 3).map(order => <OrderCard key={order.id} order={order} company={companies.length > 1 ? companyNames.get(order.customer_id) : null} />)}
    </ScrollView>
  </SafeAreaView>;
}
