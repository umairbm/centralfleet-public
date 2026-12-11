import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, EmptyState, ListRow, Notice, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useAssignableCarriers, useQuote, useStaffMe, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { canChooseCarrier, isQuoteClosed, manualRateBody, QUOTES_MANAGE, quoteVehicleTypes, rateQuotesPath, type ManualRate, type QuoteDetail } from '../../../../api/staff-quotes';
import { words } from '../../../../api/staff';

import { t } from '../../../../i18n';
/**
 * Log a carrier's rate for this quote (web: "Manual rate"), e.g. a price given by phone: one rate per vehicle type on the
 * quote. A carrier that already has a rate here gets it replaced. Ticking "Choose" makes it the quote's carrier cost.
 */
export default function LogRate() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuote(id); const me = useStaffMe(); const quote = detail.data?.inquiry;
  const write = useStaffWrite<ManualRate>({
    run: (api, body) => api.write('POST', rateQuotesPath(id), body),
    success: (_, body) => body.selected ? t('Rate saved and chosen for this quote.') : t('Rate saved.'),
  });
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Log a carrier rate') }} /><CardSkeleton /></ScrollView>;
  if (!quote) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Log a carrier rate') }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')} /></ScrollView>;
  const permissions = me.data?.permissions ?? [];
  const allowed = permissions.includes(QUOTES_MANAGE) && !quote.exception && !isQuoteClosed(quote.status) && Boolean(quote.route_id);
  return <RateForm quote={quote} allowed={allowed} mayChoose={canChooseCarrier(quote, permissions)} write={write} onRefresh={() => void detail.refetch()} />;
}

function RateForm({ quote, allowed, mayChoose, write, onRefresh }: { quote: QuoteDetail; allowed: boolean; mayChoose: boolean; write: ReturnType<typeof useStaffWrite<ManualRate>>; onRefresh(): void }) {
  const [search, setSearch] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const carriers = useAssignableCarriers(q, q.length >= 2);
  const [carrier, setCarrier] = useState<{ id: string; name: string } | null>(null);
  const types = quoteVehicleTypes(quote.vehicles);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [transit, setTransit] = useState(''); const [notes, setNotes] = useState(''); const [choose, setChoose] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = write.pending; const done = Boolean(write.message); const editable = allowed && !busy && !done;
  const excluded = new Set(quote.excluded_carrier_ids);
  const existing = carrier ? quote.rate_quotes.find(rate => rate.carrier_id === carrier.id) : undefined;

  async function save() {
    setProblem(null); write.reset();
    const built = manualRateBody({ carrierId: carrier?.id ?? '', rates, notes, transit, choose: mayChoose && choose }, types);
    if (built.problem || !built.body) { setProblem(built.problem); return; }
    await write.submit(built.body);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Log a carrier rate · {0}', [quote.id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={!quote.route_id ? t('Build the route first, then log carrier rates.') : t('Rates cannot be logged on this quote now.')} />}
      <Card style={{ gap: 10 }}>
        <AppText tone="label">{t('Carrier')}</AppText>
        {carrier ? <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText tone="subheading" style={{ flex: 1 }}>{carrier.name}</AppText>
          {editable && <Button compact variant="ghost" title={t('Change')} onPress={() => setCarrier(null)} />}
        </View> : <>
          <TextField label={t('Search active carriers')} value={search} onChangeText={setSearch} placeholder={t('Name, DOT, MC or city')} autoCorrect={false} editable={editable} />
          {q.length < 2 ? <AppText tone="caption">{t('Type at least 2 letters.')}</AppText>
            : carriers.isPending ? <CardSkeleton />
              : (carriers.data?.carriers ?? []).filter(c => !excluded.has(c.id)).map(c => <ListRow key={c.id} icon="business-outline" title={c.company_name}
                subtitle={[c.city, c.province].filter(Boolean).join(', ') || undefined} onPress={() => { setCarrier({ id: c.id, name: c.company_name }); setSearch(''); }} />)}
        </>}
        {existing && <Notice tone="info" message={t('This carrier already has a rate on this quote. Saving replaces it.')} />}
      </Card>
      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Carrier rate per vehicle type (CAD)')}</AppText>
        {types.map(type => <TextField key={type} label={words(type)} value={rates[type] ?? ''} keyboardType="decimal-pad" maxLength={12} editable={editable}
          onChangeText={value => setRates(current => ({ ...current, [type]: value }))} />)}
        <TextField label={t('Transit time (optional)')} value={transit} onChangeText={setTransit} maxLength={100} editable={editable} placeholder={t('For example: 2 days')} />
        <TextField label={t('Note (optional)')} value={notes} onChangeText={setNotes} maxLength={1000} multiline editable={editable} placeholder={t('For example: price given by phone')} />
        {mayChoose && <Checkbox label={t('Choose this carrier for the quote')} checked={choose} disabled={!editable} onPress={() => setChoose(value => !value)}
          description={t('Its rates become the carrier cost on every vehicle.')} />}
      </Card>
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={onRefresh} />
      {!done && <Button title={t('Save rate')} icon="checkmark" busy={busy} disabled={!allowed || busy} onPress={() => void save()} />}
      {done && <Button title={t('Back to the quote')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
