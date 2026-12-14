import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, ConfirmDialog, EmptyState, ListRow, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useQuote, useStaffMe, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import { OpenOnWeb } from '../../../features/staff/hub';
import { QuoteFiles, QuoteNotes } from '../../../features/staff/quote-extras';
import {
  buildRoutePath, canChooseCarrier, canDeleteQuote, canEditLane, canEditVehicles, convertPath, convertProblem, excludeCarrierPath, QUOTE_ACTION_LABEL, QUOTE_STATUS_CHANGE, quoteActions, quoteMargin,
  QUOTES_MANAGE, quoteNextStep, quotePath, quoteStatusLabel, quoteStatusTone, rateQuotePath, rateTotal, visibleRates, type QuoteAction, type QuoteDetail, type RateQuote,
} from '../../../api/staff-quotes';
import { telHref, words } from '../../../api/staff';
import { moneyCad } from '../../../api/customer';
import { formatDay, place, timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
type Dialog = { kind: 'delete' } | { kind: 'status'; action: QuoteAction } | { kind: 'build_route' } | { kind: 'convert' } | { kind: 'choose'; rate: RateQuote } | { kind: 'exclude'; rate: RateQuote };
const STATUS_DIALOG: Partial<Record<QuoteAction, { title: string; message: string; destructive?: boolean }>> = {
  start_shopping: { title: 'Start shopping?', message: 'The quote moves to Shopping while you collect carrier rates.' },
  confirm_acceptance: { title: 'Confirm the customer accepted?', message: 'The quote moves to Accepted and the chosen carrier is locked. Then convert it to orders.' },
  reopen: { title: 'Reopen this quote?', message: 'The quote goes back to New.' },
  cancel: { title: 'Cancel this quote?', message: 'The quote is marked cancelled. It can be reopened later.', destructive: true },
};

/**
 * One quote for staff (web /admin/quotes/[id]): status and next step, customer, lane, vehicles and prices, carrier rates
 * (choose, exclude, log a rate), and the web's step buttons: build route, start shopping, send quote, confirm acceptance,
 * convert to orders, cancel/reopen, exceptions. The server re-checks every change; status changes carry the status
 * this screen showed, so a quote someone else moved is not changed again.
 */
export default function StaffQuote() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuote(id); const me = useStaffMe();
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Quote') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (detail.isError || !detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Quote') }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void detail.refetch()} />} /></ScrollView>;
  return <QuoteScreen quote={detail.data.inquiry} permissions={me.data?.permissions ?? []} refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} />;
}

function QuoteScreen({ quote, permissions, refreshing, onRefresh }: { quote: QuoteDetail; permissions: string[]; refreshing: boolean; onRefresh(): void }) {
  const [dialog, setDialog] = useState<Dialog | null>(null); const [error, setError] = useState<string | null>(null);
  const [notifyCustomer, setNotifyCustomer] = useState(true); const [notifyCarrier, setNotifyCarrier] = useState(true);
  const { primary, secondary } = quoteActions(quote, permissions);
  const choose = canChooseCarrier(quote, permissions);
  const rates = visibleRates(quote); const margin = quoteMargin(quote);
  const editVehicles = canEditVehicles(quote, permissions); const manage = permissions.includes(QUOTES_MANAGE);
  const open = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };

  const status = useStaffWrite<QuoteAction>({
    run: (api, action) => api.write('PATCH', quotePath(quote.id), { status: QUOTE_STATUS_CHANGE[action], expected_status: quote.status }),
    success: (_, action) => t('{0}: done.', [t(QUOTE_ACTION_LABEL[action])]),
  });
  const route = useStaffWrite<void, { message?: string }>({ run: api => api.write('POST', buildRoutePath(quote.id), { status_on_success: 'shopping' }), success: out => out?.message ?? t('Route built. The quote is now being shopped.') });
  const convert = useStaffWrite<void, { message?: string; created_order_ids?: string[] }>({
    run: api => api.write('POST', convertPath(quote.id), { notify_customer: notifyCustomer, notify_carrier: notifyCarrier }),
    success: out => out?.message ?? tn(out?.created_order_ids?.length ?? 0, 'Quote converted. {0} order created.', 'Quote converted. {0} orders created.'),
  });
  const pick = useStaffWrite<RateQuote>({ run: (api, rate) => api.write('PATCH', rateQuotePath(quote.id, rate.id), { selected: true }), success: (_, rate) => t('{0} chosen for this quote.', [rate.carrier_name]) });
  const exclude = useStaffWrite<RateQuote>({ run: (api, rate) => api.write('POST', excludeCarrierPath(quote.id), { carrier_id: rate.carrier_id }), success: (_, rate) => t('{0} is excluded from this quote.', [rate.carrier_name]) });
  const remove = useStaffWrite<void>({ run: api => api.write('DELETE', quotePath(quote.id)), success: t('Quote deleted.') });
  const writes = [status, route, convert, pick, exclude, remove]; const busy = writes.some(w => w.pending);
  const last = writes.find(w => w.message || w.error) ?? status;

  function start(action: QuoteAction) {
    writes.forEach(w => w.reset()); setError(null);
    if (action === 'send_quote' || action === 'resend_quote') router.push({ pathname: '/(workspace)/staff-quotes/[id]/send', params: { id: quote.id } });
    else if (action === 'manual_rate') router.push({ pathname: '/(workspace)/staff-quotes/[id]/rate', params: { id: quote.id } });
    else if (action === 'report_exception' || action === 'resolve_exception') router.push({ pathname: '/(workspace)/staff-quotes/[id]/exception', params: { id: quote.id, mode: action === 'resolve_exception' ? 'resolve' : 'report' } });
    else if (action === 'build_route') setDialog({ kind: 'build_route' });
    else if (action === 'convert') { const problem = convertProblem(quote.vehicles); if (problem) { setError(problem); return; } setNotifyCustomer(true); setNotifyCarrier(true); setDialog({ kind: 'convert' }); }
    else setDialog({ kind: 'status', action });
  }
  async function confirm() {
    if (!dialog) return;
    const done = dialog.kind === 'status' ? await status.submit(dialog.action) : dialog.kind === 'build_route' ? await route.submit()
      : dialog.kind === 'convert' ? await convert.submit() : dialog.kind === 'delete' ? await remove.submit() : dialog.kind === 'choose' ? await pick.submit(dialog.rate) : await exclude.submit(dialog.rate);
    if (done !== undefined && dialog.kind === 'delete') { setDialog(null); router.replace('/(workspace)/(tabs)/staff-quotes'); return; }
    if (done !== undefined) setDialog(null);
  }
  const active = dialog?.kind === 'delete' ? remove : dialog?.kind === 'status' ? status : dialog?.kind === 'build_route' ? route : dialog?.kind === 'convert' ? convert : dialog?.kind === 'choose' ? pick : exclude;
  const text = dialog?.kind === 'delete' ? { title: 'Delete this quote?', message: 'It is removed from the quotes list, the customer\'s quote is cancelled and open carrier rate requests are closed.', destructive: true }
    : dialog?.kind === 'status' ? STATUS_DIALOG[dialog.action]!
    : dialog?.kind === 'build_route' ? { title: 'Build the route?', message: 'Finds or creates the lane route for this quote and starts shopping for rates.' }
      : dialog?.kind === 'convert' ? { title: 'Convert to orders?', message: 'One order per vehicle, with the chosen carrier and the customer prices. This cannot be undone here.' }
        : dialog?.kind === 'choose' ? { title: 'Choose this carrier?', message: 'Its rates become the carrier cost on every vehicle of this quote.' }
          : { title: 'Exclude this carrier?', message: 'Its rate is hidden and it cannot be chosen for this quote.', destructive: true };

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: quote.id }} />
    {quote.exception && <Notice tone="warning" title={t('On hold: exception reported')}
      message={[quote.exception.reason, [quote.exception.reported_by, timeAgo(quote.exception.reported_at)].filter(Boolean).join(' · ')].filter(Boolean).join('\n')} />}

    <Card style={{ gap: 10 }} testID="quote-status">
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label" selectable>{quote.id}</AppText><Pill label={quoteStatusLabel(quote.status)} tone={quoteStatusTone(quote.status)} /></View>
      <AppText>{quoteNextStep(quote)}</AppText>
      {primary && <Button title={t(QUOTE_ACTION_LABEL[primary])} icon="arrow-forward" disabled={busy} onPress={() => start(primary)} />}
      {secondary.length > 0 && <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        {secondary.map(action => <Button key={action} compact variant={action === 'cancel' ? 'danger' : 'secondary'} title={t(QUOTE_ACTION_LABEL[action])} disabled={busy} onPress={() => start(action)} />)}
      </View>}
      {error && <Notice error message={error} />}
      {!dialog && <WriteOutcome write={last} onRefresh={onRefresh} />}
    </Card>

    <Card style={{ gap: 8 }}>
      <AppText tone="label">{t('Customer')}</AppText>
      <AppText tone="subheading" selectable>{quote.customer.company_name}</AppText>
      {(quote.customer.contact_name || quote.customer.contact_phone || quote.customer.contact_email) && <AppText tone="muted" selectable>
        {[quote.customer.contact_name, quote.customer.contact_phone, quote.customer.contact_email].filter(Boolean).join(' · ')}</AppText>}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
        {quote.customer.contact_phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(quote.customer.contact_phone!))} />}
        {quote.customer.contact_email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => open('mailto:' + quote.customer.contact_email)} />}
      </View>
    </Card>

    <Card style={{ gap: 6 }}>
      <AppText tone="label">{t('Lane')}</AppText>
      <AppText tone="subheading">{place(quote.pickup_city, quote.pickup_province)} → {place(quote.delivery_city, quote.delivery_province)}</AppText>
      {(quote.pickup_address || quote.delivery_address) && <AppText tone="muted" selectable>{[quote.pickup_address, quote.delivery_address].filter(Boolean).join(' → ')}</AppText>}
      <AppText tone="caption">{[quote.preferred_date ? t('Ready {0}', [formatDay(quote.preferred_date)]) : null, quote.route ? t('Route {0}', [quote.route.name]) : t('No route yet')].filter(Boolean).join(' · ')}</AppText>
      {canEditLane(quote, permissions) && <Button compact variant="ghost" title={t('Edit addresses')} icon="create-outline" onPress={() => router.push({ pathname: '/(workspace)/staff-quotes/[id]/lane', params: { id: quote.id } })} />}
    </Card>

    <SectionHeader title={tn(quote.vehicles.length, '{0} vehicle', '{0} vehicles')} />
    <Card style={{ gap: 12 }} testID="quote-vehicles">
      {quote.vehicles.length === 0 && <AppText tone="muted">{t('No vehicles on this quote yet.')}</AppText>}
      {quote.vehicles.map(vehicle => <View key={vehicle.id} style={{ gap: 2 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1, fontWeight: '600' }}>{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || words(vehicle.vehicle_type)}</AppText>
          <AppText style={{ fontWeight: '600' }}>{vehicle.quoted_price != null ? moneyCad(vehicle.quoted_price) : t('No price yet')}</AppText>
        </View>
        <AppText tone="caption">{[words(vehicle.vehicle_type), vehicle.condition === 'non_running' ? t('Not running') : null, vehicle.transport_type ? words(vehicle.transport_type) : null,
          vehicle.vin ? t('VIN {0}', [vehicle.vin]) : t('No VIN'), vehicle.quoted_carrier_cost != null ? t('Carrier {0}', [moneyCad(vehicle.quoted_carrier_cost)]) : null].filter(Boolean).join(' · ')}</AppText>
        {editVehicles && <Button compact variant="ghost" title={t('Edit vehicle')} icon="create-outline"
          onPress={() => router.push({ pathname: '/(workspace)/staff-quotes/[id]/vehicle', params: { id: quote.id, vehicleId: vehicle.id } })} />}
        {vehicle.converted_order_id && <Button compact variant="ghost" title={t('Order {0}', [vehicle.converted_order_id])} icon="open-outline"
          onPress={() => router.push({ pathname: '/(workspace)/board/[id]', params: { id: vehicle.converted_order_id! } })} />}
      </View>)}
      {editVehicles && <Button compact secondary title={t('Add vehicle')} icon="add" onPress={() => router.push({ pathname: '/(workspace)/staff-quotes/[id]/vehicle', params: { id: quote.id } })} />}
      {(quote.total_quoted_price != null || quote.total_carrier_cost != null) && <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
        <Row label={t('Customer total')} value={quote.total_quoted_price != null ? moneyCad(quote.total_quoted_price) : '—'} />
        <Row label={t('Carrier cost')} value={quote.total_carrier_cost != null ? moneyCad(quote.total_carrier_cost) : '—'} />
        {margin != null && <Row label={t('Margin')} value={moneyCad(margin)} strong />}
      </View>}
    </Card>

    <SectionHeader title={t('Carrier rates')} />
    <Card style={{ gap: 12 }} testID="quote-rates">
      {rates.length === 0 && <AppText tone="muted">{quote.route_id ? t('No carrier rates yet. Log one when a carrier gives you a price.') : t('Build the route first, then collect carrier rates.')}</AppText>}
      {rates.map(rate => { const total = rateTotal(rate, quote.vehicles); return <View key={rate.id} style={{ gap: 4 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>{rate.carrier_name}</AppText>
          {rate.selected && <Pill label={t('Chosen')} tone="success" icon="checkmark" />}
        </View>
        <AppText>{total != null ? t('{0} for this quote', [moneyCad(total)]) : t('No rate for every vehicle type')}</AppText>
        <AppText tone="caption">{[rate.transit_estimate ? t('Transit {0}', [rate.transit_estimate]) : null, rate.valid_until ? t('Valid until {0}', [formatDay(rate.valid_until)]) : null,
          words(rate.received_via), timeAgo(rate.logged_at)].filter(Boolean).join(' · ')}</AppText>
        {rate.notes && <AppText tone="muted">{rate.notes}</AppText>}
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          {rate.carrier_contact_phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(rate.carrier_contact_phone!))} />}
          {choose && !rate.selected && <Button compact variant="secondary" title={t('Choose')} icon="checkmark-circle-outline" disabled={busy}
            onPress={() => { writes.forEach(w => w.reset()); setDialog({ kind: 'choose', rate }); }} />}
          {choose && !rate.selected && <Button compact variant="ghost" title={t('Exclude')} icon="remove-circle-outline" disabled={busy}
            onPress={() => { writes.forEach(w => w.reset()); setDialog({ kind: 'exclude', rate }); }} />}
        </View>
      </View>; })}
      {quote.excluded_carrier_ids.length > 0 && <AppText tone="caption">{tn(quote.excluded_carrier_ids.length, '{0} carrier excluded from this quote.', '{0} carriers excluded from this quote.')}</AppText>}
    </Card>

    <QuoteNotes quote={quote} manage={manage} />
    <QuoteFiles quote={quote} manage={manage} />

    {quote.converted_order_ids.length > 0 && <Card style={{ gap: 4, paddingVertical: 6 }}>
      {quote.converted_order_ids.map(orderId => <ListRow key={orderId} icon="cube-outline" title={t('Order {0}', [orderId])} subtitle={t('Created from this quote')}
        onPress={() => router.push({ pathname: '/(workspace)/board/[id]', params: { id: orderId } })} />)}
    </Card>}

    <Card style={{ gap: 6 }}>
      <AppText tone="caption">{t('Requesting rates from many carriers, route setup and the sales rep are on the web admin.')}</AppText>
      <OpenOnWeb path={`/admin/quotes/${encodeURIComponent(quote.id)}`} onError={setError} />
      {canDeleteQuote(quote, permissions) && <Button compact variant="danger" title={t('Delete quote')} icon="trash-outline" disabled={busy}
        onPress={() => { writes.forEach(w => w.reset()); setDialog({ kind: 'delete' }); }} />}
    </Card>

    {dialog && <ConfirmDialog visible title={t(text.title)} message={t(text.message)} destructive={text.destructive} busy={active.pending}
      confirmLabel={dialog.kind === 'delete' ? t('Delete quote') : dialog.kind === 'status' ? t(QUOTE_ACTION_LABEL[dialog.action]) : dialog.kind === 'build_route' ? t('Build route') : dialog.kind === 'convert' ? t('Convert')
        : dialog.kind === 'choose' ? t('Choose') : t('Exclude')}
      onConfirm={() => void confirm()} onCancel={() => setDialog(null)}>
      {(dialog.kind === 'choose' || dialog.kind === 'exclude') && <AppText style={{ fontWeight: '600' }}>{dialog.rate.carrier_name}</AppText>}
      {dialog.kind === 'convert' && <View style={{ gap: 4 }}>
        <Checkbox label={t('Email the customer the order confirmation')} checked={notifyCustomer} disabled={convert.pending} onPress={() => setNotifyCustomer(v => !v)} />
        <Checkbox label={t('Email the carrier the acceptance request')} checked={notifyCarrier} disabled={convert.pending} onPress={() => setNotifyCarrier(v => !v)} />
      </View>}
      <WriteOutcome write={{ ...active, message: null }} onRefresh={() => { setDialog(null); onRefresh(); }} />
    </ConfirmDialog>}
  </ScrollView>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="muted">{label}</AppText><AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText></View>;
}
