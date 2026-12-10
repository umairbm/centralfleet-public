import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, CardSkeleton, EmptyState, Notice, ScreenHeader, TextField, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useIsOnline } from '../../../features/loads/queries';
import { useCustomerHome, useCustomerOrders } from '../../../features/customer/queries';
import { FilterChips, OrderCard } from '../../../features/customer/components';
import type { OrderFilter } from '../../../api/customer';

import { t, tn } from '../../../i18n';
const filters: { value: OrderFilter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'delivered', label: 'Delivered' }, { value: 'cancelled', label: 'Cancelled' }];
const isFilter = (value: unknown): value is OrderFilter => filters.some(item => item.value === value);

/** Customer orders: 25 per page from the server, newest first, across every dealership the person can see. */
export default function Orders() {
  const { session } = useAuth(); const online = useIsOnline(); const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<OrderFilter>(isFilter(params.filter) ? params.filter : 'active');
  const requested = isFilter(params.filter) ? params.filter : null;
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) { setLastRequested(requested); if (requested) setFilter(requested); }
  // Search (order number, VIN, vehicle, city) waits for typing to pause; one dealership can be picked when there are several.
  const [text, setText] = useState(''); const [q, setQ] = useState(''); const [org, setOrg] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(timer); }, [text]);
  const orders = useCustomerOrders(filter, { q, organizationId: org || null }); const home = useCustomerHome(); // dealership names come from the cached home summary
  const companies = new Map((home.data?.organizations ?? []).map(org => [org.id, org.company_name]));
  const showCompany = companies.size > 1; const searching = q.length >= 2 || Boolean(org);
  if (session?.accountType !== 'customer') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('Orders are available to customer accounts.')} /></View></SafeAreaView>;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="orders-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={orders.data ?? []} keyExtractor={item => item.id}
    refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()}
    renderItem={({ item }) => <OrderCard order={item} company={showCompany ? companies.get(item.customer_id) : null} />}
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow={t('Your transports')} title={t('Orders')} subtitle={orders.total != null ? (filter === 'active' ? tn(orders.total, '{0} active order', '{0} active orders') : filter === 'delivered' ? tn(orders.total, '{0} delivered order', '{0} delivered orders') : filter === 'cancelled' ? tn(orders.total, '{0} cancelled order', '{0} cancelled orders') : tn(orders.total, '{0} order', '{0} orders')) : undefined} />
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <TextField label={t('Search')} value={text} onChangeText={setText} placeholder={t('VIN, vehicle, city or order number')} maxLength={100} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
      <FilterChips<OrderFilter> options={filters} value={filter} onChange={setFilter} />
      {showCompany && <FilterChips options={[{ value: '', label: t('All dealerships') }, ...[...companies].map(([value, label]) => ({ value, label }))]} value={org} onChange={setOrg} />}
      {orders.isError && <><Notice error message={t('Could not load your orders. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void orders.refetch()} /></>}
    </View>}
    ListEmptyComponent={orders.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /><CardSkeleton /></View>
      : !orders.isError && searching ? <EmptyState icon="search-outline" title={t('No matching orders')} message={t('Try other words, another status or all dealerships.')}
        action={<Button compact variant="ghost" title={t('Clear filters')} onPress={() => { setText(''); setQ(''); setOrg(''); }} />} />
      : !orders.isError ? <EmptyState icon="car-outline" title={filter === 'active' ? t('No active orders') : filter === 'delivered' ? t('No delivered orders') : filter === 'cancelled' ? t('No cancelled orders') : t('No orders')} message={t('Orders you place with Central Fleet appear here. Pull down to refresh.')} /> : undefined}
    ListFooterComponent={orders.hasNextPage ? <Button title={t('Load more')} secondary busy={orders.isFetchingNextPage} onPress={() => void orders.fetchNextPage()} />
      : orders.data && orders.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{t('{0} orders · end of list', [orders.data.length])}</AppText> : undefined}
  /></SafeAreaView>;
}
