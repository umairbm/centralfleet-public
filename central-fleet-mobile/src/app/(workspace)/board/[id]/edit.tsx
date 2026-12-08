import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Segmented, TextField, styles } from '../../../../components/ui';
import { DateField } from '../../../../components/date-field';
import { errorMessage } from '../../../../features/auth/provider';
import { useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { isClosed, needsDeliveryIntent, orderEditBody, orderEditProblem, type OrderEdit, type StaffOrder } from '../../../../api/staff';
import { localToday } from '../../../../lib/format';

type Intent = 'carrier_late' | 'reschedule';

/** Planned dates and the notes the carrier gets (web: date editors and "Customer notes" per stop). Only changed fields are sent. */
export default function EditOrder() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id);
  const order = detail.data?.order;
  // Here, not in the form: the form starts again from the server's copy after a save, and the outcome must stay visible.
  const write = useStaffWrite<OrderEdit>({
    run: (api, body) => api.write('PATCH', `/api/admin/orders/${encodeURIComponent(id)}`, body),
    success: 'Saved. The order shows the new details.',
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Dates and notes' }} /><CardSkeleton /></ScrollView>;
  if (!order) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Dates and notes' }} />
    <EmptyState icon="alert-circle-outline" title="Order not available" message={detail.error ? errorMessage(detail.error) : 'This order could not be found.'} /></ScrollView>;
  // Keyed by the saved values so a refresh after saving starts the form from the server's copy.
  return <EditForm key={[order.estimated_pickup_date, order.estimated_delivery_date, order.pickup_instructions, order.delivery_instructions].join('|')}
    order={order} write={write} onRefresh={() => void detail.refetch()} />;
}

function EditForm({ order, write, onRefresh }: { order: StaffOrder; write: ReturnType<typeof useStaffWrite<OrderEdit>>; onRefresh(): void }) {
  const [pickup, setPickup] = useState((order.estimated_pickup_date ?? '').slice(0, 10));
  const [delivery, setDelivery] = useState((order.estimated_delivery_date ?? '').slice(0, 10));
  const [pickupNotes, setPickupNotes] = useState(order.pickup_instructions ?? '');
  const [deliveryNotes, setDeliveryNotes] = useState(order.delivery_instructions ?? '');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const today = localToday();
  const body = orderEditBody(order, { pickup, delivery, pickupNotes, deliveryNotes, intent });
  const askIntent = needsDeliveryIntent(order, body);
  const changed = Object.keys(body).filter(key => key !== 'delivery_date_intent').length > 0;
  const closed = isClosed(order.status);

  async function save() {
    setProblem(null); write.reset();
    const error = orderEditProblem(body, { pickup, delivery }, today) ?? (askIntent && !intent ? 'Say whether the carrier is late or this is a reschedule.' : null);
    if (error) { setProblem(error); return; }
    await write.submit(body);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: `Dates and notes · ${order.id}` }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {closed && <Notice tone="warning" message="This order is closed. Its dates and notes can no longer be changed." />}
      <Card style={{ gap: 12 }}>
        <AppText tone="label">Planned dates</AppText>
        <DateField label="Pickup date" value={pickup} onChange={value => { setPickup(value); if (delivery && delivery < value) setDelivery(''); }} minimumDate={today} disabled={closed || write.pending} />
        <DateField label="Delivery date" value={delivery} onChange={value => { setDelivery(value); setIntent(null); }} minimumDate={pickup && pickup > today ? pickup : today} disabled={closed || write.pending} />
        {askIntent && <>
          <AppText tone="muted">Does the new delivery date count against the carrier’s stars?</AppText>
          <Segmented<Intent> label="Reason for the delivery date change" value={intent} onChange={setIntent} disabled={write.pending}
            options={[{ value: 'carrier_late', label: 'Carrier is late' }, { value: 'reschedule', label: 'Reschedule' }]} />
          <AppText tone="caption">{intent === 'reschedule' ? 'Customer or internal reschedule: the carrier’s stars are not affected.' : intent === 'carrier_late' ? 'Counts as the carrier being late.' : 'Choose one.'}</AppText>
        </>}
      </Card>

      <Card style={{ gap: 12 }}>
        <AppText tone="label">Notes for the carrier</AppText>
        <AppText tone="caption">Sent with the dispatch and shown to the carrier on the load. Not internal notes.</AppText>
        <TextField label="Pickup notes" value={pickupNotes} onChangeText={setPickupNotes} multiline maxLength={4000} editable={!closed && !write.pending}
          placeholder="For example: release number, gate hours" />
        <TextField label="Delivery notes" value={deliveryNotes} onChangeText={setDeliveryNotes} multiline maxLength={4000} editable={!closed && !write.pending} />
      </Card>

      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      <Button title="Save changes" icon="checkmark" busy={write.pending} disabled={closed || !changed || write.pending} onPress={() => void save()} />
      {write.message && <Button title="Back to the order" variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
      {!changed && !write.message && <AppText tone="caption" style={{ textAlign: 'center' }}>Nothing changed yet.</AppText>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
