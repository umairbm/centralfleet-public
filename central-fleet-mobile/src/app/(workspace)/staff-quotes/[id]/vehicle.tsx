import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, CardSkeleton, EmptyState, Notice, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useQuote, useStaffMe, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { QuoteVehicleFields } from '../../../../features/staff/quote-forms';
import {
  canEditVehicles, draftFromVehicle, emptyQuoteVehicle, quoteVehicleProblem, quoteVehiclesPath, vehicleBody, vehicleChanges, vehiclePath,
  type QuoteDetail, type QuoteVehicle, type QuoteVehicleDraft,
} from '../../../../api/staff-quotes';

import { t } from '../../../../i18n';
/**
 * Add a car to a quote, or fix one (web: "Add vehicle", the VIN and the type/transport/condition edits). Only changed
 * fields are sent. Prices stay as they are; set them again from "Send quote" if the car changed type.
 */
export default function QuoteVehicleScreen() {
  const { id = '', vehicleId } = useLocalSearchParams<{ id: string; vehicleId?: string }>();
  const detail = useQuote(id); const me = useStaffMe(); const quote = detail.data?.inquiry;
  const title = vehicleId ? t('Edit vehicle') : t('Add vehicle');
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title }} /><CardSkeleton /></ScrollView>;
  if (!quote) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')} /></ScrollView>;
  const original = vehicleId ? quote.vehicles.find(v => v.id === vehicleId) : undefined;
  if (vehicleId && !original) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title }} />
    <EmptyState icon="car-outline" title={t('Vehicle not found')} message={t('It may have been removed from this quote.')} /></ScrollView>;
  return <VehicleForm quote={quote} original={original} title={title} allowed={canEditVehicles(quote, me.data?.permissions ?? [])} onRefresh={() => void detail.refetch()} />;
}

function VehicleForm({ quote, original, title, allowed, onRefresh }: { quote: QuoteDetail; original?: QuoteVehicle; title: string; allowed: boolean; onRefresh(): void }) {
  const [draft, setDraft] = useState<QuoteVehicleDraft>(() => original ? draftFromVehicle(original) : emptyQuoteVehicle());
  const [problem, setProblem] = useState<string | null>(null);
  const write = useStaffWrite<Record<string, unknown>>({
    run: (api, body) => original ? api.write('PATCH', vehiclePath(quote.id, original.id), body) : api.write('POST', quoteVehiclesPath(quote.id), body),
    success: original ? t('Vehicle updated.') : t('Vehicle added to the quote.'),
  });
  const done = Boolean(write.message); const editable = allowed && !write.pending && !done;

  async function save() {
    setProblem(null); write.reset();
    const bad = quoteVehicleProblem(draft, false); if (bad) { setProblem(bad); return; }
    const vin = draft.vin && quote.vehicles.find(v => v.id !== original?.id && (v.vin ?? '').toUpperCase() === draft.vin);
    if (vin && !/^0+$/.test(draft.vin)) { setProblem(t('VIN {0} is already on this quote.', [draft.vin])); return; }
    const body = original ? vehicleChanges(original, draft) : vehicleBody(draft);
    if (!body) { setProblem(t('Nothing changed.')); return; }
    await write.submit(body);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: `${title} · ${quote.id}` }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={t('Vehicles cannot be changed on a converted or cancelled quote.')} />}
      {original?.quoted_price != null && <Notice tone="info" message={t('Changing the type does not change the prices. Check them again before sending the quote.')} />}
      <QuoteVehicleFields title={original ? t('Vehicle') : t('New vehicle')} vehicle={draft} disabled={!editable} onChange={patch => setDraft(d => ({ ...d, ...patch }))} />
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      {!done && <Button title={original ? t('Save changes') : t('Add vehicle')} icon="checkmark" busy={write.pending} disabled={!allowed || write.pending} onPress={() => void save()} />}
      {done && <Button title={t('Back to the quote')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
