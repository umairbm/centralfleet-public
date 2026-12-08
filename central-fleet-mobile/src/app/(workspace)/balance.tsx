import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { AppText, Button, Card, CardSkeleton, Checkbox, EmptyState, Notice, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { apiOrigin, errorMessage, useAuth } from '../../features/auth/provider';
import { useCardBalance, useCustomerWrite } from '../../features/customer/queries';
import { cardAmountProblem, cardTotals, safeCheckoutUrl, type CheckoutStart } from '../../features/customer/card-payment';
import { moneyCad } from '../../api/customer';
import { formatDay } from '../../lib/format';

import { t, tn } from '../../i18n';
/**
 * Pay open invoices by card (the web portal's "Pay balance"). The card is entered on Stripe's own page in the
 * phone's browser, never in the app; when the person comes back, the invoices are read again.
 */
export default function Balance() {
  const { invoice: preselect } = useLocalSearchParams<{ invoice?: string }>();
  const { session } = useAuth(); const queryClient = useQueryClient(); const balance = useCardBalance();
  const groups = balance.data?.groups ?? [];
  const [groupId, setGroupId] = useState('');
  const group = groups.find(g => g.customerId === groupId) ?? groups.find(g => g.invoices.some(i => i.id === preselect)) ?? groups[0];
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const selected = chosen ?? new Set(group?.invoices.filter(i => !preselect || i.id === preselect).map(i => i.id) ?? []);
  const [opened, setOpened] = useState(false); const [problem, setProblem] = useState<string | null>(null);
  const totals = cardTotals(group?.invoices ?? [], selected, balance.data?.feePercent ?? 0);

  const start = useCustomerWrite<{ customerId: string; invoiceIds: string[] }, CheckoutStart>({
    run: (api, body) => api.write('POST', '/api/portal/card-payments', body),
  });

  // Back from the browser: the payment may have gone through, so read the balance and the invoices again.
  const away = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && away.current) {
        away.current = false;
        void balance.refetch();
        void queryClient.invalidateQueries({ queryKey: [session?.key, 'customer'] });
      }
    });
    return () => subscription.remove();
  }, [balance, queryClient, session?.key]);

  async function pay() {
    if (!group) return;
    setProblem(null);
    const amount = cardAmountProblem(totals.subtotal); if (amount) { setProblem(amount); return; }
    const result = await start.submit({ customerId: group.customerId, invoiceIds: [...selected] });
    if (!result || session?.demo) return;
    if (!safeCheckoutUrl(result.url, apiOrigin)) { setProblem(t('The payment page address was not recognized, so it was not opened. Pay on the web portal instead.')); return; }
    try { away.current = true; await Linking.openURL(result.url); setOpened(true); }
    catch (e) { away.current = false; setProblem(errorMessage(e)); }
  }
  const toggle = (id: string) => setChosen(() => { const next = new Set(selected); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  if (balance.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Pay by card') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (balance.isError || !balance.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Pay by card') }} />
    <Notice error message={errorMessage(balance.error)}><Button compact variant="ghost" title={t('Try again')} onPress={() => void balance.refetch()} /></Notice></ScrollView>;
  if (!balance.data.ready) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Pay by card') }} />
    <Card><EmptyState icon="card-outline" title={t('Card payment is not available yet')} message={t('Pay by bank transfer or cheque as shown on the invoice. Questions: billing@centralfleet.ca.')} /></Card></ScrollView>;

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={balance.isRefetching} onRefresh={() => void balance.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: t('Pay by card') }} />
    {!group ? <Card><EmptyState icon="checkmark-circle-outline" title={t('Nothing to pay')} message={t('You have no open invoices.')} /></Card> : <>
      {groups.length > 1 && <Card style={{ gap: 0, paddingVertical: 4 }}>
        {groups.map(g => <Checkbox key={g.customerId} label={g.company} description={tn(g.invoices.length, '{0} open invoice', '{0} open invoices')}
          checked={g.customerId === group.customerId} onPress={() => { setGroupId(g.customerId); setChosen(new Set(g.invoices.map(i => i.id))); }} />)}
      </Card>}
      <AppText tone="muted">{t('Choose the invoices to pay for {0}.', [group.company])}</AppText>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {group.invoices.map(invoice => <Checkbox key={invoice.id} label={`${invoice.id} · ${moneyCad(invoice.total)}`} checked={selected.has(invoice.id)} onPress={() => toggle(invoice.id)}
          description={[invoice.vehicle, invoice.route, invoice.status === 'overdue' ? t('Overdue') : invoice.dueDate && t('Due {0}', [formatDay(invoice.dueDate)])].filter(Boolean).join(' · ')} />)}
      </Card>
      <Card style={{ gap: 6 }}>
        <Line label={t('Invoices')} value={moneyCad(totals.subtotal)} />
        <Line label={t('Card fee {0}%', [balance.data.feePercent])} value={moneyCad(totals.fee)} />
        <View style={{ height: 1, backgroundColor: colors.border }} />
        <Line label={t('You pay')} value={moneyCad(totals.total)} strong />
      </Card>
      <AppText tone="caption">{t('You enter your card on Stripe’s secure page in your browser. Bank transfer has no fee.')}</AppText>
      {problem && <Notice error message={problem} />}
      {start.error && <Notice error message={start.error} />}
      {start.message && <Notice tone="info" message={start.message} />}
      {opened && <Notice tone="info" message={t('Finish the payment in your browser, then come back here. The invoices update when Stripe confirms, which can take a minute.')} />}
      <Button title={t('Pay {0} by card', [moneyCad(totals.total)])} icon="card-outline" busy={start.pending} disabled={start.pending || selected.size === 0} onPress={() => void pay()} />
    </>}
  </ScrollView>;
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}>
    <AppText tone={strong ? undefined : 'muted'} style={strong ? { fontWeight: '700' } : undefined}>{label}</AppText>
    <AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText>
  </View>;
}
