import { useEffect, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { router, Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, IconButton, Notice, Pill, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { FilterChips } from '../../../features/customer/components';
import { useIsOnline } from '../../../features/loads/queries';
import { useStaffCustomers, useStaffMe } from '../../../features/staff/queries';
import { CUSTOMER_TYPES, CUSTOMERS_MANAGE, creditLabel, customerTypeLabel, type CustomerType, type StaffCustomerRow } from '../../../api/staff-customers';
import { moneyCad } from '../../../api/customer';
import { place, timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
/** Staff customer list (web /admin/customers): search by name, contact, email, phone or city; filter by type; 25 a page, newest first. */
export default function StaffCustomers() {
  const online = useIsOnline(); const me = useStaffMe(); const manage = (me.data?.permissions ?? []).includes(CUSTOMERS_MANAGE);
  const [type, setType] = useState<CustomerType | 'all'>('all');
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const customers = useStaffCustomers(debounced, type);
  const options = [{ value: 'all' as const, label: t('All') }, ...CUSTOMER_TYPES.map(value => ({ value, label: customerTypeLabel(value) }))];

  return <FlatList testID="staff-customers" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[styles.page, { gap: 14 }]} data={customers.data ?? []}
    keyExtractor={item => item.id} refreshing={customers.isRefetching} onRefresh={() => void customers.refetch()} renderItem={({ item }) => <CustomerCard customer={item} />}
    keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <Stack.Screen options={{ title: t('Customers') }} />
      {manage && <Button title={t('New customer')} icon="add" onPress={() => router.push('/(workspace)/staff-customers/new')} />}
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search customers by name, contact, email, phone or city')}
          placeholder={t('Name, contact, email, phone or city')} placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch}
          autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
      </View>
      <FilterChips<CustomerType | 'all'> options={options} value={type} onChange={setType} />
      {customers.total != null && <AppText tone="caption">{tn(customers.total, '{0} customer', '{0} customers')}</AppText>}
      {customers.isError && <><Notice error message={t('Could not load customers. Check your connection and try again.')} />
        <Button title={t('Retry')} secondary icon="refresh" onPress={() => void customers.refetch()} /></>}
    </View>}
    ListEmptyComponent={customers.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /></View>
      : !customers.isError ? <EmptyState icon={debounced ? 'search-outline' : 'business-outline'} title={debounced ? t('No matches') : t('No customers here')}
        message={debounced ? t('Try the company, a contact, an email, a phone number or a city.') : t('Pull down to refresh.')}
        action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : undefined} /> : undefined}
    ListFooterComponent={customers.hasNextPage ? <Button title={t('Load more')} secondary busy={customers.isFetchingNextPage} onPress={() => void customers.fetchNextPage()} /> : undefined}
  />;
}

function CustomerCard({ customer: c }: { customer: StaffCustomerRow }) {
  const where = c.primary_address ? place(c.primary_address.city, c.primary_address.province_state) : null;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open customer {0}', [c.company_name])}
    onPress={() => router.push({ pathname: '/(workspace)/staff-customers/[id]', params: { id: c.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 8 }}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="subheading" numberOfLines={1} style={{ flex: 1 }}>{c.company_name}</AppText>
        {c.credit_status === 'on_hold' ? <Pill label={creditLabel(c.credit_status)} tone="danger" /> : <Pill label={customerTypeLabel(c.customer_type)} tone="neutral" />}
      </View>
      <AppText tone="caption" numberOfLines={1}>{[c.contact_name, where].filter(Boolean).join(' · ') || c.id}</AppText>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="caption">{[tn(c.stats.orders_count, '{0} order', '{0} orders'), c.stats.last_order_at ? t('last {0}', [timeAgo(c.stats.last_order_at)]) : t('No orders yet')].join(' · ')}</AppText>
        <AppText style={{ fontWeight: '600' }}>{moneyCad(c.stats.total_spend)}</AppText>
      </View>
    </Card>
  </Pressable>;
}
