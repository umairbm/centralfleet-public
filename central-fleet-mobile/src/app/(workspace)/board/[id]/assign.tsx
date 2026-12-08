import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, TextField, styles } from '../../../../components/ui';
import { colors, radius } from '../../../../design/theme';
import { errorMessage } from '../../../../features/auth/provider';
import { useAssignableCarriers, useRouteMatch, useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { moneyCad } from '../../../../api/customer';
import {
  assignProblem, exceptionTypeLabel, marginOf, orderActions, parseRate, resolveBody, words,
  type AssignInput, type ResolveBody, type RouteOption, type StaffCarrier,
} from '../../../../api/staff';
import { place, vehicleTitle } from '../../../../lib/format';

import { t } from '../../../../i18n';
type Choice = { id: string; name: string; note?: string | null };
const rateText = (value: number | null | undefined) => (value != null && value > 0 ? String(value) : '');

/**
 * Assign or change the carrier (web: Assign carrier / Change carrier). Lane suggestions with their rates come
 * first, as on the web, then a search of active carriers. Both rates are required; the server re-checks the
 * carrier (active, insurance, agreement) and that the order has not changed since this screen opened.
 */
export default function AssignCarrier() {
  // resolve: an open exception this assignment fixes (from Resolve exception > Reassign carrier); note: its resolution note.
  const { id = '', resolve = '', note: resolveNote = '' } = useLocalSearchParams<{ id: string; resolve?: string; note?: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe();
  const order = detail.data?.order;
  const match = useRouteMatch(order);
  // Searches once typing pauses (350 ms, like the Carriers tab), not once per letter.
  const [search, setSearch] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const carriers = useAssignableCarriers(q, q.length >= 2);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [carrierRate, setCarrierRate] = useState(''); const [customerRate, setCustomerRate] = useState('');
  const [notify, setNotify] = useState(true); const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const [resolution, setResolution] = useState<ResolveBody | null>(null);

  const write = useStaffWrite<AssignInput>({
    run: (api, body) => api.write('POST', `/api/admin/orders/${encodeURIComponent(id)}/assign-carrier`, body),
    success: (_, input) => input.notify_carrier ? t('{0} is on this order now and has been asked to accept it.', [choice?.name ?? t('The carrier')]) : t('{0} is on this order now (no email sent).', [choice?.name ?? t('The carrier')]),
  });
  // Second step when fixing an exception (web: reassign, then resolve with reassigned_carrier and the new rate).
  const resolveWrite = useStaffWrite<ResolveBody>({
    run: (api, body) => api.write('PATCH', `/api/admin/exceptions/${encodeURIComponent(resolve)}/resolve`, body),
    success: t('Exception resolved.'),
  });

  if (detail.isPending || me.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Assign carrier') }} /><CardSkeleton /></ScrollView>;
  if (!order || !me.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Assign carrier') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : me.error ? errorMessage(me.error) : t('This order could not be found.')} /></ScrollView>;

  const changing = Boolean(order.carrier_id);
  const title = changing ? t('Change carrier') : t('Assign carrier');
  const fixing = resolve ? detail.data!.exceptions.find(item => String(item.id) === resolve) : undefined;
  // Fixing a carrier exception: the web assigns straight from the resolve dialog, whatever blocks the order buttons.
  const allowed = fixing && (fixing.status === 'open' || resolution) ? { action: 'change_carrier' as const, blocked: false }
    : orderActions(order, me.data.permissions, detail.data!.exceptions).find(item => item.action === 'assign_carrier' || item.action === 'change_carrier');
  const problem = assignProblem({ carrierId: choice?.id ?? null, carrierRate, customerRate });
  const margin = marginOf(parseRate(carrierRate), parseRate(customerRate));
  const options = match.data?.route_match?.route_options ?? [];
  const history = match.data?.historical_lane;

  function pick(next: Choice, rates?: RouteOption['pricing']) {
    write.reset(); setDone(false); setChoice(next);
    setCarrierRate(rateText(rates?.carrier_rate ?? order!.carrier_cost));
    setCustomerRate(rateText(rates?.customer_rate || order!.customer_price));
  }
  async function send() {
    if (!choice || problem) return;
    const result = await write.submit({
      carrier_id: choice.id, carrier_rate: parseRate(carrierRate)!, customer_rate: parseRate(customerRate)!, notify_carrier: notify,
      expected_status: order!.status, expected_carrier_id: order!.carrier_id,
    });
    setConfirming(false);
    if (result === undefined) return;
    setDone(true);
    if (fixing) {
      const body = resolveBody('reassigned_carrier', resolveNote || t('Carrier reassigned from route options.'), { carrierId: choice.id, carrierRate: parseRate(carrierRate)! });
      setResolution(body);
      await resolveWrite.submit(body);
    }
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 4 }}>
        <AppText tone="label">{order.id}</AppText>
        <AppText tone="subheading">{vehicleTitle(order)}{order.vehicle_type ? ` (${words(order.vehicle_type)})` : ''}</AppText>
        <AppText tone="muted">{place(order.pickup_city, order.pickup_province)} → {place(order.delivery_city, order.delivery_province)}</AppText>
        {order.carrier_name && <AppText tone="caption">{t('Carrier now: {0}', [order.carrier_name])}</AppText>}
      </Card>

      {fixing && <Notice tone="info" title={t('Fixing: {0}', [exceptionTypeLabel(fixing.type)])}
        message={t('After the carrier is assigned, the exception is resolved as "Carrier reassigned".')} />}
      {done ? <>
        <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />
        {resolution && (resolveWrite.pending ? <Notice tone="info" message={t('Resolving the exception...')} />
          : resolveWrite.error ? <Notice error title={t('The carrier is assigned, but the exception is still open.')} message={resolveWrite.error}>
            <Button compact variant="ghost" title={t('Resolve the exception again')} icon="refresh" onPress={() => void resolveWrite.submit(resolution)} />
          </Notice>
          : <WriteOutcome write={resolveWrite} onRefresh={() => void detail.refetch()} />)}
        <Button title={t('Back to the order')} icon="arrow-back" onPress={() => resolve ? router.dismissTo({ pathname: '/(workspace)/board/[id]', params: { id } }) : router.back()} />
      </> : !allowed ? <Notice tone="warning" message={t('This order cannot take a carrier change in its current status. Go back and refresh the order.')} />
        : allowed.blocked ? <Notice tone="warning" message={t('Resolve the blocking exceptions on the order before assigning a carrier.')} />
        : <>
          <SectionHeader title={t('Suggested for this lane')} />
          {match.isPending && match.fetchStatus !== 'idle' ? <CardSkeleton />
            : match.isError ? <Notice error message={errorMessage(match.error)} />
            : options.length === 0 ? <AppText tone="muted">{t('No carrier has a saved rate for this lane and vehicle type. Search below.')}</AppText>
            : <Card style={{ gap: 6, paddingVertical: 8 }}>
              {match.data?.route_match?.route.name && <AppText tone="caption">{match.data.route_match.via_zone ? t('Zone lane ') : t('Route ')}{match.data.route_match.route.name}</AppText>}
              {options.map(option => <Option key={option.id} selected={choice?.id === option.carrier_id} current={option.carrier_id === order.carrier_id}
                title={option.carrier_name} badge={option.is_default ? t('Last used') : null}
                subtitle={t('Carrier {0} · Customer {1}', [moneyCad(option.pricing.carrier_rate), moneyCad(option.pricing.customer_rate)])}
                onPress={() => pick({ id: option.carrier_id, name: option.carrier_name }, option.pricing)} />)}
            </Card>}
          {history && <AppText tone="caption">{t('{0} delivered {1}: carrier paid {2} and customer charged {3} on average.', [history.count, history.zone_lane ? t('between these zones ({0})', [history.zone_lane]) : t('on this lane'), moneyCad(history.avgCarrier), moneyCad(history.avgCustomer)])}</AppText>}

          <SectionHeader title={t('Or find a carrier')} />
          <TextField label={t('Search active carriers')} value={search} onChangeText={setSearch} placeholder={t('Name, DOT, MC or city')} autoCorrect={false} returnKeyType="search" />
          {q.length >= 2 && (carriers.isPending ? <CardSkeleton />
            : carriers.isError ? <Notice error message={errorMessage(carriers.error)} />
            : (carriers.data?.carriers.length ?? 0) === 0 ? <AppText tone="muted">{t('No active carrier matches “{0}”.', [q])}</AppText>
            : <Card style={{ gap: 6, paddingVertical: 8 }}>{carriers.data!.carriers.map((carrier: StaffCarrier) => <Option key={carrier.id}
              selected={choice?.id === carrier.id} current={carrier.id === order.carrier_id} title={carrier.company_name}
              badge={carrier.insurance_status === 'expired' ? t('Insurance expired') : null}
              subtitle={[place(carrier.city, carrier.province), carrier.dot_number ? `DOT ${carrier.dot_number}` : null, `${carrier.active_loads} active`].filter(Boolean).join(' · ')}
              onPress={() => pick({ id: carrier.id, name: carrier.company_name, note: carrier.insurance_status === 'expired' ? t('Insurance expired: the server allows it only with both rates entered.') : null })} />)}
              {carriers.data!.total > carriers.data!.carriers.length && <AppText tone="caption">{t('Showing {0} of {1}. Type more to narrow it down.', [carriers.data!.carriers.length, carriers.data!.total])}</AppText>}
            </Card>)}

          {choice && <Card style={{ gap: 10 }} testID="assign-rates">
            <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{t('Rates for {0}', [choice.name])}</AppText><Pill label={t('Selected')} tone="success" /></View>
            {choice.note && <Notice tone="warning" message={choice.note} />}
            <TextField label={t('Carrier rate (CAD)')} value={carrierRate} onChangeText={setCarrierRate} keyboardType="decimal-pad" placeholder="0.00" editable={!write.pending} />
            <TextField label={t('Customer rate (CAD)')} value={customerRate} onChangeText={setCustomerRate} keyboardType="decimal-pad" placeholder="0.00" editable={!write.pending} />
            {margin && <AppText tone={margin.amount < 0 ? 'body' : 'muted'} style={margin.amount < 0 ? { color: colors.danger, fontWeight: '700' } : undefined}>
              {margin.amount < 0 ? t('Margin {0} ({1}%) — below cost', [moneyCad(margin.amount), margin.percent]) : t('Margin {0} ({1}%)', [moneyCad(margin.amount), margin.percent])}</AppText>}
            <Checkbox label={t('Email the carrier to accept the load')} checked={notify} disabled={write.pending} onPress={() => setNotify(v => !v)} />
            {problem && (carrierRate || customerRate) ? <AppText tone="caption" style={{ color: colors.danger }}>{problem}</AppText> : null}
            {!confirming && <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />}
            <Button title={title} icon="checkmark" disabled={Boolean(problem) || write.pending || choice.id === order.carrier_id} onPress={() => { write.reset(); setConfirming(true); }} />
            {choice.id === order.carrier_id && <AppText tone="caption">{t('This carrier is already on the order.')}</AppText>}
          </Card>}
        </>}
    </ScrollView>

    {confirming && choice && <ConfirmDialog visible title={`${title}?`} confirmLabel={title} busy={write.pending}
      message={(notify ? t('{0}: carrier {1}, customer {2}. The order goes to Dispatched and waits for the carrier to accept; the carrier is emailed.', [choice.name, moneyCad(parseRate(carrierRate)), moneyCad(parseRate(customerRate))]) : t('{0}: carrier {1}, customer {2}. The order goes to Dispatched and waits for the carrier to accept (no email).', [choice.name, moneyCad(parseRate(carrierRate)), moneyCad(parseRate(customerRate))])) + (changing ? ' ' + t('{0} is taken off the order.', [order.carrier_name ?? t('The current carrier')]) : '')}
      onConfirm={() => void send()} onCancel={() => setConfirming(false)}>
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setConfirming(false); void detail.refetch(); }} />
    </ConfirmDialog>}
  </KeyboardAvoidingView>;
}

function Option({ title, subtitle, badge, selected, current, onPress }: { title: string; subtitle: string; badge: string | null; selected: boolean; current: boolean; onPress(): void }) {
  return <Pressable accessibilityRole="radio" aria-checked={selected} accessibilityLabel={`${title}. ${subtitle}${current ? '. Carrier now' : ''}`} onPress={onPress}
    style={({ pressed }) => [{ padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: selected ? colors.brand : colors.border, gap: 2 },
      selected && { backgroundColor: '#f0fdf4' }, pressed && { opacity: 0.7 }]}>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
      <AppText style={{ fontWeight: '600', flex: 1 }} numberOfLines={2}>{title}</AppText>
      {current ? <Pill label={t('Carrier now')} tone="neutral" /> : badge ? <Pill label={badge} tone={badge.startsWith('Insurance') ? 'warning' : 'info'} /> : null}
    </View>
    <AppText tone="caption">{subtitle}</AppText>
  </Pressable>;
}

