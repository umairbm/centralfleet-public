import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { canEditOrder, marginPreview, moneyText, parseMoneyText, priceEdit, type OrderPatch } from '../../../../api/staff-order';
import type { StaffOrder } from '../../../../api/staff';
import { moneyCad } from '../../../../api/customer';

import { t } from '../../../../i18n';
/**
 * Customer price and carrier cost (web: price editors on the order page). Only changed prices are sent, with the
 * values this screen showed; if someone else changed them meanwhile nothing is saved.
 */
export default function EditPrices() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe(); const order = detail.data?.order;
  const write = useStaffWrite<OrderPatch>({
    run: (api, body) => api.write('PATCH', `/api/admin/orders/${encodeURIComponent(id)}`, body),
    success: t('Prices saved. The invoice and carrier purchase order follow the new prices.'),
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Prices') }} /><CardSkeleton /></ScrollView>;
  if (!order) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Prices') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')} /></ScrollView>;
  return <PriceForm key={`${order.customer_price}|${order.carrier_cost}`} order={order} allowed={canEditOrder(order, me.data?.permissions ?? [])}
    write={write} onRefresh={() => void detail.refetch()} />;
}

function PriceForm({ order, allowed, write, onRefresh }: { order: StaffOrder; allowed: boolean; write: ReturnType<typeof useStaffWrite<OrderPatch>>; onRefresh(): void }) {
  const [customerPrice, setCustomerPrice] = useState(moneyText(order.customer_price));
  const [carrierCost, setCarrierCost] = useState(moneyText(order.carrier_cost));
  const [problem, setProblem] = useState<string | null>(null);
  const edit = priceEdit(order, { customerPrice, carrierCost });
  const preview = marginPreview(parseMoneyText(customerPrice), parseMoneyText(carrierCost));
  const busy = write.pending;

  async function save() {
    setProblem(null); write.reset();
    if (edit.problem) { setProblem(edit.problem); return; }
    await write.submit(edit.body);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Prices · {0}', [order.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && <Notice tone="warning" message={order.status === 'cancelled' ? t('This order is cancelled. Its prices can no longer be changed.') : t('Changing prices needs the "Manage orders" permission.')} />}
      <Card style={{ gap: 12 }}>
        <TextField label={t('Customer price (CAD, before tax)')} value={customerPrice} onChangeText={setCustomerPrice} keyboardType="decimal-pad" maxLength={12}
          editable={allowed && !busy} hint={t('Saved: {0}', [moneyCad(order.customer_price)])} />
        <TextField label={t('Carrier cost (CAD)')} value={carrierCost} onChangeText={setCarrierCost} keyboardType="decimal-pad" maxLength={12}
          editable={allowed && !busy} hint={order.carrier_cost != null ? t('Saved: {0}', [moneyCad(order.carrier_cost)]) : t('Not set. Leave empty to keep it unset.')} />
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <AppText tone="muted">{t('Margin')}</AppText>
          <AppText style={{ fontWeight: '700' }} testID="margin-preview">{preview ? `${moneyCad(preview.margin)}${preview.percent != null ? ` · ${preview.percent}%` : ''}` : '—'}</AppText>
        </View>
        {preview && preview.margin < 0 && <Notice tone="warning" message={t('The carrier cost is higher than the customer price: this order loses money.')} />}
      </Card>
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      <Button title={t('Save prices')} icon="checkmark" busy={busy} disabled={!allowed || !edit.changed || busy} onPress={() => void save()} />
      {write.message && <Button title={t('Back to the order')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
      {allowed && !edit.changed && !write.message && <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Nothing changed yet.')}</AppText>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
