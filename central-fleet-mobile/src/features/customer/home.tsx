import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { colors, radius } from '../../design/theme';
import { useIsOnline } from '../loads/queries';
import { greeting } from '../../lib/format';
import { useCustomerHome } from './queries';
import { OrderCard } from './components';

/**
 * Customer "Today": four live counts, quotes waiting for an answer and the latest active orders.
 * One request (/api/mobile/v1/customer/home); the Orders and Quotes tabs load their lists only when opened.
 */
export function CustomerHome() {
  const home = useCustomerHome(); const online = useIsOnline(); const demo = Boolean(useAuth().session?.demo);
  const h = home.data;
  const firstName = h?.contact_name?.split(' ')[0];
  const companies = h?.organizations ?? [];
  const companyNames = new Map(companies.map(org => [org.id, org.company_name]));
  const activeCompany = companyNames.get(h?.active_organization_id ?? '');
  const c = h?.counts; const waiting = h?.quotes_waiting ?? 0; const latest = h?.latest_orders;
  const tiles = [
    { n: c?.needs_carrier, label: 'Being scheduled', filter: 'active' },
    { n: c?.in_transit, label: 'In transit', filter: 'active' },
    { n: c?.late, label: 'Late', filter: 'active' },
    { n: c?.completed, label: 'Delivered', filter: 'delivered' },
  ] as const;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => void home.refetch()} tintColor={colors.brand} />}>
      <ScreenHeader eyebrow="Central Fleet" title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={companies.length > 1 ? `${activeCompany ?? 'Your dealerships'} · ${companies.length} dealerships` : activeCompany ?? ' '} />
      {demo && <Notice tone="info" message="Demo dealership · Sample orders, quotes and invoices. Nothing you do here is sent." />}
      {!online && !demo && <Notice tone="warning" message="You are offline. Showing the last loaded information." />}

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
      <Button title="Request transport" icon="add-circle-outline" onPress={() => router.push('/(workspace)/book')} />

      {waiting > 0 && <Notice tone="warning" title="Prices ready for you"
        message={`${waiting} quote${waiting === 1 ? ' is' : 's are'} waiting for your answer.`}>
        <Button compact variant="ghost" title="Review quotes" onPress={() => router.push({ pathname: '/(workspace)/(tabs)/quotes', params: { filter: 'pending_response' } })} />
      </Notice>}

      <SectionHeader title="Latest active orders" action={(h?.active_total ?? 0) > (latest?.length ?? 0) ? <Button compact variant="ghost" title={`See all ${h!.active_total}`} onPress={() => router.push({ pathname: '/(workspace)/(tabs)/orders', params: { filter: 'active' } })} /> : undefined} />
      {home.isPending && <><CardSkeleton /><CardSkeleton /></>}
      {home.isError && <><Notice error message="Could not load your orders. Check your connection and try again." /><Button title="Try again" secondary icon="refresh" onPress={() => void home.refetch()} /></>}
      {latest && latest.length === 0 && <Card><EmptyState icon="checkmark-done-circle-outline" title="Nothing on the road" message="You have no active orders right now." /></Card>}
      {latest?.map(order => <OrderCard key={order.id} order={order} company={companies.length > 1 ? companyNames.get(order.customer_id) : null} />)}
    </ScrollView>
  </SafeAreaView>;
}
