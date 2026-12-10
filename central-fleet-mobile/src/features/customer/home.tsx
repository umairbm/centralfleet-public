import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, ScreenHeader, SectionHeader, styles } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { BrandBar } from '../../components/brand-logo';
import { colors, radius } from '../../design/theme';
import { useIsOnline } from '../loads/queries';
import { greeting } from '../../lib/format';
import { useCustomerHome } from './queries';
import { OrderCard } from './components';
import { moneyCad } from '../../api/customer';

import { t, tn } from '../../i18n';
/**
 * Customer "Today": four live counts, quotes waiting for an answer and the latest active orders.
 * One request (/api/mobile/v1/customer/home); the Orders and Quotes tabs load their lists only when opened.
 */
export function CustomerHome() {
  const home = useCustomerHome(); const online = useIsOnline(); const demo = Boolean(useAuth().session?.demo);
  const h = home.data;
  const firstName = h?.contact_name?.split(' ')[0];
  const companies = h?.organizations ?? [];
  const companyNames = new Map(companies.map(org => [org.id, org.company_name]));
  const activeCompany = companyNames.get(h?.active_organization_id ?? '');
  const c = h?.counts; const waiting = h?.quotes_waiting ?? 0; const latest = h?.latest_orders;
  const tiles = [
    { n: c?.needs_carrier, label: t('Being scheduled'), filter: 'active' },
    { n: c?.in_transit, label: t('In transit'), filter: 'active' },
    { n: c?.late, label: t('Late'), filter: 'active' },
    { n: c?.completed, label: t('Delivered'), filter: 'delivered' },
  ] as const;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => void home.refetch()} tintColor={colors.brand} />}>
      <BrandBar account="Customer" />
      <ScreenHeader title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={companies.length > 1 ? activeCompany ? t('{0} · {1} dealerships', [activeCompany, companies.length]) : t('{0} dealerships', [companies.length]) : activeCompany ?? ' '} />
      {demo && <Notice tone="info" message={t('Demo dealership · Sample orders, quotes and invoices. Nothing you do here is sent.')} />}
      {!online && !demo && <Notice tone="warning" message={t('You are offline. Showing the last loaded information.')} />}

      <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
        <AppText tone="label" style={{ color: colors.onDeep }}>{t('Your vehicles at a glance')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tiles.map(tile => <Pressable key={tile.label} accessibilityRole="button" accessibilityLabel={t('{0} {1}. Show orders', [tile.n ?? t('Loading'), tile.label])}
            onPress={() => router.push({ pathname: '/(workspace)/(tabs)/orders', params: { filter: tile.filter } })}
            style={({ pressed }) => ({ flexGrow: 1, flexBasis: '45%', padding: 12, borderRadius: radius.md, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' })}>
            <AppText tone="title" style={{ color: tile.label === t('Late') && tile.n ? '#ffb4a8' : '#fff' }}>{tile.n ?? '—'}</AppText>
            <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{tile.label}</AppText>
          </Pressable>)}
        </View>
      </Card>
      <Button title={t('Request transport')} icon="add-circle-outline" onPress={() => router.push('/(workspace)/book')} />

      {(h?.invoices_overdue ?? 0) > 0 && <Notice tone="danger" title={t('Overdue')}
        message={tn(h!.invoices_overdue!, '{0} invoice is overdue: {1}.', '{0} invoices are overdue: {1}.', [moneyCad(h!.overdue_owing ?? null)])}>
        <View style={[styles.row, { gap: 8 }]}>
          <Button compact title={t('Pay now')} icon="card-outline" onPress={() => router.push('/(workspace)/balance')} />
          <Button compact variant="ghost" title={t('Invoices')} onPress={() => router.push('/(workspace)/invoices')} />
        </View>
      </Notice>}
      {(h?.invoices_overdue ?? 0) === 0 && (h?.balance_owing ?? 0) > 0 && <Notice tone="info" title={t('Balance owing')}
        message={tn(h!.invoices_open ?? 0, '{0} invoice to pay: {1}.', '{0} invoices to pay: {1}.', [moneyCad(h!.balance_owing ?? null)])}>
        <Button compact variant="ghost" title={t('Pay now')} onPress={() => router.push('/(workspace)/balance')} />
      </Notice>}
      {waiting > 0 && <Notice tone="warning" title={t('Prices ready for you')}
        message={tn(waiting, '{0} quote is waiting for your answer.', '{0} quotes are waiting for your answer.')}>
        <Button compact variant="ghost" title={t('Review quotes')} onPress={() => router.push({ pathname: '/(workspace)/(tabs)/quotes', params: { filter: 'pending_response' } })} />
      </Notice>}

      <SectionHeader title={t('Latest active orders')} action={(h?.active_total ?? 0) > (latest?.length ?? 0) ? <Button compact variant="ghost" title={t('See all {0}', [h!.active_total])} onPress={() => router.push({ pathname: '/(workspace)/(tabs)/orders', params: { filter: 'active' } })} /> : undefined} />
      {home.isPending && <><CardSkeleton /><CardSkeleton /></>}
      {home.isError && <><Notice error message={t('Could not load your orders. Check your connection and try again.')} /><Button title={t('Try again')} secondary icon="refresh" onPress={() => void home.refetch()} /></>}
      {latest && latest.length === 0 && <Card><EmptyState icon="checkmark-done-circle-outline" title={t('Nothing on the road')} message={t('You have no active orders right now.')} /></Card>}
      {latest?.map(order => <OrderCard key={order.id} order={order} company={companies.length > 1 ? companyNames.get(order.customer_id) : null} />)}
    </ScrollView>
  </SafeAreaView>;
}
