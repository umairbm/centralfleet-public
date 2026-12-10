import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, ConfirmDialog, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { DateField } from '../../../../components/date-field';
import { errorMessage } from '../../../../features/auth/provider';
import { useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { acceptForCarrierBody, canAcceptForCarrier, type AcceptForCarrier } from '../../../../api/staff-order';
import type { StaffOrderDetail } from '../../../../api/staff';
import { localToday } from '../../../../lib/format';

import { t } from '../../../../i18n';
/**
 * Accept the carrier's quote for them (web: "Accept on behalf of carrier"), e.g. when the carrier confirmed by phone.
 * The order becomes Dispatched and the usual dispatch emails go out. The server re-checks under a lock that the
 * order is still waiting for this carrier, so a decline or another acceptance at the same moment wins.
 */
export default function AcceptForCarrierScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe();
  const write = useStaffWrite<AcceptForCarrier>({
    run: (api, body) => api.write('POST', `/api/admin/orders/${encodeURIComponent(id)}/accept-carrier-quote`, body),
    success: t('Accepted for the carrier. The order is now Dispatched and the usual dispatch emails were sent.'),
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Accept for the carrier') }} /><CardSkeleton /></ScrollView>;
  if (!detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Accept for the carrier') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')} /></ScrollView>;
  return <AcceptForm detail={detail.data} allowed={canAcceptForCarrier(detail.data.order, me.data?.permissions ?? [])} write={write} onRefresh={() => void detail.refetch()} />;
}

function AcceptForm({ detail, allowed, write, onRefresh }: { detail: StaffOrderDetail; allowed: boolean; write: ReturnType<typeof useStaffWrite<AcceptForCarrier>>; onRefresh(): void }) {
  const { order, customer, carrier } = detail;
  const [pickup, setPickup] = useState((order.estimated_pickup_date ?? '').slice(0, 10));
  const [delivery, setDelivery] = useState((order.estimated_delivery_date ?? '').slice(0, 10));
  const [note, setNote] = useState('');
  const [includeCustomer, setIncludeCustomer] = useState(false);
  const [customerName, setCustomerName] = useState(order.pickup_contact_name ?? customer?.contact_name ?? '');
  const [customerPhone, setCustomerPhone] = useState(order.pickup_contact_phone ?? customer?.contact_phone ?? '');
  const [problem, setProblem] = useState<string | null>(null); const [confirming, setConfirming] = useState(false);
  const today = localToday(); const busy = write.pending;
  const built = acceptForCarrierBody(order, { pickup, delivery, note, includeCustomer, customerName, customerPhone }, today);
  const done = Boolean(write.message);

  function review() { setProblem(null); write.reset(); if (built.problem) { setProblem(built.problem); return; } setConfirming(true); }
  async function send() { if (await write.submit(built.body) !== undefined) setConfirming(false); }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Accept for the carrier · {0}', [order.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={order.status === 'carrier_pending_acceptance' ? t('Accepting for a carrier needs the "Manage orders" permission.') : t('This order is no longer waiting for the carrier to accept.')} />}
      <Card style={{ gap: 6 }}>
        <AppText tone="label">{t('Carrier')}</AppText>
        <AppText tone="subheading">{carrier?.company_name ?? order.carrier_name ?? t('No carrier')}</AppText>
        <AppText tone="muted">{t('Use this when the carrier agreed by phone or email but did not accept in their portal.')}</AppText>
      </Card>
      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Dates the carrier committed to')}</AppText>
        <DateField label={t('Pickup date')} value={pickup} onChange={value => { setPickup(value); if (delivery && delivery < value) setDelivery(''); }} minimumDate={today} disabled={!allowed || busy} />
        <DateField label={t('Delivery date')} value={delivery} onChange={setDelivery} minimumDate={pickup && pickup > today ? pickup : today} disabled={!allowed || busy} />
        <TextField label={t('Note (optional)')} value={note} onChangeText={setNote} maxLength={1000} multiline editable={allowed && !busy}
          placeholder={t('For example: confirmed by phone with dispatch')} />
      </Card>
      <Card style={{ gap: 10 }}>
        <Checkbox label={t('Send the pickup contact to the carrier')} checked={includeCustomer} disabled={!allowed || busy} onPress={() => setIncludeCustomer(value => !value)}
          description={t('Adds this name and phone to the dispatch email.')} />
        {includeCustomer && <>
          <TextField label={t('Contact name')} value={customerName} onChangeText={setCustomerName} maxLength={200} editable={allowed && !busy} />
          <TextField label={t('Contact phone')} value={customerPhone} onChangeText={setCustomerPhone} maxLength={40} keyboardType="phone-pad" editable={allowed && !busy} />
        </>}
      </Card>
      {problem && <Notice error message={problem} />}
      {!confirming && <WriteOutcome write={write} onRefresh={onRefresh} />}
      {!done && <Button title={t('Accept for the carrier')} icon="checkmark-done" busy={busy} disabled={!allowed || busy} onPress={review} />}
      {done && <Button title={t('Back to the order')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
    {confirming && <ConfirmDialog visible title={t('Accept for {0}?', [carrier?.company_name ?? t('the carrier')])} confirmLabel={t('Accept and dispatch')} busy={busy}
      message={t('The order becomes Dispatched and the usual dispatch emails go out, as when the carrier accepts. This is recorded under your name.')}
      onConfirm={() => void send()} onCancel={() => setConfirming(false)}>
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setConfirming(false); onRefresh(); }} />
    </ConfirmDialog>}
  </KeyboardAvoidingView>;
}
