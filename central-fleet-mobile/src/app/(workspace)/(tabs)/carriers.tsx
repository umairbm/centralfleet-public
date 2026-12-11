import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, CardSkeleton, EmptyState, IconButton, Notice, ScreenHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useIsOnline } from '../../../features/loads/queries';
import { useStaffCarriers, useStaffMe } from '../../../features/staff/queries';
import { CarrierCard } from '../../../features/staff/components';
import { can } from '../../../api/staff';

import { t } from '../../../i18n';
/** Carrier directory for staff: search by name, city, phone, DOT/MC; 25 per page; one-tap call. */
export default function Carriers() {
  const { session } = useAuth(); const online = useIsOnline(); const me = useStaffMe();
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState(''); const [error, setError] = useState<string | null>(null);
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const allowed = can(me.data, 'carriers.view');
  const carriers = useStaffCarriers(debounced, allowed);
  if (session?.accountType !== 'admin') return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('Carriers are available to staff accounts.')} /></View></SafeAreaView>;
  if (me.data && !allowed) return <SafeAreaView edges={['top']} style={{ flex: 1 }}><View style={styles.page}><Notice tone="info" message={t('Your role does not include carriers.')} /></View></SafeAreaView>;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><FlatList
    testID="carriers-list" style={{ flex: 1 }} contentContainerStyle={[styles.page, { gap: 14 }]} data={carriers.data ?? []} keyExtractor={item => item.id}
    refreshing={carriers.isRefetching} onRefresh={() => void carriers.refetch()} keyboardShouldPersistTaps="handled"
    renderItem={({ item }) => <CarrierCard carrier={item} onError={setError} />}
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <ScreenHeader eyebrow={t('Directory')} title={t('Carriers')} subtitle={carriers.total != null ? `${carriers.total} ${debounced ? 'match' + (carriers.total === 1 ? '' : 'es') : 'carriers'}` : undefined} />
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      {can(me.data, 'carriers.manage') && <Button title={t('New carrier')} icon="add" secondary onPress={() => router.push('/(workspace)/staff-carriers/new')} />}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search carriers by name, city, phone, DOT or MC')}
          placeholder={t('Name, city, phone, DOT or MC')} placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch}
          autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
      </View>
      {error && <Notice error message={error} />}
      {carriers.isError && <><Notice error message={t('Could not load carriers. Check your connection and try again.')} /><Button title={t('Retry')} secondary icon="refresh" onPress={() => void carriers.refetch()} /></>}
    </View>}
    ListEmptyComponent={carriers.isPending || me.isPending ? <View style={{ gap: 14 }}><CardSkeleton /><CardSkeleton /></View>
      : !carriers.isError ? <EmptyState icon={debounced ? 'search-outline' : 'people-outline'} title={debounced ? t('No matches') : t('No carriers')} message={debounced ? t('Try the company name, a city or a phone number.') : t('Pull down to refresh.')} /> : undefined}
    ListFooterComponent={carriers.hasNextPage ? <Button title={t('Load more')} secondary busy={carriers.isFetchingNextPage} onPress={() => void carriers.fetchNextPage()} />
      : carriers.data && carriers.data.length > 3 ? <AppText tone="caption" style={{ textAlign: 'center' }}>{t('{0} carriers · end of list', [carriers.data.length])}</AppText> : undefined}
  /></SafeAreaView>;
}
