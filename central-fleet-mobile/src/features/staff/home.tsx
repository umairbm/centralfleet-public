import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { BrandBar } from '../../components/brand-logo';
import { colors, radius } from '../../design/theme';
import { useIsOnline } from '../loads/queries';
import { greeting } from '../../lib/format';
import { can, type BoardStage } from '../../api/staff';
import { useBoardCounts, useBoardGlance, useSmsUnread, useStaffMe, useStaffNotifications } from './queries';
import { StaffOrderCard } from './components';

import { t } from '../../i18n';
const showBoard = (stage: BoardStage) => router.push({ pathname: '/(workspace)/(tabs)/board', params: { stage } });

/** Staff "Today": the order board counts and what needs attention first (late, then unassigned). Four small requests. */
export function StaffHome() {
  const me = useStaffMe(); const online = useIsOnline(); const demo = Boolean(useAuth().session?.demo);
  const orders = can(me.data, 'orders.view');
  const counts = useBoardCounts(); const late = useBoardGlance('late', 3); const unassigned = useBoardGlance('needs_carrier', 3);
  const c = counts.data;
  const tiles: { n?: number; label: string; stage: BoardStage; alert?: boolean }[] = [
    { n: c?.needs_carrier, label: t('Unassigned'), stage: 'needs_carrier', alert: true },
    { n: c?.dispatched, label: t('Dispatched'), stage: 'dispatched' },
    { n: c?.awaiting_pickup, label: t('Awaiting pickup'), stage: 'awaiting_pickup' },
    { n: c?.in_transit, label: t('In transit'), stage: 'in_transit' },
    { n: c?.late, label: t('Late'), stage: 'late', alert: true },
    { n: c?.exceptions, label: t('Exceptions'), stage: 'exceptions', alert: true },
  ];
  const refresh = () => { void me.refetch(); void counts.refetch(); void late.refetch(); void unassigned.refetch(); };
  const firstName = me.data?.staff.name.split(' ')[0];
  const texts = can(me.data, 'dashboard.view');
  const notes = useStaffNotifications(120_000); const smsUnread = useSmsUnread();
  const newNotes = notes.data?.unread_total ?? 0; const newTexts = texts ? smsUnread.data?.unread ?? 0 : 0;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={counts.isRefetching || late.isRefetching} onRefresh={refresh} tintColor={colors.brand} />}>
      <BrandBar account="Staff" />
      <ScreenHeader title={`${greeting()}${firstName ? `, ${firstName}` : ''}`} subtitle={me.data?.staff.role_label ?? ' '} />
      {demo && <Notice tone="info" message={t('Demo staff workspace · Sample orders and carriers. Nothing you do here is sent.')} />}
      {!online && !demo && <Notice tone="warning" message={t('You are offline. Showing the last loaded information.')} />}
      {me.isError && <><Notice error message={t('Could not load your staff account. Check your connection and try again.')} /><Button title={t('Try again')} secondary icon="refresh" onPress={refresh} /></>}
      {me.isPending && <><CardSkeleton /><CardSkeleton /></>}
      {me.data && <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button compact secondary style={{ flex: 1 }} icon="notifications-outline" title={newNotes ? t('Notifications ({0})', [newNotes]) : t('Notifications')}
          onPress={() => router.push('/(workspace)/staff-notifications')} />
        {texts && <Button compact secondary style={{ flex: 1 }} icon="chatbubbles-outline" title={newTexts ? t('Texts ({0})', [newTexts]) : t('Texts')}
          onPress={() => router.push('/(workspace)/staff-messages')} />}
      </View>}

      {me.data && !orders && <Card><EmptyState icon="briefcase-outline" title={t('Nothing to show on the phone yet')}
        message={t('Your role ({0}) does not include orders. Please use the web admin for your work.', [me.data.staff.role_label])} /></Card>}

      {orders && <>
        <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
          <AppText tone="label" style={{ color: colors.onDeep }}>{t('Order board')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tiles.map(tile => <Pressable key={tile.label} accessibilityRole="button" accessibilityLabel={t('{0} {1}. Show orders', [tile.n ?? t('Loading'), tile.label])} onPress={() => showBoard(tile.stage)}
              style={({ pressed }) => ({ flexGrow: 1, flexBasis: '30%', padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
              <AppText tone="title" style={{ color: tile.alert && tile.n ? '#ffb4a8' : '#fff' }}>{tile.n ?? '—'}</AppText>
              <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{tile.label}</AppText>
            </Pressable>)}
          </View>
        </Card>
        {(counts.isError || late.isError) && <Notice error message={t('Could not load the board. Pull down to try again.')} />}

        <SectionHeader title={t('Late')} action={(c?.late ?? 0) > 3 ? <Button compact variant="ghost" title={t('See all')} onPress={() => showBoard('late')} /> : undefined} />
        {late.isPending && <CardSkeleton />}
        {late.data && late.data.orders.length === 0 && <Notice tone="success" message={t('No late orders. Nice work.')} />}
        {late.data?.orders.map(order => <StaffOrderCard key={order.id} order={order} />)}

        <SectionHeader title={t('Needs a carrier')} action={(c?.needs_carrier ?? 0) > 3 ? <Button compact variant="ghost" title={t('See all')} onPress={() => showBoard('needs_carrier')} /> : undefined} />
        {unassigned.isPending && <CardSkeleton />}
        {unassigned.isError && <Notice error message={t('Could not load unassigned orders.')} />}
        {unassigned.data && unassigned.data.orders.length === 0 && <Notice tone="success" message={t('Every order has a carrier.')} />}
        {unassigned.data?.orders.map(order => <StaffOrderCard key={order.id} order={order} />)}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
