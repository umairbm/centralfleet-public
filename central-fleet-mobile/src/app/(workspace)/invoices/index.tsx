import { useState } from 'react';
import { StatementPanel } from '../../../features/customer/statement';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useInvoices } from '../../../features/customer/queries';
import { invoiceStatusLabel, invoiceStatusTone, moneyCad } from '../../../api/customer';
import { formatDay } from '../../../lib/format';

import { t, tn } from '../../../i18n';
type Filter = 'open' | 'paid' | 'all';
const isOpen = (status: string) => status === 'sent' || status === 'overdue';

/** Customer invoices (newest 50): what is owed, what is overdue, what is paid. Drafts never reach customers. */
export default function Invoices() {
  const invoices = useInvoices(); const [filter, setFilter] = useState<Filter>('open'); const [statement, setStatement] = useState(false);
  const all = invoices.data ?? [];
  const list = all.filter(invoice => filter === 'all' || (filter === 'paid' ? invoice.status === 'paid' : isOpen(invoice.status)));
  const owed = all.filter(invoice => isOpen(invoice.status)).reduce((sum, invoice) => sum + (invoice.balance_due ?? 0), 0);
  const overdue = all.filter(invoice => invoice.status === 'overdue').length;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={invoices.isRefetching} onRefresh={() => void invoices.refetch()} tintColor={colors.brand} />}>
    <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep, gap: 4 }}>
      <AppText tone="label" style={{ color: colors.onDeep }}>{t('Balance owing')}</AppText>
      <AppText tone="title" style={{ color: '#fff' }}>{invoices.data ? moneyCad(owed) : '—'}</AppText>
      <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{[overdue ? tn(overdue, '{0} invoice is overdue.', '{0} invoices are overdue.') : t('From invoices not yet paid, including tax.'),
        invoices.hasNextPage ? t('Counts the {0} newest invoices loaded so far.', [all.length]) : ''].filter(Boolean).join(' ')}</AppText>
    </Card>
    <View style={[styles.row, { gap: 10 }]}>
      {owed > 0 && <View style={{ flex: 1 }}><Button title={t('Pay by card')} icon="card-outline" onPress={() => router.push('/(workspace)/balance')} /></View>}
      <View style={{ flex: 1 }}><Button title={t('Statement PDF')} icon="document-text-outline" secondary onPress={() => setStatement(open => !open)} /></View>
    </View>
    {statement && <StatementPanel onClose={() => setStatement(false)} />}
    <Segmented<Filter> label={t('Show invoices')} value={filter} onChange={setFilter} options={[{ value: 'all', label: t('All') }, { value: 'open', label: t('To pay') }, { value: 'paid', label: t('Paid') }]} />
    {invoices.isPending ? <><CardSkeleton /><CardSkeleton /></> : invoices.isError ? <Notice error message={errorMessage(invoices.error)} />
      : list.length === 0 ? <Card><EmptyState icon="receipt-outline" title={filter === 'open' ? t('Nothing to pay') : t('No invoices')} message={t('Invoices appear here after your vehicles are delivered.')} /></Card>
      : list.map(invoice => <Pressable key={invoice.id} accessibilityRole="button"
        accessibilityLabel={t('Invoice {0}, {1}, {2}. Open the invoice', [invoice.id, invoiceStatusLabel(invoice.status), moneyCad(invoice.balance_due ?? invoice.total_due ?? invoice.amount)])}
        onPress={() => router.push({ pathname: '/(workspace)/invoices/[id]', params: { id: invoice.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 6 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{invoice.id}</AppText><Pill label={invoiceStatusLabel(invoice.status)} tone={invoiceStatusTone(invoice.status)} /></View>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText tone="subheading">{moneyCad(invoice.total_due ?? invoice.amount)}</AppText>
              {invoice.status !== 'paid' && invoice.balance_due != null && invoice.balance_due !== (invoice.total_due ?? invoice.amount) && <AppText tone="caption">{t('Still owing {0}', [moneyCad(invoice.balance_due)])}</AppText>}
              <AppText tone="caption">{[invoice.vehicle_label, invoice.order_pickup_city && invoice.order_delivery_city ? `${invoice.order_pickup_city} → ${invoice.order_delivery_city}` : null,
                invoice.status === 'paid' ? invoice.paid_at && t('Paid {0}', [formatDay(invoice.paid_at)]) : invoice.due_date && t('Due {0}', [formatDay(invoice.due_date)])].filter(Boolean).join(' · ')}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
        </Card>
      </Pressable>)}
    {invoices.hasNextPage && <Button title={t('Load more')} secondary busy={invoices.isFetchingNextPage} onPress={() => void invoices.fetchNextPage()} />}
  </ScrollView>;
}
