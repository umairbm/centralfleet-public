import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useCustomerQuote, useCustomerWrite, useQuoteActivity } from '../../../features/customer/queries';
import { ActivitySection } from '../../../features/customer/order-extras-section';
import { QUOTE_DECLINE_REASONS, type QuoteDeclineReason } from '../../../features/customer/order-extras';
import { moneyCad, quoteBanner, quoteStatusLabel, quoteStatusTone, quoteTotal, type CustomerQuote } from '../../../api/customer';
import { formatDay, vehicleTitle } from '../../../lib/format';
import { QuoteDocumentsSection } from '../../../features/customer/quote-documents-section';

import { t, tn } from '../../../i18n';
type Decision = { action: 'accept' | 'decline'; reason: QuoteDeclineReason | null };

/** A quote: what is moved, where, for how much, and the customer's answer (sent once, confirmed first). */
export default function QuoteDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const quote = useCustomerQuote(id);
  const [asking, setAsking] = useState<Decision['action'] | null>(null); const [reason, setReason] = useState<QuoteDeclineReason | null>(null);
  const [showActivity, setShowActivity] = useState(false); const activity = useQuoteActivity(id, showActivity);
  const decide = useCustomerWrite<Decision, { quote: CustomerQuote }>({
    run: (api, body) => api.write('POST', `/api/portal/quotes/${encodeURIComponent(id)}/decision`, body),
    invalidate: [['quote', id], ['quotes'], ['orders'], ['counts'], ['quote-activity', id]],
    success: (_, input) => input.action === 'accept' ? t('Quote accepted. We will confirm next steps shortly.') : t('Quote declined. Thank you for letting us know.'),
  });
  async function confirm() {
    if (!asking) return;
    const done = await decide.submit({ action: asking, reason: asking === 'decline' ? reason : null });
    setAsking(null);
    if (done !== undefined) void quote.refetch();
  }

  if (quote.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Quote') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (quote.isError || !quote.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Quote') }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={quote.error ? errorMessage(quote.error) : t('This quote could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void quote.refetch()} />} /></ScrollView>;

  const q = quote.data; const total = quoteTotal(q); const banner = quoteBanner(q, formatDay);
  const open = q.status === 'sent_to_customer' && total != null;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={quote.isRefetching} onRefresh={() => { void quote.refetch(); if (showActivity) void activity.refetch(); }} tintColor={colors.brand} />}>
      <Stack.Screen options={{ title: q.id }} />
      <Notice tone={banner.tone} message={banner.message} />
      <Card style={{ gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{q.id}</AppText><Pill label={quoteStatusLabel(q.status)} tone={quoteStatusTone(q.status)} /></View>
        <AppText tone="title">{total != null ? moneyCad(total) : t('Price coming soon')}</AppText>
        {total != null && q.vehicles.length > 1 && q.customer_price_per_unit && <AppText tone="muted">{t('{0} per vehicle · {1} vehicles', [moneyCad(q.customer_price_per_unit), q.vehicles.length])}</AppText>}
        {q.transit_days_estimate != null && <AppText tone="muted">{tn(q.transit_days_estimate, 'About {0} day in transit', 'About {0} days in transit')}</AppText>}
        {q.valid_until && <AppText tone="caption">{t('Valid until {0}', [formatDay(q.valid_until)])}</AppText>}
      </Card>

      <Card style={{ gap: 8 }}>
        <AppText tone="label">{t('Pickup')}</AppText>
        <AppText>{q.pickup_address ?? t('Address pending')}</AppText>
        {q.pickup_date_requested && <AppText tone="caption">{t('Requested {0}', [formatDay(q.pickup_date_requested)])}</AppText>}
        <AppText tone="label" style={{ marginTop: 6 }}>{t('Delivery')}</AppText>
        <AppText>{q.delivery_address ?? t('Address pending')}</AppText>
        {q.delivery_date_requested && <AppText tone="caption">{t('Requested {0}', [formatDay(q.delivery_date_requested)])}</AppText>}
      </Card>

      <SectionHeader title={t('Vehicles ({0})', [q.vehicles.length])} />
      <Card style={{ gap: 10 }}>
        {q.vehicles.length === 0 && <AppText tone="muted">{t('Vehicle details pending.')}</AppText>}
        {q.vehicles.map(v => <View key={v.id} style={[styles.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontWeight: '600' }}>{[vehicleTitle(v), v.trim].filter(Boolean).join(' ')}</AppText>
            {v.vin && <AppText tone="caption">{t('VIN …{0}', [v.vin.slice(-8)])}</AppText>}
          </View>
          {v.customer_price && <AppText>{moneyCad(v.customer_price)}</AppText>}
        </View>)}
      </Card>
      {q.special_instructions && <Notice tone="neutral" title={t('Special instructions')} message={q.special_instructions} />}

      {decide.message && <Notice tone={decide.demo ? 'info' : 'success'} message={decide.message} />}
      {decide.error && <Notice error message={decide.error} />}
      {open && !decide.message && <>
        <Button title={t('Accept {0}', [moneyCad(total)])} icon="checkmark-circle-outline" busy={decide.pending && asking === 'accept'} disabled={decide.pending} onPress={() => setAsking('accept')} />
        <Card style={{ gap: 2 }}>
          <AppText tone="label">{t('Let us know why if you decline (optional)')}</AppText>
          {QUOTE_DECLINE_REASONS.map(item => <Checkbox key={item.value} label={t(item.label)} checked={reason === item.value} disabled={decide.pending}
            onPress={() => setReason(reason === item.value ? null : item.value)} />)}
        </Card>
        <Button title={t('Decline quote')} variant="danger" busy={decide.pending && asking === 'decline'} disabled={decide.pending} onPress={() => setAsking('decline')} />
      </>}
      <ConfirmDialog visible={asking !== null} busy={decide.pending} destructive={asking === 'decline'}
        title={asking === 'accept' ? t('Accept this quote?') : t('Decline this quote?')} confirmLabel={asking === 'accept' ? t('Accept quote') : t('Decline quote')}
        message={asking === 'accept' ? q.vehicles.length ? tn(q.vehicles.length, 'You agree to {1} for {0} vehicle. Our team will confirm the next steps.', 'You agree to {1} for {0} vehicles. Our team will confirm the next steps.', [moneyCad(total)]) : t('You agree to {0} for these vehicles. Our team will confirm the next steps.', [moneyCad(total)]) : t('We will close this quote. You can ask us for a new price at any time.')}
        onCancel={() => setAsking(null)} onConfirm={() => void confirm()} />
      <QuoteDocumentsSection quoteId={q.id} />
      <ActivitySection query={activity} open={showActivity} onOpen={() => setShowActivity(true)} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
