import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, Notice, styles } from '../../../components/ui';
import { useCarrierWrite, useLaneRates } from '../../../features/carrier/queries';
import { QuoteForm } from '../../../features/carrier/quote-form';
import { emptyQuote, type QuoteBody, type QuoteDraft } from '../../../features/carrier/quote';
import { laneName, RATE_STATUSES, VEHICLE_TYPES, type RateStatus, type VehicleType } from '../../../api/carrier';

import { t } from '../../../i18n';
/** Set or update the carrier's price on one route, or mark the route no longer available. */
export default function LaneRateEditor() {
  const params = useLocalSearchParams<{ routeId: string; status?: string; q?: string; lane?: string }>();
  const routeId = params.routeId ?? '';
  const status = (RATE_STATUSES as readonly string[]).includes(params.status ?? '') ? params.status as RateStatus : null;
  const lanes = useLaneRates(status ?? 'current', params.q ?? '');
  const lane = status ? lanes.data?.lanes.find(item => item.route_id === routeId) : undefined;
  const [unavailable, setUnavailable] = useState(false);
  const base = `/api/carriers/rates/lane/${encodeURIComponent(routeId)}`;
  const save = useCarrierWrite<QuoteBody>({ run: (api, body) => api.write('POST', base + '/submit', body), invalidate: [['rates'], ['rates-summary'], ['rate-catalog']],
    success: lane ? t('Price updated. Central Fleet now uses it for this route.') : t('Route added to your rates.') });
  const drop = useCarrierWrite<void>({ run: api => api.write('POST', base + '/unavailable'), invalidate: [['rates'], ['rates-summary']], success: t('Marked as no longer available.') });

  if (status && lanes.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /></ScrollView>;
  const title = lane ? laneName(lane) : params.lane ?? t('Route');
  // Web carrier "My rates": editing a route shows every type; adding one shows Sedan, SUV, Pickup, Van (the rest under "Show all").
  const types: VehicleType[] = lane ? [...VEHICLE_TYPES] : ['sedan', 'suv', 'pickup', 'van'];
  const initial: QuoteDraft = { ...emptyQuote(), contractEnd: lane?.contract_end_date?.slice(0, 10) ?? '', notes: lane?.notes ?? '',
    rates: Object.fromEntries(Object.entries(lane?.rates ?? {}).map(([type, rate]) => [type, String(rate)])) };
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Stack.Screen options={{ title: lane ? t('Edit my price') : t('Add a route') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 4 }}><AppText tone="label">{t('Route')}</AppText><AppText tone="heading">{title}</AppText>
        {lane && <AppText tone="caption">{t('{0} loads shipped on this route', [lane.total_orders])}</AppText>}</Card>
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
      {save.error && <Notice error message={save.error} />}
      {drop.message && <Notice tone={drop.demo ? 'info' : 'success'} message={drop.message} />}
      {drop.error && <Notice error message={drop.error} />}
      <QuoteForm initial={initial} types={types} requireTransit={false} busy={save.pending} submitLabel={lane ? t('Save my price') : t('Add route with this price')}
        onSubmit={body => void save.submit(body)} />
      {lane && status !== 'declined' && <Button title={t('I no longer run this route')} variant="ghost" icon="remove-circle-outline" onPress={() => setUnavailable(true)} />}
      {save.message && !save.error && <Button title={t('Back to my rates')} variant="ghost" onPress={() => router.back()} />}
    </ScrollView>
    <ConfirmDialog visible={unavailable} destructive busy={drop.pending} title={t('Stop offering this route?')} confirmLabel={t('Mark not available')}
      message={t('Dispatch will stop offering you work on it. Your prices stay on file, and saving a price later turns it back on.')}
      onCancel={() => setUnavailable(false)} onConfirm={() => void drop.submit(undefined).then(() => setUnavailable(false))} />
  </KeyboardAvoidingView>;
}
