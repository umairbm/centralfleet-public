import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, CardSkeleton, EmptyState, IconButton, Notice, ScreenHeader, styles } from '../../../components/ui';
import { useIsOnline, useLoads, type LoadFilter } from '../../../features/loads/queries';
import { LoadCard } from '../../../features/loads/components';
import { colors, radius } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { formatDateTime } from '../../../lib/format';

import { t } from '../../../i18n';
const filters: { value: LoadFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'transit', label: 'In transit' }, { value: 'delivered', label: 'Delivered' },
];
const isFilter = (value: unknown): value is LoadFilter => filters.some(item => item.value === value);

export default function Loads() {
  const { session } = useAuth(); const params = useLocalSearchParams<{ filter?: string }>(); const online = useIsOnline();
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<LoadFilter>(isFilter(params.filter) ? params.filter : 'active');
  // Overview tiles navigate here with a filter; follow it when it changes.
  const requested = isFilter(params.filter) ? params.filter : null;
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) { setLastRequested(requested); if (requested) setFilter(requested); }
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const loads = useLoads(filter, debounced);
  if (session?.accountType !== 'carrier') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('Carrier loads are available only to carrier accounts.')} /></View></SafeAreaView>;
  const label = t(filters.find(item => item.value === filter)!.label).toLowerCase();

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="loads-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={loads.data ?? []} keyExtractor={item => item.id}
    refreshing={loads.isRefetching} onRefresh={() => void loads.refetch()} renderItem={({ item }) => <LoadCard load={item} />} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow={t('Your assignments')} title={t('My loads')} />
      {session.demo && <Notice tone="info" message={t('Demo workspace · Sample loads only')} />}
      {!online && <Notice tone="warning" message={session?.offlineSince ? t('You are offline. Showing loads saved on this phone ({0}). Actions need a connection.', [formatDateTime(new Date(session.offlineSince).toISOString())]) : t('You are offline. The list may be out of date.')} />}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search loads by VIN, city or vehicle')} placeholder={t('Search VIN, city or vehicle')}
          placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch} autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }} accessibilityRole="tablist">
        {filters.map(item => { const selected = filter === item.value;
          return <Pressable key={item.value} accessibilityRole="tab" aria-selected={selected} onPress={() => setFilter(item.value)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: selected ? colors.deep : colors.border, backgroundColor: selected ? colors.deep : '#fff' }}>
            <AppText style={{ color: selected ? '#fff' : colors.neutral, fontWeight: '600', fontSize: 15 }}>{t(item.label)}</AppText>
          </Pressable>; })}
      </ScrollView>
      {loads.isError && <><Notice error message={t('Could not refresh loads. Any loads shown may be out of date.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void loads.refetch()} /></>}
    </View>}
    ListEmptyComponent={loads.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /><CardSkeleton /></View>
      : !loads.isError ? <EmptyState icon={debounced ? 'search-outline' : 'car-outline'} title={debounced ? t('No matches') : t('No {0} loads', [label])}
        message={debounced ? t('Nothing matches “{0}”. Check the VIN or city, or try another filter.', [debounced]) : t('Loads assigned to you will appear here. Pull down to refresh.')}
        action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : undefined} /> : undefined}
    ListFooterComponent={loads.hasNextPage ? <Button title={t('Load more')} secondary busy={loads.isFetchingNextPage} onPress={() => void loads.fetchNextPage()} />
      : loads.data && loads.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{t('{0} loads · end of list', [loads.data.length])}</AppText> : undefined}
  /></SafeAreaView>;
}
