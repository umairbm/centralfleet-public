import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { AppText, Button, Card, Checkbox, Notice, SectionHeader, TextField, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { colors } from '../../design/theme';
import { localToday } from '../../lib/format';
import { VEHICLE_TYPES, vehicleTypeLabel, type VehicleType } from '../../api/carrier';
import { buildQuote, type QuoteBody, type QuoteDraft } from './quote';

import { t } from '../../i18n';
/** Per-vehicle carrier rates plus transit, price end date, fuel and notes. Used by rate requests and My rates. */
export function QuoteForm({ initial, types, requireTransit, submitLabel, busy, onSubmit }: {
  initial: QuoteDraft; types: VehicleType[]; requireTransit: boolean; submitLabel: string; busy: boolean; onSubmit(body: QuoteBody): void;
}) {
  const [draft, setDraft] = useState(initial);
  const [showAll, setShowAll] = useState(() => VEHICLE_TYPES.some(type => !types.includes(type) && (initial.rates[type] || initial.na[type])));
  const [error, setError] = useState<string | null>(null);
  const shown = showAll ? [...VEHICLE_TYPES] : types;
  const set = (patch: Partial<QuoteDraft>) => { setError(null); setDraft(current => ({ ...current, ...patch })); };
  function submit() {
    const result = buildQuote(draft, { types: shown, requireTransit, today: localToday() });
    if ('error' in result) { setError(result.error); return; }
    onSubmit(result.body);
  }
  return <View style={{ gap: 14 }}>
    <Card style={{ gap: 4 }}>
      <SectionHeader title={t('Your rate per vehicle')} />
      <AppText tone="caption">{t('Your price before tax, in Canadian dollars. Leave a type blank if you do not price it, or mark it not available.')}</AppText>
      {shown.map(type => <View key={type} style={[styles.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.divider, gap: 10 }]}>
        <AppText style={{ flex: 1, fontWeight: '600' }}>{vehicleTypeLabel[type]}</AppText>
        {draft.na[type] ? <AppText tone="muted" style={{ width: 118, textAlign: 'right' }}>{t('Not available')}</AppText>
          : <View style={[styles.row, { gap: 4 }]}><AppText tone="muted">$</AppText>
            {/* Fixed width with minWidth 0: browsers otherwise size inputs to ~20 characters and overflow the card. */}
            <TextInput accessibilityLabel={t('{0} rate', [vehicleTypeLabel[type]])} value={draft.rates[type] ?? ''} inputMode="decimal" placeholder="0" placeholderTextColor={colors.subtle}
              onChangeText={value => set({ rates: { ...draft.rates, [type]: value } })} style={[styles.input, { width: 104, minWidth: 0, minHeight: 44, paddingVertical: 8, paddingHorizontal: 10, textAlign: 'right' }]} /></View>}
        <Button compact variant="ghost" style={{ minWidth: 72 }} title={draft.na[type] ? t('Price') : t('N/A')} onPress={() => set({ na: { ...draft.na, [type]: !draft.na[type] } })} />
      </View>)}
      {!showAll && types.length < VEHICLE_TYPES.length && <Button compact variant="ghost" icon="add" title={t('Show all vehicle types')} onPress={() => setShowAll(true)} />}
    </Card>
    <Card style={{ gap: 14 }}>
      <TextField label={requireTransit ? t('Transit days') : t('Transit days (optional)')} hint={t('For example 3, or a range like 4-5.')} value={draft.transit} inputMode="numeric"
        onChangeText={transit => set({ transit })} />
      <DateField label={t('Price valid until (optional)')} value={draft.contractEnd} minimumDate={localToday()} onChange={contractEnd => set({ contractEnd })} />
      {draft.contractEnd ? <Button compact variant="ghost" title={t('Clear end date')} onPress={() => set({ contractEnd: '' })} /> : null}
      <Checkbox label={t('Fuel is included in these rates')} checked={draft.fuelIncluded} onPress={() => set({ fuelIncluded: !draft.fuelIncluded })} />
      {!draft.fuelIncluded && <TextField label={t('Fuel surcharge (%)')} value={draft.fuelPercent} inputMode="decimal" onChangeText={fuelPercent => set({ fuelPercent })} hint={t('Added on top of each rate.')} />}
      <TextField label={t('Notes (optional)')} multiline value={draft.notes} onChangeText={notes => set({ notes })} maxLength={2000} placeholder={t('Trucks per week, conditions…')} />
    </Card>
    {error && <Notice error message={error} />}
    <Button title={submitLabel} icon="send" busy={busy} onPress={submit} />
  </View>;
}
