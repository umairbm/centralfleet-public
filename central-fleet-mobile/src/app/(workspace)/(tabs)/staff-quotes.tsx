import { useEffect, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, IconButton, Notice, Pill, ScreenHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { FilterChips } from '../../../features/customer/components';
import { RouteLine } from '../../../features/loads/components';
import { useIsOnline } from '../../../features/loads/queries';
import { useQuotes, useStaffMe } from '../../../features/staff/queries';
import { QUOTE_STAGES, QUOTES_MANAGE, quoteStatusLabel, quoteStatusTone, stageCount, waitingOnPrice, type QuoteListItem, type QuoteStage } from '../../../api/staff-quotes';
import { moneyCad } from '../../../api/customer';
import { place, relativeDay, timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
/** Staff quotes tab (web /admin/quotes): stages with counts, "waiting on a price", search, 25 a page, newest first. Shown to staff with "View quotes". */
export default function StaffQuotes() {
  const online = useIsOnline(); const me = useStaffMe(); const manage = (me.data?.permissions ?? []).includes(QUOTES_MANAGE);
  const [stage, setStage] = useState<QuoteStage>('open');
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const quotes = useQuotes(stage, debounced);
  const counts = quotes.first?.global_counts;
  const waiting = waitingOnPrice(counts);
  const options = QUOTE_STAGES.map(item => { const count = debounced ? null : stageCount(counts, item.value); return { value: item.value, label: count != null && item.value !== 'all' ? `${t(item.label)} ${count}` : t(item.label) }; });

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList testID="staff-quotes" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={quotes.data ?? []} keyExtractor={item => item.id}
    refreshing={quotes.isRefetching} onRefresh={() => void quotes.refetch()} renderItem={({ item }) => <QuoteCard quote={item} />} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow={t('Sales')} title={t('Quotes')} />
      {manage && <Button title={t('New quote')} icon="add" onPress={() => router.push('/(workspace)/staff-quotes/new')} />}
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      {waiting > 0 && <Pressable accessibilityRole="button" onPress={() => setStage('shopping')}>
        <Notice tone="warning" title={tn(waiting, '{0} quote waiting on a price', '{0} quotes waiting on a price')} message={t('New and shopping quotes. Tap to see the ones being shopped.')} />
      </Pressable>}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search quotes by number, customer, city or vehicle')}
          placeholder={t('Quote #, customer, city or vehicle')} placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch}
          autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
      </View>
      <FilterChips<QuoteStage> options={options} value={stage} onChange={setStage} />
      {quotes.total != null && <AppText tone="caption">{tn(quotes.total, '{0} quote', '{0} quotes')}</AppText>}
      {quotes.isError && <><Notice error message={t('Could not load quotes. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void quotes.refetch()} /></>}
    </View>}
    ListEmptyComponent={quotes.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /></View>
      : !quotes.isError ? <EmptyState icon={debounced ? 'search-outline' : 'pricetags-outline'} title={debounced ? t('No matches') : t('No quotes here')}
        message={debounced ? t('Try the quote number, the customer or a city.') : t('Pull down to refresh.')}
        action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : undefined} /> : undefined}
    ListFooterComponent={quotes.hasNextPage ? <Button title={t('Load more')} secondary busy={quotes.isFetchingNextPage} onPress={() => void quotes.fetchNextPage()} /> : undefined}
  /></SafeAreaView>;
}

function QuoteCard({ quote }: { quote: QuoteListItem }) {
  const vehicles = quote.vehicles.map(v => [v.year, v.make, v.model].filter(Boolean).join(' ')).filter(Boolean);
  const unpriced = quote.vehicles.filter(v => v.quoted_price == null).length;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open quote {0}, {1}', [quote.id, quoteStatusLabel(quote.status)])}
    onPress={() => router.push({ pathname: '/(workspace)/staff-quotes/[id]', params: { id: quote.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="label" numberOfLines={1} style={{ flex: 1 }}>{quote.id}</AppText>
        <Pill label={quoteStatusLabel(quote.status)} tone={quoteStatusTone(quote.status)} />
      </View>
      <View style={{ gap: 2 }}>
        <AppText tone="subheading" numberOfLines={1}>{quote.customer_name}</AppText>
        <AppText tone="caption" numberOfLines={2}>{vehicles.length ? vehicles.join(', ') : tn(quote.vehicles.length, '{0} vehicle', '{0} vehicles')}</AppText>
      </View>
      <RouteLine from={place(quote.pickup_city, quote.pickup_province)} to={place(quote.delivery_city, quote.delivery_province)}
        fromDate={relativeDay(quote.preferred_date)} />
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <AppText tone="caption">{t('Received {0}', [timeAgo(quote.created_at)])}</AppText>
        <AppText style={{ fontWeight: '600' }}>{quote.total_quoted_price != null && unpriced === 0 ? moneyCad(quote.total_quoted_price) : t('No price yet')}</AppText>
      </View>
    </Card>
  </Pressable>;
}
