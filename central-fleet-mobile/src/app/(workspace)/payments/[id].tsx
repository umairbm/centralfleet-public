import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ListRow, Notice, Pill, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { usePayment } from '../../../features/carrier/queries';
import { paymentLabel, paymentMethodLabel, paymentTone } from '../../../features/carrier/payment';
import { openFile } from '../../../features/loads/documents';
import { money, type Payment } from '../../../api/carrier';
import { formatDay, vehicleTitle } from '../../../lib/format';

const taxLines = (p: Payment) => ([['GST', p.gst_amount], ['PST', p.pst_amount], ['QST', p.qst_amount], ['HST', p.hst_amount]] as const).filter(([, amount]) => amount);

export default function PaymentDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session, api } = useAuth(); const payment = usePayment(id);
  const [opening, setOpening] = useState(false); const [error, setError] = useState<string | null>(null);
  async function pdf(p: Payment) {
    if (session?.demo) { setError('The PO PDF is available with a real account.'); return; }
    if (!api) return;
    setOpening(true); setError(null);
    try { await openFile(api, `/api/carriers/payments/${p.id}/pdf`, { filename: `${p.po_number ?? 'purchase-order-' + p.id}.pdf`, label: p.po_number ?? 'Purchase order' }); }
    catch (e) { setError(errorMessage(e)); } finally { setOpening(false); }
  }
  if (payment.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /></ScrollView>;
  if (payment.isError || !payment.data) return <ScrollView contentContainerStyle={styles.page}><Notice error message={errorMessage(payment.error)} /></ScrollView>;
  const p = payment.data;
  const line = (label: string, value: string, strong = false) => <View key={label} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 4 }]}>
    <AppText tone={strong ? 'body' : 'muted'} style={strong ? { fontWeight: '700' } : undefined}>{label}</AppText>
    <AppText style={{ fontWeight: strong ? '800' : '600', fontVariant: ['tabular-nums'] }}>{value}</AppText></View>;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={payment.isRefetching} onRefresh={() => void payment.refetch()} tintColor={colors.brand} />}>
    <Card style={{ gap: 6 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{p.po_number ?? `Payment ${p.id}`}</AppText><Pill label={paymentLabel(p.status)} tone={paymentTone(p.status)} /></View>
      <AppText tone="title">{money(p.total)}</AppText>
      <AppText tone="caption">{p.status === 'paid' ? `Paid ${formatDay(p.paid_date) ?? ''}` : p.due_date ? `Due ${formatDay(p.due_date)}` : 'Due date not set yet'}</AppText>
    </Card>
    <Card style={{ gap: 2 }}>
      <AppText tone="label">Breakdown</AppText>
      {line('Subtotal before tax', money(p.subtotal_before_tax ?? p.amount))}
      {taxLines(p).map(([label, amount]) => line(label, money(amount)))}
      {!taxLines(p).length && p.tax_amount ? line('Tax', money(p.tax_amount)) : null}
      <View style={{ height: 1, backgroundColor: colors.divider, marginVertical: 6 }} />
      {line('Total', money(p.total), true)}
      {p.amount_paid != null && line('Paid so far', money(p.amount_paid))}
      {p.balance_due != null && line('Balance due', money(p.balance_due), true)}
    </Card>
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {p.order && <ListRow icon="car-outline" title={`${vehicleTitle(p.order)} · ${p.order.id}`} subtitle={p.order.actual_delivery_date ? `Delivered ${formatDay(p.order.actual_delivery_date)}` : 'Open load'}
        onPress={() => router.push({ pathname: '/(workspace)/loads/[id]', params: { id: p.order!.id } })} />}
      {paymentMethodLabel(p.payment_method) && <ListRow icon="card-outline" title="Paid by" subtitle={[paymentMethodLabel(p.payment_method), p.payment_reference].filter(Boolean).join(' · ')} />}
      {p.invoice_uploaded !== undefined && <ListRow icon={p.invoice_uploaded ? 'checkmark-circle-outline' : 'alert-circle-outline'} title="Your invoice"
        subtitle={p.invoice_uploaded ? 'Received' : 'Not received yet. Upload it from the delivered load.'} />}
    </Card>
    {p.notes && <Notice tone="neutral" title="Note" message={p.notes} />}
    {error && <Notice error message={error} />}
    <Button title="Open purchase order (PDF)" icon="document-outline" variant="secondary" busy={opening} onPress={() => void pdf(p)} />
  </ScrollView>;
}
