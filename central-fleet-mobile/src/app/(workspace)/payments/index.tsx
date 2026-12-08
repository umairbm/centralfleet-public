import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, CardSkeleton, EmptyState, Notice, Pill, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { PAID_PAYMENTS_SHOWN, usePayments } from '../../../features/carrier/queries';
import { paymentTone, paymentLabel } from '../../../features/carrier/payment';
import { money } from '../../../api/carrier';
import { formatDay, vehicleTitle } from '../../../lib/format';

type Filter = 'open' | 'paid' | 'all';
export default function Payments() {
  const { session } = useAuth(); const payments = usePayments();
  const [filter, setFilter] = useState<Filter>('open');
  const all = payments.data?.payments; const olderPaid = payments.data?.olderPaid ?? 0;
  const list = (all ?? []).filter(p => filter === 'all' || (filter === 'paid' ? p.status === 'paid' : p.status === 'pending' || p.status === 'disputed'));
  const due = (all ?? []).filter(p => p.status === 'pending').reduce((sum, p) => sum + (p.balance_due ?? p.total), 0);
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={payments.isRefetching} onRefresh={() => void payments.refetch()} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message="Demo payments · Sample amounts only." />}
    <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep, gap: 4 }}>
      <AppText tone="label" style={{ color: colors.onDeep }}>Still to be paid</AppText>
      <AppText tone="title" style={{ color: '#fff' }}>{payments.data ? money(due) : '—'}</AppText>
      <AppText style={{ color: colors.onDeep, fontSize: 13 }}>Including tax, from purchase orders that are not paid yet.</AppText>
    </Card>
    <Segmented<Filter> label="Show payments" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'paid', label: 'Paid' }]} />
    {payments.isPending ? <><CardSkeleton /><CardSkeleton /></> : payments.isError ? <Notice error message={errorMessage(payments.error)} />
      : list.length === 0 ? <Card><EmptyState icon="cash-outline" title={filter === 'open' ? 'Nothing waiting' : 'No payments yet'} message="Purchase orders appear here after delivery." /></Card>
      : list.map(payment => <Pressable key={payment.id} accessibilityRole="button" accessibilityLabel={`Open ${payment.po_number ?? 'payment ' + payment.id}`}
        onPress={() => router.push({ pathname: '/(workspace)/payments/[id]', params: { id: String(payment.id) } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 6 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{payment.po_number ?? `Payment ${payment.id}`}</AppText><Pill label={paymentLabel(payment.status)} tone={paymentTone(payment.status)} /></View>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <AppText tone="subheading">{money(payment.total)}</AppText>
              <AppText tone="caption">{[payment.order ? `${vehicleTitle(payment.order)} · ${payment.order.id}` : payment.order_id,
                payment.status === 'paid' ? payment.paid_date && `Paid ${formatDay(payment.paid_date)}` : payment.due_date && `Due ${formatDay(payment.due_date)}`].filter(Boolean).join(' · ')}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
        </Card>
      </Pressable>)}
    {filter !== 'open' && olderPaid > 0 && <AppText tone="caption" style={{ textAlign: 'center' }}>
      Showing the latest {PAID_PAYMENTS_SHOWN} paid purchase orders. {olderPaid} older ones are on the web portal.</AppText>}
  </ScrollView>;
}
