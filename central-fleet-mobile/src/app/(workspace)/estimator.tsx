import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AppText, Button, Card, Notice, SectionHeader, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useIsOnline } from '../../features/loads/queries';
import { FilterChips } from '../../features/customer/components';
import { PROVINCES } from '../../features/customer/booking';
import { citySuggestions, DEMO_CITIES, demoEstimate, estimatorReady, estimatorView, type EstimatorAnswer, type EstimatorView } from '../../features/customer/estimator';
import { moneyCad } from '../../api/customer';
import { vehicleTypeLabel, type VehicleType } from '../../api/carrier';

import { t, tn } from '../../i18n';
type Place = { city: string; province: string };
const typeLabel = (type: string) => vehicleTypeLabel[type as VehicleType] ?? type;

/**
 * "Get an estimate", as on the web portal: type the pickup and drop-off cities, see the instant price per
 * vehicle type on that lane. Nothing is booked. "Request quote" opens Request transport with both cities filled in.
 */
export default function Estimator() {
  const { session, api } = useAuth(); const online = useIsOnline();
  const [pickup, setPickup] = useState<Place>({ city: '', province: 'ON' }); const [delivery, setDelivery] = useState<Place>({ city: '', province: 'ON' });
  const [result, setResult] = useState<{ key: string; view: EstimatorView } | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  // Known lane cities, read once when the screen opens (suggestions only; any city can be typed).
  const cities = useQuery({ queryKey: [session?.key, 'customer', 'estimator-cities'], staleTime: 30 * 60_000, enabled: session?.accountType === 'customer' && (session.demo || Boolean(api)),
    queryFn: async ({ signal }) => session?.demo ? DEMO_CITIES : (await api!.get<{ cities: string[] }>('/api/portal/estimator/cities', signal)).cities ?? [] });
  const key = `${pickup.city.trim().toLowerCase()}|${delivery.city.trim().toLowerCase()}`;
  const view = result?.key === key ? result.view : null;
  const ready = estimatorReady(pickup.city, delivery.city);

  async function check() {
    if (busy || !ready) return;
    if (!online) { setError(t('You are offline. Reconnect to see prices.')); return; }
    setBusy(true); setError(null);
    try {
      const body = { pickup_city: pickup.city.trim(), delivery_city: delivery.city.trim() };
      const answer = session?.demo ? demoEstimate(body.pickup_city, body.delivery_city) : await api!.write<EstimatorAnswer>('POST', '/api/portal/estimator/rates', body);
      setResult({ key, view: estimatorView(answer) });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  function requestQuote() {
    router.push({ pathname: '/(workspace)/book', params: { pickupCity: pickup.city.trim(), pickupProvince: pickup.province, deliveryCity: delivery.city.trim(), deliveryProvince: delivery.province } });
  }

  if (session?.accountType !== 'customer') return <ScrollView contentContainerStyle={styles.page}><Notice message={t('Estimates are available to customer accounts.')} /></ScrollView>;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <AppText tone="muted">{t('Type the pickup and drop-off cities, then compare instant rates by vehicle type for your route. Nothing is booked.')}</AppText>
      {!online && <Notice tone="warning" message={t('You are offline. Reconnect to see prices.')} />}
      <PlaceFields title={t('Pickup')} place={pickup} cities={cities.data ?? []} onChange={setPickup} />
      <PlaceFields title={t('Drop-off')} place={delivery} cities={cities.data ?? []} onChange={setDelivery} />
      <Button title={view ? t('Check again') : t('See rates')} icon="calculator-outline" busy={busy} disabled={!ready || busy} onPress={() => void check()} />
      {!ready && <AppText tone="caption">{t('Enter pickup and drop-off cities to see rates for each vehicle type on your route.')}</AppText>}
      {error && <Notice error message={error} />}
      {view && <Result view={view} onRequest={requestQuote} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}

function PlaceFields({ title, place, cities, onChange }: { title: string; place: Place; cities: string[]; onChange(place: Place): void }) {
  const suggestions = citySuggestions(cities, place.city);
  return <Card style={{ gap: 10 }}>
    <AppText tone="label">{title}</AppText>
    <TextField label={t('City')} value={place.city} placeholder="Toronto" maxLength={100} autoCorrect={false} onChangeText={city => onChange({ ...place, city })} />
    {suggestions.length > 0 && <FilterChips options={suggestions.map(city => ({ value: city, label: city }))} value="" onChange={city => onChange({ ...place, city })} />}
    <AppText tone="caption">{t('Province')}</AppText>
    <FilterChips options={PROVINCES.map(p => ({ value: p, label: p }))} value={place.province} onChange={province => onChange({ ...place, province })} />
  </Card>;
}

function Result({ view, onRequest }: { view: EstimatorView; onRequest(): void }) {
  if (view.kind !== 'priced') return <Notice tone="info" title={view.kind === 'custom' ? t('Custom route review') : t('No instant pricing')}
    message={view.kind === 'custom'
      ? t('{0} is not on our standard lane list. Our team will review your request and respond within one business day.', [view.route])
      : t('We do not have published rates for {0} yet. Request a quote and our team will get back to you.', [view.route])}>
    <Button compact title={t('Request quote')} icon="send-outline" onPress={onRequest} />
  </Notice>;
  return <>
    <SectionHeader title={t('Rates for your route')} />
    <Card style={{ gap: 0 }}>
      <AppText tone="caption" style={{ paddingBottom: 6 }}>{view.route} · {tn(view.priced.length, '{0} vehicle type with instant pricing', '{0} vehicle types with instant pricing')}</AppText>
      {view.priced.map((rate, index) => <View key={rate.vehicle_type} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 10 }, index > 0 && { borderTopWidth: 1, borderTopColor: colors.divider }]}>
        <AppText>{typeLabel(rate.vehicle_type)}</AppText>
        <AppText tone="subheading">{moneyCad(rate.customer_rate)}</AppText>
      </View>)}
      {view.unpriced.length > 0 && <AppText tone="caption" style={{ paddingTop: 6 }}>{t('Price on request: {0}', [view.unpriced.map(rate => typeLabel(rate.vehicle_type)).join(', ')])}</AppText>}
    </Card>
    <AppText tone="caption">{t('Prices are per vehicle, before tax. The price is confirmed when you book.')}</AppText>
    <Button title={t('Request quote')} icon="send-outline" secondary onPress={onRequest} />
    <AppText tone="caption">{t('If you did not find your vehicle type, Request quote opens the transport request with your pickup and drop-off already filled in.')}</AppText>
  </>;
}
