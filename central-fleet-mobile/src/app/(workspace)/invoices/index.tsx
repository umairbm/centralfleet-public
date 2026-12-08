import { useState } from 'react';
import { StatementButton } from '../../../features/customer/statement';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { CUSTOMER_LIST_LIMIT, useInvoices } from '../../../features/customer/queries';
import { invoiceStatusLabel, invoiceStatusTone, moneyCad } from '../../../api/customer';
import { formatDay } from '../../../lib/format';

type Filter = 'open' | 'paid' | 'all';
const isOpen = (status: string) => status === 'sent' || status === 'overdue';

/** Customer invoices (newest 50): what is owed, what is overdue, what is paid. Drafts never reach customers. */
export default function Invoices() {
  const invoices = useInvoices(); const [filter, setFilter] = useState<Filter>('open');
  const all = invoices.data ?? [];
  const list = all.filter(invoice => filter === 'all' || (filter === 'paid' ? invoice.status === 'paid' : isOpen(invoice.status)));
  const owed = all.filter(invoice => isOpen(invoice.status)).reduce((sum, invoice) => sum + (invoice.balance_due ?? 0), 0);
  const overdue = all.filter(invoice => invoice.status === 'overdue').length;
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={invoices.isRefetching} onRefresh={() => void invoices.refetch()} tintColor={colors.brand} />}>
    <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep, gap: 4 }}>
      <AppText tone="label" style={{ color: colors.onDeep }}>Balance owing</AppText>
      <AppText tone="title" style={{ color: '#fff' }}>{invoices.data ? moneyCad(owed) : '—'}</AppText>
      <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{[overdue ? `${overdue} invoice${overdue === 1 ? ' is' : 's are'} overdue.` : 'From invoices not yet paid, including tax.',
        all.length >= CUSTOMER_LIST_LIMIT ? `Counts the newest ${CUSTOMER_LIST_LIMIT} invoices only.` : ''].filter(Boolean).join(' ')}</AppText>
    </Card>
    <View style={[styles.row, { gap: 10 }]}>
      {owed > 0 && <View style={{ flex: 1 }}><Button title="Pay by card" icon="card-outline" onPress={() => router.push('/(workspace)/balance')} /></View>}
      <View style={{ flex: 1 }}><StatementButton /></View>
    </View>
    <Segmented<Filter> label="Show invoices" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'To pay' }, { value: 'paid', label: 'Paid' }]} />
    {invoices.isPending ? <><CardSkeleton /><CardSkeleton /></> : invoices.isError ? <Notice error message={errorMessage(invoices.error)} />
      : list.length === 0 ? <Card><EmptyState icon="receipt-outline" title={filter === 'open' ? 'Nothing to pay' : 'No invoices'} message="Invoices appear here after your vehicles are delivered." /></Card>
      : list.map(invoice => <Pressable key={invoice.id} accessibilityRole="button"
        accessibilityLabel={`Invoice ${invoice.id}, ${invoiceStatusLabel(invoice.status)}, ${moneyCad(invoice.balance_due ?? invoice.total_due ?? invoice.amount)}. Open the invoice`}
        onPress={() => router.push({ pathname: '/(workspace)/invoices/[id]', params: { id: invoice.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 6 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{invoice.id}</AppText><Pill label={invoiceStatusLabel(invoice.status)} tone={invoiceStatusTone(invoice.status)} /></View>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText tone="subheading">{moneyCad(invoice.total_due ?? invoice.amount)}</AppText>
              {invoice.status !== 'paid' && invoice.balance_due != null && invoice.balance_due !== (invoice.total_due ?? invoice.amount) && <AppText tone="caption">Still owing {moneyCad(invoice.balance_due)}</AppText>}
              <AppText tone="caption">{[invoice.vehicle_label, invoice.order_pickup_city && invoice.order_delivery_city ? `${invoice.order_pickup_city} → ${invoice.order_delivery_city}` : null,
                invoice.status === 'paid' ? invoice.paid_at && `Paid ${formatDay(invoice.paid_at)}` : invoice.due_date && `Due ${formatDay(invoice.due_date)}`].filter(Boolean).join(' · ')}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
        </Card>
      </Pressable>)}
    {all.length >= CUSTOMER_LIST_LIMIT && <AppText tone="caption" style={{ textAlign: 'center' }}>Showing the newest {CUSTOMER_LIST_LIMIT} invoices. Your full statement is on the web portal.</AppText>}
  </ScrollView>;
}
