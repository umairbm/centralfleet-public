import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useInvoice } from '../../../features/customer/queries';
import { openFile } from '../../../features/loads/documents';
import { invoiceStatusLabel, invoiceStatusTone, invoiceTaxLines, moneyCad } from '../../../api/customer';
import { formatDay, place, vehicleTitle } from '../../../lib/format';

import { t } from '../../../i18n';
/** One invoice: amounts with tax, what is still owed, the order it is for, and the invoice PDF. */
export default function InvoiceDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { api, session } = useAuth(); const detail = useInvoice(id);
  const [opening, setOpening] = useState(false); const [error, setError] = useState<string | null>(null);
  async function openPdf() {
    if (session?.demo) { setError(t('Demo preview: the invoice PDF opens when you sign in.')); return; }
    if (!api || opening) return;
    setOpening(true); setError(null);
    // The same PDF as the web portal: Zoho Books' copy when the invoice is in Zoho, otherwise the app's render.
    try { await openFile(api, `/api/portal/invoices/${encodeURIComponent(id)}/pdf`, { filename: `${id}.pdf`, label: t('Invoice {0}', [id]) }); }
    catch (e) { setError(errorMessage(e)); } finally { setOpening(false); }
  }

  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Invoice') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (detail.isError || !detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Invoice') }} />
    <EmptyState icon="alert-circle-outline" title={t('Invoice not available')} message={detail.error ? errorMessage(detail.error) : t('This invoice could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void detail.refetch()} />} /></ScrollView>;

  const { invoice, order, customer } = detail.data;
  const total = invoice.total_due ?? invoice.amount; const taxes = invoiceTaxLines(invoice);
  const owing = invoice.balance_due ?? 0; const paid = invoice.amount_paid ?? 0;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: invoice.id }} />
    <Card style={{ gap: 8 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{invoice.id}</AppText><Pill label={invoiceStatusLabel(invoice.status)} tone={invoiceStatusTone(invoice.status)} /></View>
      <AppText tone="title">{moneyCad(total)}</AppText>
      {invoice.status !== 'paid' && owing > 0 && <AppText style={{ fontWeight: '700', color: invoice.status === 'overdue' ? colors.danger : colors.ink }}>{t('Still owing {0}', [moneyCad(owing)])}</AppText>}
      <AppText tone="caption">{[invoice.issued_at && t('Issued {0}', [formatDay(invoice.issued_at)]), invoice.status === 'paid' ? invoice.paid_at && t('Paid {0}', [formatDay(invoice.paid_at)]) : invoice.due_date && t('Due {0}', [formatDay(invoice.due_date)])].filter(Boolean).join(' · ')}</AppText>
    </Card>

    <Card style={{ gap: 8 }}>
      <Line label={t('Transport')} value={moneyCad(invoice.amount)} />
      {taxes.map(tax => <Line key={tax.label} label={tax.label} value={moneyCad(tax.amount)} />)}
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Line label={t('Total')} value={moneyCad(total)} strong />
      {paid > 0 && <Line label={t('Paid')} value={`− ${moneyCad(paid)}`} />}
      {invoice.status !== 'paid' && <Line label={t('Balance')} value={moneyCad(owing)} strong />}
    </Card>

    <Button title={t('Open invoice PDF')} icon="document-text-outline" secondary busy={opening} disabled={opening} onPress={() => void openPdf()} />
    {error && <Notice error message={error} />}

    {order && <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="car-outline" title={`${order.id} · ${vehicleTitle(order)}`}
        subtitle={`${place(order.pickup_city, order.pickup_province)} → ${place(order.delivery_city, order.delivery_province)}`}
        onPress={() => router.push({ pathname: '/(workspace)/orders/[id]', params: { id: order.id } })} />
    </Card>}
    {customer && <AppText tone="caption">{t('Billed to {0}', [[customer.company_name, customer.billing_address, place(customer.billing_city, customer.billing_province), customer.billing_postal_code].filter(Boolean).join(', ')])}</AppText>}
    {['sent', 'overdue'].includes(invoice.status) && owing > 0 && <Button title={t('Pay this invoice by card')} icon="card-outline"
      onPress={() => router.push({ pathname: '/(workspace)/balance', params: { invoice: invoice.id } })} />}
    {invoice.status !== 'paid' && owing > 0 && <AppText tone="caption">{t('Questions about this invoice: billing@centralfleet.ca.')}</AppText>}
  </ScrollView>;
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}>
    <AppText tone={strong ? undefined : 'muted'} style={strong ? { fontWeight: '700' } : undefined}>{label}</AppText>
    <AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText>
  </View>;
}
