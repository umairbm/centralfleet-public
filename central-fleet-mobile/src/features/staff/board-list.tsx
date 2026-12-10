import { useEffect, useState, type ReactNode } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, IconButton, Notice, Segmented, TextField, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { colors } from '../../design/theme';
import { FilterChips } from '../customer/components';
import { useIsOnline } from '../loads/queries';
import { activeFilterCount, boardStages, filtersProblem, NO_FILTERS, type BoardFilters, type BoardStage } from '../../api/staff';
import { useBoard, useBoardCounts } from './queries';
import { StaffOrderCard } from './components';

import { t, tc, tn } from '../../i18n';
/** The order board as a list: stage chips, search and 25 orders per page. Used by the Orders tab and a carrier's page. */
export function BoardList({ stage, onStage, header, carrierId, stages = boardStages, testID }: {
  stage: BoardStage; onStage(stage: BoardStage): void; header: ReactNode; carrierId?: string; stages?: typeof boardStages; testID?: string;
}) {
  const online = useIsOnline();
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const [filters, setFilters] = useState<BoardFilters>(NO_FILTERS); const [applied, setApplied] = useState<BoardFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  // Cities are typed: apply them after a pause, like the search box; a bad date range is not sent.
  useEffect(() => { const timer = setTimeout(() => { if (!filtersProblem(filters)) setApplied(filters); }, 350); return () => clearTimeout(timer); }, [filters]);
  const filtering = activeFilterCount(applied) > 0;
  const board = useBoard(stage, debounced, carrierId, filtering ? applied : undefined);
  const counts = useBoardCounts(carrierId).data;
  const options = stages.map(item => ({ value: item.value, label: counts && item.value !== 'all' && !debounced && !filtering ? `${t(item.label)} ${counts[item.value] ?? 0}` : t(item.label) }));
  const setFilter = (patch: Partial<BoardFilters>) => setFilters(current => ({ ...current, ...patch }));
  const clearFilters = () => { setFilters(NO_FILTERS); setApplied(NO_FILTERS); };
  const narrowed = Boolean(debounced) || filtering;
  const label = t(stages.find(item => item.value === stage)?.label ?? 'matching').toLowerCase();

  return <FlatList testID={testID} style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={board.data ?? []} keyExtractor={item => item.id}
    refreshing={board.isRefetching} onRefresh={() => void board.refetch()} renderItem={({ item }) => <StaffOrderCard order={item} />} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ gap: 14 }}>
      {header}
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search orders by order number, VIN, customer or city')}
          placeholder={t('Order #, VIN, customer or city')} placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch}
          autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
        <IconButton icon={filtering ? 'funnel' : 'funnel-outline'} label={showFilters ? t('Hide filters') : t('Show filters')} color={filtering ? colors.brand : undefined}
          onPress={() => setShowFilters(value => !value)} />
      </View>
      {showFilters && <Card style={{ gap: 10 }} testID="board-filters">
        <Segmented<'' | 'open' | 'enclosed'> label={t('Transport')} value={filters.transport} onChange={transport => setFilter({ transport })}
          options={[{ value: '', label: t('Any') }, { value: 'open', label: tc('trailer', 'Open') }, { value: 'enclosed', label: tc('trailer', 'Enclosed') }]} />
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><TextField label={t('Pickup city')} value={filters.pickupCity} onChangeText={pickupCity => setFilter({ pickupCity })} maxLength={100} autoCorrect={false} /></View>
          <View style={{ flex: 1 }}><TextField label={t('Delivery city')} value={filters.deliveryCity} onChangeText={deliveryCity => setFilter({ deliveryCity })} maxLength={100} autoCorrect={false} /></View>
        </View>
        <AppText tone="caption">{t('Created between')}</AppText>
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><DateField label={t('From')} value={filters.from} onChange={from => setFilter({ from })} /></View>
          <View style={{ flex: 1 }}><DateField label={t('To')} value={filters.to} onChange={to => setFilter({ to })} /></View>
        </View>
        {filtersProblem(filters) && <Notice error message={filtersProblem(filters)!} />}
        {activeFilterCount(filters) > 0 && <Button compact variant="ghost" title={t('Clear filters')} icon="close" onPress={clearFilters} />}
      </Card>}
      {!showFilters && filtering && <Button compact variant="ghost" title={tn(activeFilterCount(applied), '{0} filter on · clear', '{0} filters on · clear')} icon="funnel" onPress={clearFilters} />}
      <FilterChips<BoardStage> options={options} value={stage} onChange={onStage} />
      {board.total != null && <AppText tone="caption">{narrowed ? tn(board.total, '{0} match', '{0} matches') : tn(board.total, '{0} {1} order', '{0} {1} orders', [label])}</AppText>}
      {board.isError && <><Notice error message={t('Could not load orders. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void board.refetch()} /></>}
    </View>}
    ListEmptyComponent={board.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /><CardSkeleton /></View>
      : !board.isError ? <EmptyState icon={narrowed ? 'search-outline' : 'checkmark-done-circle-outline'} title={narrowed ? t('No matches') : t('No {0} orders', [label])}
        message={debounced ? t('Try the order number, the last digits of the VIN or a city.') : filtering ? t('No orders match these filters.') : t('Pull down to refresh.')}
        action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : filtering ? <Button compact variant="ghost" title={t('Clear filters')} onPress={clearFilters} /> : undefined} /> : undefined}
    ListFooterComponent={board.hasNextPage ? <Button title={t('Load more')} secondary busy={board.isFetchingNextPage} onPress={() => void board.fetchNextPage()} />
      : board.data && board.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{t('{0} orders · end of list', [board.data.length])}</AppText> : undefined}
  />;
}
