import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, TextField, styles } from '../../../components/ui';
import { errorMessage } from '../../../features/auth/provider';
import { useCarrierWrite, useRateRequests } from '../../../features/carrier/queries';
import { QuoteForm } from '../../../features/carrier/quote-form';
import { draftFrom, emptyQuote, inquiryLane, isInquiryRequest, outcomeLabel, requestBucket, requestedTypes, vehicleLines, type QuoteBody } from '../../../features/carrier/quote';
import { money, vehicleTypeLabel, type VehicleType } from '../../../api/carrier';
import { formatDateTime, formatDay, place } from '../../../lib/format';

import { t } from '../../../i18n';
/** One price request: what Central Fleet asks, then the carrier's quote or a reasoned decline. */
export default function RequestDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const requests = useRateRequests();
  const request = requests.data?.route_requests.find(item => item.id === id);
  const [declining, setDeclining] = useState(false); const [reason, setReason] = useState('');
  const path = `/api/carriers/rate-requests/${encodeURIComponent(id)}`;
  const quote = useCarrierWrite<QuoteBody>({ run: (api, body) => api.write('POST', path + '/submit-route-quote', body), invalidate: [['rate-requests'], ['rates-summary'], ['rates']],
    success: t('Quote sent. Central Fleet will let you know the outcome.') });
  const decline = useCarrierWrite<string>({ run: (api, text) => api.write('POST', path + '/decline-route-quote', { reason: text.trim() || undefined }),
    invalidate: [['rate-requests']], success: t('Request declined. Thank you for letting us know.') });

  if (requests.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /></ScrollView>;
  if (requests.isError) return <ScrollView contentContainerStyle={styles.page}><Notice error message={errorMessage(requests.error)} /></ScrollView>;
  if (!request) return <ScrollView contentContainerStyle={styles.page}><Card><EmptyState icon="search-outline" title={t('Request not found')} message={t('It may have been withdrawn. Pull to refresh the Requests tab.')} /></Card></ScrollView>;

  const bucket = requestBucket(request);
  const canQuote = bucket !== 'closed';
  const types = requestedTypes(request);
  const inquiry = isInquiryRequest(request); const vehicles = vehicleLines(request);
  const lane = `${place(request.origin_city, request.origin_province)} → ${place(request.destination_city, request.destination_province)}`;
  const replied = Object.entries(request.reply_rates ?? {}).filter(([, value]) => value) as [VehicleType, { carrier_rate: number | null; na?: boolean }][];
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Stack.Screen options={{ title: t('Price request') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 8 }}>
        <Pill label={bucket === 'waiting' ? t('Needs your price') : bucket === 'answered' ? t('Quote sent') : request.closed_outcome ? outcomeLabel[request.closed_outcome] : t('Closed')}
          tone={bucket === 'waiting' ? 'warning' : bucket === 'answered' ? 'info' : request.closed_outcome === 'booked' ? 'success' : 'neutral'} />
        <AppText tone="heading">{lane}</AppText>
        <AppText tone="caption">{t('Requested {0}', [formatDateTime(request.created_at)])}</AppText>
        {request.notes && <AppText tone="muted">{request.notes}</AppText>}
      </Card>
      {inquiry && <Card style={{ gap: 0, paddingVertical: 6 }}>
        {vehicles.length > 0 ? <View style={{ gap: 4, paddingVertical: 8 }}>
          <AppText style={{ fontWeight: '600' }}>{vehicles.length === 1 ? t('Vehicle') : t('Vehicles ({0})', [vehicles.length])}</AppText>
          {vehicles.map((line, index) => <AppText key={index} tone="caption">{line}</AppText>)}
        </View> : <ListRow icon="car-outline" title={t('Vehicles')} subtitle={types.map(type => vehicleTypeLabel[type]).join(', ')} />}
        {request.inquiry_preferred_date && <ListRow icon="calendar-outline" title={t('Wanted')} subtitle={formatDay(request.inquiry_preferred_date) ?? undefined} />}
        {inquiryLane(request.inquiry_location) && <ListRow icon="location-outline" title={t('Customer\'s route')} subtitle={inquiryLane(request.inquiry_location) ?? undefined} />}
      </Card>}
      {replied.length > 0 && <Card style={{ gap: 6 }}>
        <AppText tone="label">{t('Your quote{0}', [request.replied_at ? ` · ${formatDateTime(request.replied_at)}` : ''])}</AppText>
        {replied.map(([type, value]) => <View key={type} style={[styles.row, { justifyContent: 'space-between' }]}>
          <AppText>{vehicleTypeLabel[type] ?? type}</AppText><AppText style={{ fontWeight: '700' }}>{value.na ? t('Not available') : money(value.carrier_rate)}</AppText></View>)}
        {request.reply_transit != null && <AppText tone="caption">{t('Transit: {0} days', [String(request.reply_transit)])}</AppText>}
        {request.contract_end_date && <AppText tone="caption">{t('Valid until {0}', [formatDay(request.contract_end_date)])}</AppText>}
        {request.reply_notes && <AppText tone="muted">{request.reply_notes}</AppText>}
      </Card>}
      {request.decline_reason && <Notice tone="neutral" title={t('You declined')} message={request.decline_reason} />}

      {quote.message && <Notice tone={quote.demo ? 'info' : 'success'} message={quote.message} />}
      {quote.error && <Notice error message={quote.error} />}
      {decline.message && <Notice tone={decline.demo ? 'info' : 'success'} message={decline.message} />}
      {decline.error && <Notice error message={decline.error} />}

      {canQuote && <QuoteForm key={request.id + (request.replied_at ?? '')} initial={replied.length ? draftFrom(request) : emptyQuote()} types={types}
        requireTransit={inquiry} busy={quote.pending} submitLabel={bucket === 'answered' ? t('Update my quote') : t('Send my quote')} onSubmit={body => void quote.submit(body)} />}
      {bucket === 'waiting' && !declining && <Button title={t('I can’t take this route')} variant="ghost" icon="close-circle-outline" disabled={quote.pending} onPress={() => setDeclining(true)} />}
      {bucket === 'waiting' && declining && <Card style={{ gap: 12 }}>
        <AppText tone="subheading">{t('Decline this request?')}</AppText>
        <AppText tone="muted">{t('Central Fleet will stop asking you about it. A short reason helps us send you better routes.')}</AppText>
        <TextField label={t('Reason (optional)')} value={reason} onChangeText={setReason} maxLength={500} placeholder={t('No trucks that week, out of my area…')} />
        <Button title={t('Decline request')} variant="danger" busy={decline.pending} onPress={() => void decline.submit(reason).then(() => setDeclining(false))} />
        <Button title={t('Keep this request')} variant="ghost" disabled={decline.pending} onPress={() => setDeclining(false)} />
      </Card>}
    </ScrollView>
  </KeyboardAvoidingView>;
}

