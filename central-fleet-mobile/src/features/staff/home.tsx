import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { colors, radius } from '../../design/theme';
import { useIsOnline } from '../loads/queries';
import { greeting } from '../../lib/format';
import { can, type BoardStage } from '../../api/staff';
import { useBoardCounts, useBoardGlance, useStaffMe } from './queries';
import { StaffOrderCard } from './components';

const showBoard = (stage: BoardStage) => router.push({ pathname: '/(workspace)/(tabs)/board', params: { stage } });

/** Staff "Today": the order board counts and what needs attention first (late, then unassigned). Four small requests. */
export function StaffHome() {
  const me = useStaffMe(); const online = useIsOnline(); const demo = Boolean(useAuth().session?.demo);
  const orders = can(me.data, 'orders.view');
  const counts = useBoardCounts(); const late = useBoardGlance('late', 3); const unassigned = useBoardGlance('needs_carrier', 3);
  const c = counts.data;
  const tiles: { n?: number; label: string; stage: BoardStage; alert?: boolean }[] = [
    { n: c?.needs_carrier, label: 'Unassigned', stage: 'needs_carrier', alert: true },
    { n: c?.dispatched, label: 'Dispatched', stage: 'dispatched' },
    { n: c?.awaiting_pickup, label: 'Awaiting pickup', stage: 'awaiting_pickup' },
    { n: c?.in_transit, label: 'In transit', stage: 'in_transit' },
    { n: c?.late, label: 'Late', stage: 'late', alert: true },
    { n: c?.exceptions, label: 'Exceptions', stage: 'exceptions', alert: true },
  ];
  const refresh = () => { void me.refetch(); void counts.refetch(); void late.refetch(); void unassigned.refetch(); };
  const firstName = me.data?.staff.name.split(' ')[0];

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={counts.isRefetching || late.isRefetching} onRefresh={refresh} tintColor={colors.brand} />}>
      <ScreenHeader eyebrow="Central Fleet · Staff" title={`${greeting()}${firstName ? `, ${firstName}` : ''}`} subtitle={me.data?.staff.role_label ?? ' '} />
      {demo && <Notice tone="info" message="Demo staff workspace · Sample orders and carriers. Nothing you do here is sent." />}
      {!online && !demo && <Notice tone="warning" message="You are offline. Showing the last loaded information." />}
      {me.isError && <><Notice error message="Could not load your staff account. Check your connection and try again." /><Button title="Try again" secondary icon="refresh" onPress={refresh} /></>}
      {me.isPending && <><CardSkeleton /><CardSkeleton /></>}

      {me.data && !orders && <Card><EmptyState icon="briefcase-outline" title="Nothing to show on the phone yet"
        message={`Your role (${me.data.staff.role_label}) does not include orders. Please use the web admin for your work.`} /></Card>}

      {orders && <>
        <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
          <AppText tone="label" style={{ color: colors.onDeep }}>Order board</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tiles.map(tile => <Pressable key={tile.label} accessibilityRole="button" accessibilityLabel={`${tile.n ?? 'Loading'} ${tile.label}. Show orders`} onPress={() => showBoard(tile.stage)}
              style={({ pressed }) => ({ flexGrow: 1, flexBasis: '30%', padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
              <AppText tone="title" style={{ color: tile.alert && tile.n ? '#ffb4a8' : '#fff' }}>{tile.n ?? '—'}</AppText>
              <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{tile.label}</AppText>
            </Pressable>)}
          </View>
        </Card>
        {(counts.isError || late.isError) && <Notice error message="Could not load the board. Pull down to try again." />}

        <SectionHeader title="Late" action={(c?.late ?? 0) > 3 ? <Button compact variant="ghost" title="See all" onPress={() => showBoard('late')} /> : undefined} />
        {late.isPending && <CardSkeleton />}
        {late.data && late.data.orders.length === 0 && <Notice tone="success" message="No late orders. Nice work." />}
        {late.data?.orders.map(order => <StaffOrderCard key={order.id} order={order} />)}

        <SectionHeader title="Needs a carrier" action={(c?.needs_carrier ?? 0) > 3 ? <Button compact variant="ghost" title="See all" onPress={() => showBoard('needs_carrier')} /> : undefined} />
        {unassigned.isPending && <CardSkeleton />}
        {unassigned.isError && <Notice error message="Could not load unassigned orders." />}
        {unassigned.data && unassigned.data.orders.length === 0 && <Notice tone="success" message="Every order has a carrier." />}
        {unassigned.data?.orders.map(order => <StaffOrderCard key={order.id} order={order} />)}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
