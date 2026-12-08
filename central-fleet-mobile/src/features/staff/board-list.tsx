import { useEffect, useState, type ReactNode } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, CardSkeleton, EmptyState, IconButton, Notice, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { FilterChips } from '../customer/components';
import { useIsOnline } from '../loads/queries';
import { boardStages, type BoardStage } from '../../api/staff';
import { useBoard, useBoardCounts } from './queries';
import { StaffOrderCard } from './components';

import { t, tn } from '../../i18n';
/** The order board as a list: stage chips, search and 25 orders per page. Used by the Orders tab and a carrier's page. */
export function BoardList({ stage, onStage, header, carrierId, stages = boardStages, testID }: {
  stage: BoardStage; onStage(stage: BoardStage): void; header: ReactNode; carrierId?: string; stages?: typeof boardStages; testID?: string;
}) {
  const online = useIsOnline();
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const board = useBoard(stage, debounced, carrierId);
  const counts = useBoardCounts(carrierId).data;
  const options = stages.map(item => ({ value: item.value, label: counts && item.value !== 'all' && !debounced ? `${t(item.label)} ${counts[item.value] ?? 0}` : t(item.label) }));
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
      </View>
      <FilterChips<BoardStage> options={options} value={stage} onChange={onStage} />
      {board.total != null && <AppText tone="caption">{debounced ? tn(board.total, '{0} match', '{0} matches') : tn(board.total, '{0} {1} order', '{0} {1} orders', [label])}</AppText>}
      {board.isError && <><Notice error message={t('Could not load orders. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void board.refetch()} /></>}
    </View>}
    ListEmptyComponent={board.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /><CardSkeleton /></View>
      : !board.isError ? <EmptyState icon={debounced ? 'search-outline' : 'checkmark-done-circle-outline'} title={debounced ? t('No matches') : t('No {0} orders', [label])}
        message={debounced ? t('Try the order number, the last digits of the VIN or a city.') : t('Pull down to refresh.')}
        action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : undefined} /> : undefined}
    ListFooterComponent={board.hasNextPage ? <Button title={t('Load more')} secondary busy={board.isFetchingNextPage} onPress={() => void board.fetchNextPage()} />
      : board.data && board.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{t('{0} orders · end of list', [board.data.length])}</AppText> : undefined}
  />;
}
