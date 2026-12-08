import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, TextField, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useCustomerQuote, useCustomerWrite } from '../../../features/customer/queries';
import { moneyCad, quoteBanner, quoteStatusLabel, quoteStatusTone, quoteTotal, type CustomerQuote } from '../../../api/customer';
import { formatDay, vehicleTitle } from '../../../lib/format';
import { QuoteDocumentsSection } from '../../../features/customer/quote-documents-section';

type Decision = { action: 'accept' | 'decline'; reason: string | null };

/** A quote: what is moved, where, for how much, and the customer's answer (sent once, confirmed first). */
export default function QuoteDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const quote = useCustomerQuote(id);
  const [asking, setAsking] = useState<Decision['action'] | null>(null); const [reason, setReason] = useState('');
  const decide = useCustomerWrite<Decision, { quote: CustomerQuote }>({
    run: (api, body) => api.write('POST', `/api/portal/quotes/${encodeURIComponent(id)}/decision`, body),
    invalidate: [['quote', id], ['quotes'], ['orders'], ['counts']],
    success: (_, input) => input.action === 'accept' ? 'Quote accepted. We will confirm next steps shortly.' : 'Quote declined. Thank you for letting us know.',
  });
  async function confirm() {
    if (!asking) return;
    const done = await decide.submit({ action: asking, reason: asking === 'decline' ? reason.trim().slice(0, 500) || null : null });
    setAsking(null);
    if (done !== undefined) void quote.refetch();
  }

  if (quote.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Quote' }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (quote.isError || !quote.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Quote' }} />
    <EmptyState icon="alert-circle-outline" title="Quote not available" message={quote.error ? errorMessage(quote.error) : 'This quote could not be found.'}
      action={<Button compact variant="ghost" title="Try again" onPress={() => void quote.refetch()} />} /></ScrollView>;

  const q = quote.data; const total = quoteTotal(q); const banner = quoteBanner(q, formatDay);
  const open = q.status === 'sent_to_customer' && total != null;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={quote.isRefetching} onRefresh={() => void quote.refetch()} tintColor={colors.brand} />}>
      <Stack.Screen options={{ title: q.id }} />
      <Notice tone={banner.tone} message={banner.message} />
      <Card style={{ gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{q.id}</AppText><Pill label={quoteStatusLabel(q.status)} tone={quoteStatusTone(q.status)} /></View>
        <AppText tone="title">{total != null ? moneyCad(total) : 'Price coming soon'}</AppText>
        {total != null && q.vehicles.length > 1 && q.customer_price_per_unit && <AppText tone="muted">{moneyCad(q.customer_price_per_unit)} per vehicle · {q.vehicles.length} vehicles</AppText>}
        {q.transit_days_estimate != null && <AppText tone="muted">About {q.transit_days_estimate} day{q.transit_days_estimate === 1 ? '' : 's'} in transit</AppText>}
      </Card>

      <Card style={{ gap: 8 }}>
        <AppText tone="label">Pickup</AppText>
        <AppText>{q.pickup_address ?? 'Address pending'}</AppText>
        {q.pickup_date_requested && <AppText tone="caption">Requested {formatDay(q.pickup_date_requested)}</AppText>}
        <AppText tone="label" style={{ marginTop: 6 }}>Delivery</AppText>
        <AppText>{q.delivery_address ?? 'Address pending'}</AppText>
        {q.delivery_date_requested && <AppText tone="caption">Requested {formatDay(q.delivery_date_requested)}</AppText>}
      </Card>

      <SectionHeader title={`Vehicles (${q.vehicles.length})`} />
      <Card style={{ gap: 10 }}>
        {q.vehicles.length === 0 && <AppText tone="muted">Vehicle details pending.</AppText>}
        {q.vehicles.map(v => <View key={v.id} style={[styles.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontWeight: '600' }}>{[vehicleTitle(v), v.trim].filter(Boolean).join(' ')}</AppText>
            {v.vin && <AppText tone="caption">VIN …{v.vin.slice(-8)}</AppText>}
          </View>
          {v.customer_price && <AppText>{moneyCad(v.customer_price)}</AppText>}
        </View>)}
      </Card>
      {q.special_instructions && <Notice tone="neutral" title="Notes" message={q.special_instructions} />}

      {decide.message && <Notice tone={decide.demo ? 'info' : 'success'} message={decide.message} />}
      {decide.error && <Notice error message={decide.error} />}
      {open && !decide.message && <>
        <Button title={`Accept ${moneyCad(total)}`} icon="checkmark-circle-outline" busy={decide.pending && asking === 'accept'} disabled={decide.pending} onPress={() => setAsking('accept')} />
        <TextField label="Reason if you decline (optional)" value={reason} onChangeText={setReason} maxLength={500} placeholder="For example: found another option, dates changed" />
        <Button title="Decline quote" variant="danger" busy={decide.pending && asking === 'decline'} disabled={decide.pending} onPress={() => setAsking('decline')} />
      </>}
      <ConfirmDialog visible={asking !== null} busy={decide.pending} destructive={asking === 'decline'}
        title={asking === 'accept' ? 'Accept this quote?' : 'Decline this quote?'} confirmLabel={asking === 'accept' ? 'Accept quote' : 'Decline quote'}
        message={asking === 'accept' ? `You agree to ${moneyCad(total)} for ${q.vehicles.length || 'these'} vehicle${q.vehicles.length === 1 ? '' : 's'}. Our team will confirm the next steps.` : 'We will close this quote. You can ask us for a new price at any time.'}
        onCancel={() => setAsking(null)} onConfirm={() => void confirm()} />
      <QuoteDocumentsSection quoteId={q.id} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
