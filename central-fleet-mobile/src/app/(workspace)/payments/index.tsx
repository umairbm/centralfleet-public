import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { PAID_PAYMENTS_MAX, PAID_PAYMENTS_SHOWN, usePayments } from '../../../features/carrier/queries';
import { paymentTone, paymentLabel } from '../../../features/carrier/payment';
import { money } from '../../../api/carrier';
import { formatDay, vehicleTitle } from '../../../lib/format';

import { t } from '../../../i18n';
type Filter = 'open' | 'paid' | 'all';
export default function Payments() {
  const { session } = useAuth(); const [limit, setLimit] = useState(PAID_PAYMENTS_SHOWN); const payments = usePayments(limit);
  const [filter, setFilter] = useState<Filter>('open');
  const all = payments.data?.payments; const olderPaid = payments.data?.olderPaid ?? 0;
  const list = (all ?? []).filter(p => filter === 'all' || (filter === 'paid' ? p.status === 'paid' : p.status === 'pending' || p.status === 'disputed'));
  const due = (all ?? []).filter(p => p.status === 'pending').reduce((sum, p) => sum + (p.balance_due ?? p.total), 0);
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={payments.isRefetching} onRefresh={() => void payments.refetch()} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message={t('Demo payments · Sample amounts only.')} />}
    <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep, gap: 4 }}>
      <AppText tone="label" style={{ color: colors.onDeep }}>{t('Still to be paid')}</AppText>
      <AppText tone="title" style={{ color: '#fff' }}>{payments.data ? money(due) : '—'}</AppText>
      <AppText style={{ color: colors.onDeep, fontSize: 13 }}>{t('Including tax, from purchase orders that are not paid yet.')}</AppText>
    </Card>
    <Segmented<Filter> label={t('Show payments')} value={filter} onChange={setFilter} options={[{ value: 'all', label: t('All') }, { value: 'open', label: t('Open') }, { value: 'paid', label: t('Paid') }]} />
    {payments.isPending ? <><CardSkeleton /><CardSkeleton /></> : payments.isError ? <Notice error message={errorMessage(payments.error)} />
      : list.length === 0 ? <Card><EmptyState icon="cash-outline" title={filter === 'open' ? t('Nothing waiting') : t('No payments yet')} message={t('Purchase orders appear here after delivery.')} /></Card>
      : list.map(payment => <Pressable key={payment.id} accessibilityRole="button" accessibilityLabel={t('Open {0}', [payment.po_number ?? t('payment {0}', [payment.id])])}
        onPress={() => router.push({ pathname: '/(workspace)/payments/[id]', params: { id: String(payment.id) } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Card style={{ gap: 6 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{payment.po_number ?? t('Payment {0}', [payment.id])}</AppText><Pill label={paymentLabel(payment.status)} tone={paymentTone(payment.status)} /></View>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <AppText tone="subheading">{money(payment.total)}</AppText>
              <AppText tone="caption">{[payment.order ? `${vehicleTitle(payment.order)} · ${payment.order.id}` : payment.order_id,
                payment.status === 'paid' ? payment.paid_date && t('Paid {0}', [formatDay(payment.paid_date)]) : payment.due_date && t('Due {0}', [formatDay(payment.due_date)])].filter(Boolean).join(' · ')}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
          </View>
        </Card>
      </Pressable>)}
    {filter !== 'open' && olderPaid > 0 && (limit < PAID_PAYMENTS_MAX
      ? <Button title={t('Show older paid purchase orders')} secondary busy={payments.isFetching && payments.isPlaceholderData} disabled={payments.isFetching}
        onPress={() => setLimit(current => Math.min(PAID_PAYMENTS_MAX, current + PAID_PAYMENTS_SHOWN))} />
      : <AppText tone="caption" style={{ textAlign: 'center' }}>
        {t('Showing the latest {0} paid purchase orders. {1} older ones are on the web portal.', [payments.data?.shownPaid ?? limit, olderPaid])}</AppText>)}
  </ScrollView>;
}
