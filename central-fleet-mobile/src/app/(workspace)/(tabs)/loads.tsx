import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Notice, styles } from '../../../components/ui';
import { useLoads, type LoadFilter } from '../../../features/loads/queries';
import { LoadCard } from '../../../features/loads/components';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';

export default function Loads() {
  const { session } = useAuth(); const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState(''); const [filter, setFilter] = useState('Active');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(timer); }, [search]);
  const filters: Record<string, LoadFilter> = { Active: 'active', 'In transit': 'transit', Delivered: 'delivered', All: 'all' };
  const loads = useLoads(filters[filter], debounced);
  if (session?.accountType !== 'carrier') return <Notice message="Carrier loads are available only to carrier accounts." />;
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="loads-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 16 }]} data={loads.data ?? []} keyExtractor={item => item.id}
    refreshing={loads.isRefetching} onRefresh={() => void loads.refetch()} renderItem={({ item }) => <LoadCard load={item} />}
    ListHeaderComponent={<View style={{ gap: 18 }}><AppText tone="label">YOUR ASSIGNMENTS</AppText><AppText tone="title">My loads</AppText>
      {session.demo && <Notice message="Demo workspace · Sample loads only" />}
      <TextInput style={styles.input} accessibilityLabel="Search loads by VIN, city or vehicle" placeholder="Search VIN, city or vehicle" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} autoCorrect={false} maxLength={100} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{['Active', 'In transit', 'Delivered', 'All'].map(label => <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: filter === label }} onPress={() => setFilter(label)} style={{ minHeight: 48, padding: 12, paddingHorizontal: 18, borderRadius: 24, backgroundColor: filter === label ? colors.deep : '#fff' }}><AppText style={{ color: filter === label ? '#fff' : colors.muted }}>{label}</AppText></Pressable>)}</ScrollView>
      {loads.isError && <><Notice error message="Could not refresh loads. Any previously shown data may be out of date." /><Button title="Retry" secondary onPress={() => void loads.refetch()} /></>}
    </View>}
    ListEmptyComponent={loads.isPending ? <ActivityIndicator color={colors.brand} /> : !loads.isError ? <AppText tone="muted">No loads match this view.</AppText> : undefined}
    ListFooterComponent={loads.hasNextPage ? <Button title="Load more" secondary busy={loads.isFetchingNextPage} onPress={() => void loads.fetchNextPage()} /> : undefined}
  /></SafeAreaView>;
}
