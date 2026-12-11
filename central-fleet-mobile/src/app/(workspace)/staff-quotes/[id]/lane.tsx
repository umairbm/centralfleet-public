import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, CardSkeleton, EmptyState, Notice, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useCustomerLocations, useQuote, useStaffMe, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { QuoteStopFields } from '../../../../features/staff/quote-forms';
import { canEditLane, laneBody, laneDraft, quotePath, quoteStopProblem, type QuoteDetail, type QuoteStopDraft } from '../../../../api/staff-quotes';

import { t } from '../../../../i18n';
/**
 * Fix the pickup and delivery addresses (web: the quote page's address edit). Orders already made from this quote get the
 * new addresses too, as on the web.
 */
export default function QuoteLane() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuote(id); const me = useStaffMe(); const quote = detail.data?.inquiry;
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Pickup and delivery') }} /><CardSkeleton /></ScrollView>;
  if (!quote) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Pickup and delivery') }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')} /></ScrollView>;
  return <LaneForm quote={quote} allowed={canEditLane(quote, me.data?.permissions ?? [])} onRefresh={() => void detail.refetch()} />;
}

function LaneForm({ quote, allowed, onRefresh }: { quote: QuoteDetail; allowed: boolean; onRefresh(): void }) {
  const [lane, setLane] = useState(() => laneDraft(quote));
  const locations = useCustomerLocations(quote.customer_id);
  const [problem, setProblem] = useState<string | null>(null);
  const write = useStaffWrite<ReturnType<typeof laneBody>>({ run: (api, body) => api.write('PATCH', quotePath(quote.id), body), success: t('Pickup and delivery updated on this quote and any orders made from it.') });
  const done = Boolean(write.message); const editable = allowed && !write.pending && !done;
  const set = (side: 'pickup' | 'delivery', patch: Partial<QuoteStopDraft>) => setLane(l => ({ ...l, [side]: { ...l[side], ...patch } }));

  async function save() {
    setProblem(null); write.reset();
    const bad = quoteStopProblem(lane.pickup, true) ?? quoteStopProblem(lane.delivery, false); if (bad) { setProblem(bad); return; }
    await write.submit(laneBody(lane.pickup, lane.delivery));
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Pickup and delivery · {0}', [quote.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={t('The addresses of a cancelled quote cannot be changed.')} />}
      {quote.route_id && <Notice tone="info" message={t('Changing a city does not change the route or the carrier rates. Check them on the web admin.')} />}
      <QuoteStopFields title={t('Pickup')} stop={lane.pickup} onChange={patch => set('pickup', patch)} locations={locations.data?.locations} disabled={!editable} />
      <QuoteStopFields title={t('Delivery')} stop={lane.delivery} onChange={patch => set('delivery', patch)} locations={locations.data?.locations} disabled={!editable} />
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      {!done && <Button title={t('Save addresses')} icon="checkmark" busy={write.pending} disabled={!allowed || write.pending} onPress={() => void save()} />}
      {done && <Button title={t('Back to the quote')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
