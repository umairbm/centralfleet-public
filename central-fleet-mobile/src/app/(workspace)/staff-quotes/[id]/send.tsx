import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useQuote, useStaffMe, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { changedPrices, QUOTES_MANAGE, quotePriceProblems, sendQuotePath, vehiclePath, type QuoteDetail } from '../../../../api/staff-quotes';
import { moneyCad } from '../../../../api/customer';
import { words } from '../../../../api/staff';

import { t } from '../../../../i18n';
type Send = { prices: { id: string; amount: number }[]; notify: boolean };

/**
 * Send the quote to the customer (web: "Send quote to customer" / "Resend quote"): a customer price on every vehicle,
 * then the quote goes to the customer portal, with an email unless unticked. Only changed prices are saved first.
 */
export default function SendQuote() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuote(id); const me = useStaffMe(); const quote = detail.data?.inquiry;
  const write = useStaffWrite<Send, { message?: string }>({
    run: async (api, input) => {
      for (const price of input.prices) await api.write('PATCH', vehiclePath(id, price.id), { quoted_price: price.amount });
      return api.write('POST', sendQuotePath(id), { notify_customer: input.notify });
    },
    success: out => out?.message ?? t('Quote sent to customer.'),
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Send quote') }} /><CardSkeleton /></ScrollView>;
  if (!quote) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Send quote') }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')} /></ScrollView>;
  const allowed = (me.data?.permissions ?? []).includes(QUOTES_MANAGE) && !quote.exception && ['shopping', 'quoted'].includes(quote.status);
  return <SendForm quote={quote} allowed={allowed} write={write} onRefresh={() => void detail.refetch()} />;
}

function SendForm({ quote, allowed, write, onRefresh }: { quote: QuoteDetail; allowed: boolean; write: ReturnType<typeof useStaffWrite<Send, { message?: string }>>; onRefresh(): void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries(quote.vehicles.map(v => [v.id, v.quoted_price != null ? String(v.quoted_price) : ''])));
  const [notify, setNotify] = useState(true); const [problem, setProblem] = useState<string | null>(null);
  const busy = write.pending; const done = Boolean(write.message);

  async function send() {
    setProblem(null); write.reset();
    const checked = quotePriceProblems(quote.vehicles, drafts);
    if (checked.problem) { setProblem(checked.problem); return; }
    await write.submit({ prices: changedPrices(quote.vehicles, checked.prices), notify });
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Send quote · {0}', [quote.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={quote.exception ? t('This quote is on hold. Resolve the exception first.') : t('This quote cannot be sent now (status {0}, or no "Manage quotes" permission).', [quote.status])} />}
      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Customer price per vehicle (CAD, before tax)')}</AppText>
        {quote.vehicles.map(vehicle => <View key={vehicle.id} style={{ gap: 4 }}>
          <TextField label={[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || words(vehicle.vehicle_type)} value={drafts[vehicle.id] ?? ''}
            onChangeText={value => setDrafts(current => ({ ...current, [vehicle.id]: value }))} keyboardType="decimal-pad" maxLength={12} editable={allowed && !busy && !done}
            hint={vehicle.quoted_carrier_cost != null ? t('Carrier cost {0}', [moneyCad(vehicle.quoted_carrier_cost)]) : t('No carrier chosen yet')} />
        </View>)}
      </Card>
      <Card style={{ gap: 8 }}>
        <Checkbox label={t('Email the quote to the customer')} checked={notify} disabled={!allowed || busy || done} onPress={() => setNotify(value => !value)}
          description={t('Untick to only put it in their portal (for example when you already told them by phone).')} />
      </Card>
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      {!done && <Button title={quote.status === 'quoted' ? t('Resend quote') : t('Send quote')} icon="send" busy={busy} disabled={!allowed || busy} onPress={() => void send()} />}
      {done && <Button title={t('Back to the quote')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
