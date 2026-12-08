import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, CardSkeleton, EmptyState, Notice, ScreenHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useIsOnline } from '../../../features/loads/queries';
import { useCustomerHome, useCustomerOrders } from '../../../features/customer/queries';
import { FilterChips, OrderCard } from '../../../features/customer/components';
import type { OrderFilter } from '../../../api/customer';

const filters: { value: OrderFilter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'delivered', label: 'Delivered' }];
const isFilter = (value: unknown): value is OrderFilter => filters.some(item => item.value === value);

/** Customer orders: 25 per page from the server, newest first, across every dealership the person can see. */
export default function Orders() {
  const { session } = useAuth(); const online = useIsOnline(); const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<OrderFilter>(isFilter(params.filter) ? params.filter : 'active');
  const requested = isFilter(params.filter) ? params.filter : null;
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) { setLastRequested(requested); if (requested) setFilter(requested); }
  const orders = useCustomerOrders(filter); const home = useCustomerHome(); // dealership names come from the cached home summary
  const companies = new Map((home.data?.organizations ?? []).map(org => [org.id, org.company_name]));
  const showCompany = companies.size > 1;
  if (session?.accountType !== 'customer') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message="Orders are available to customer accounts." /></View></SafeAreaView>;
  const label = filters.find(item => item.value === filter)!.label.toLowerCase();

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="orders-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={orders.data ?? []} keyExtractor={item => item.id}
    refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()}
    renderItem={({ item }) => <OrderCard order={item} company={showCompany ? companies.get(item.customer_id) : null} />}
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow="Your transports" title="Orders" subtitle={orders.total != null ? `${orders.total} ${label === 'all' ? '' : label + ' '}order${orders.total === 1 ? '' : 's'}` : undefined} />
      {!online && <Notice tone="warning" message="You are offline. The list may be out of date." />}
      <FilterChips<OrderFilter> options={filters} value={filter} onChange={setFilter} />
      {orders.isError && <><Notice error message="Could not load your orders. Check your connection and try again." /><Button title="Retry" secondary icon="refresh" onPress={() => void orders.refetch()} /></>}
    </View>}
    ListEmptyComponent={orders.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /><CardSkeleton /></View>
      : !orders.isError ? <EmptyState icon="car-outline" title={`No ${label} orders`} message="Orders you place with Central Fleet appear here. Pull down to refresh." /> : undefined}
    ListFooterComponent={orders.hasNextPage ? <Button title="Load more" secondary busy={orders.isFetchingNextPage} onPress={() => void orders.fetchNextPage()} />
      : orders.data && orders.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{orders.data.length} orders · end of list</AppText> : undefined}
  /></SafeAreaView>;
}
