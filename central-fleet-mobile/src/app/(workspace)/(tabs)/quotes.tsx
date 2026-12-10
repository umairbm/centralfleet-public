import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, CardSkeleton, EmptyState, Notice, ScreenHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useIsOnline } from '../../../features/loads/queries';
import { useCustomerQuotes } from '../../../features/customer/queries';
import { FilterChips, QuoteCard } from '../../../features/customer/components';
import { quoteFilterLabel, type QuoteFilter } from '../../../api/customer';

import { t, tn } from '../../../i18n';
const filters = (Object.keys(quoteFilterLabel) as QuoteFilter[]).map(value => ({ value, label: quoteFilterLabel[value] }));
const isFilter = (value: unknown): value is QuoteFilter => filters.some(item => item.value === value);
const empty: Record<QuoteFilter, string> = {
  pending_response: 'No quotes are waiting for your answer. When a price is ready, it appears here.',
  active: 'No quote requests are being priced right now.',
  completed: 'Accepted, declined and expired quotes appear here.',
};

/** Customer quotes: answer the ones with a price, follow the ones being priced. */
export default function Quotes() {
  const { session } = useAuth(); const online = useIsOnline(); const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<QuoteFilter>(isFilter(params.filter) ? params.filter : 'pending_response');
  const requested = isFilter(params.filter) ? params.filter : null;
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) { setLastRequested(requested); if (requested) setFilter(requested); }
  const quotes = useCustomerQuotes(filter);
  if (session?.accountType !== 'customer') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('Quotes are available to customer accounts.')} /></View></SafeAreaView>;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="quotes-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={quotes.data ?? []} keyExtractor={item => item.id}
    refreshing={quotes.isRefetching} onRefresh={() => void quotes.refetch()} renderItem={({ item }) => <QuoteCard quote={item} />}
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow={t('Prices')} title={t('Quotes')} right={<Button compact title={t('Request')} icon="add" onPress={() => router.push('/(workspace)/book')} />} />
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <FilterChips<QuoteFilter> options={filters} value={filter} onChange={setFilter} />
      {quotes.isError && <><Notice error message={t('Could not load your quotes. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void quotes.refetch()} /></>}
    </View>}
    ListEmptyComponent={quotes.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /></View>
      : !quotes.isError ? <EmptyState icon="pricetag-outline" title={t('No quotes here')} message={empty[filter]} /> : undefined}
    ListFooterComponent={quotes.hasNextPage ? <Button title={t('Load more')} secondary busy={quotes.isFetchingNextPage} onPress={() => void quotes.fetchNextPage()} />
      : quotes.data && quotes.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{tn(quotes.data.length, '{0} quote · end of list', '{0} quotes · end of list')}</AppText> : undefined}
  /></SafeAreaView>;
}
