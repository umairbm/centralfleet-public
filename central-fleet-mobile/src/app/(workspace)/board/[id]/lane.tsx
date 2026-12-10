import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Field, Notice, TextField, styles } from '../../../../components/ui';
import { FilterChips } from '../../../../features/customer/components';
import { errorMessage } from '../../../../features/auth/provider';
import { PROVINCES, sanitizeVin } from '../../../../features/customer/booking';
import { useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { canEditOrder, laneEdit, laneForm, type LaneForm, type OrderPatch } from '../../../../api/staff-order';
import type { StaffOrder } from '../../../../api/staff';

import { t } from '../../../../i18n';
/**
 * Pickup and delivery addresses and the VIN (web: "Edit lane address" and the VIN editor). As on the web, a lane
 * change saves both stops and is copied to the linked quote. Contacts and year/make/model stay as they are
 * (the web order page does not change them either).
 */
export default function EditLane() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe(); const order = detail.data?.order;
  const write = useStaffWrite<OrderPatch>({
    run: (api, body) => api.write('PATCH', `/api/admin/orders/${encodeURIComponent(id)}`, body),
    success: t('Saved. The order and its linked quote show the new details.'),
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Addresses and VIN') }} /><CardSkeleton /></ScrollView>;
  if (!order) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Addresses and VIN') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')} /></ScrollView>;
  const key = [order.vin, order.pickup_address, order.pickup_city, order.pickup_province, order.delivery_address, order.delivery_city, order.delivery_province].join('|');
  return <LaneEditor key={key} order={order} allowed={canEditOrder(order, me.data?.permissions ?? [])} write={write} onRefresh={() => void detail.refetch()} />;
}

function LaneEditor({ order, allowed, write, onRefresh }: { order: StaffOrder; allowed: boolean; write: ReturnType<typeof useStaffWrite<OrderPatch>>; onRefresh(): void }) {
  const [form, setForm] = useState<LaneForm>(() => laneForm(order));
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<LaneForm>) => setForm(current => ({ ...current, ...patch }));
  const edit = laneEdit(order, form); const busy = write.pending; const editable = allowed && !busy;
  const provinces = PROVINCES.map(value => ({ value, label: value }));

  async function save() {
    setProblem(null); write.reset();
    if (edit.problem) { setProblem(edit.problem); return; }
    await write.submit(edit.body);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Addresses and VIN · {0}', [order.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && <Notice tone="warning" message={order.status === 'cancelled' ? t('This order is cancelled. Its addresses can no longer be changed.') : t('Changing the order needs the "Manage orders" permission.')} />}
      {(['pickup', 'delivery'] as const).map(side => <Card key={side} style={{ gap: 12 }}>
        <AppText tone="label">{side === 'pickup' ? t('Pickup') : t('Delivery')}</AppText>
        <TextField label={t('Street address')} value={side === 'pickup' ? form.pickupAddress : form.deliveryAddress} maxLength={300} editable={editable}
          onChangeText={value => set(side === 'pickup' ? { pickupAddress: value } : { deliveryAddress: value })} autoComplete="street-address" />
        <TextField label={t('City')} value={side === 'pickup' ? form.pickupCity : form.deliveryCity} maxLength={100} editable={editable}
          onChangeText={value => set(side === 'pickup' ? { pickupCity: value } : { deliveryCity: value })} />
        <Field label={t('Province')}>
          <FilterChips options={provinces} value={side === 'pickup' ? form.pickupProvince : form.deliveryProvince}
            onChange={value => { if (editable) set(side === 'pickup' ? { pickupProvince: value } : { deliveryProvince: value }); }} />
        </Field>
      </Card>)}
      <AppText tone="caption">{t('A changed stop is placed on the map again from its address. The carrier is not emailed; tell them if the lane changed after dispatch.')}</AppText>

      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Vehicle')}</AppText>
        <TextField label={t('VIN')} value={form.vin} onChangeText={value => set({ vin: sanitizeVin(value) })} autoCapitalize="characters" autoCorrect={false}
          maxLength={17} editable={editable} hint={t('17 characters, no I, O or Q.')} />
      </Card>

      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      <Button title={t('Save changes')} icon="checkmark" busy={busy} disabled={!allowed || !edit.changed || busy} onPress={() => void save()} />
      {write.message && <Button title={t('Back to the order')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
      {allowed && !edit.changed && !write.message && <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Nothing changed yet.')}</AppText>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
