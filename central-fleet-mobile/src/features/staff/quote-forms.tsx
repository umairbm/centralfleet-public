import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, Checkbox, IconButton, ListRow, Notice, Segmented, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { useAuth } from '../auth/provider';
import { FilterChips } from '../customer/components';
import { cleanVin, QUOTE_PROVINCES, STAFF_VEHICLE_TYPES, vinDecodePath, type CustomerLocation, type QuoteStopDraft, type QuoteVehicleDraft } from '../../api/staff-quotes';

import { t } from '../../i18n';
/** Pickup or delivery on a quote: street address, city, province, or one of the customer's saved addresses. */
export function QuoteStopFields({ title, stop, onChange, locations = [], disabled }: {
  title: string; stop: QuoteStopDraft; onChange(patch: Partial<QuoteStopDraft>): void; locations?: CustomerLocation[]; disabled?: boolean;
}) {
  const [showSaved, setShowSaved] = useState(false);
  return <Card style={{ gap: 10 }}>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
      <AppText tone="label">{title}</AppText>
      {locations.length > 0 && !disabled && <Button compact variant="ghost" title={showSaved ? t('Hide saved addresses') : t('Saved addresses')} icon="bookmark-outline" onPress={() => setShowSaved(v => !v)} />}
    </View>
    {showSaved && locations.map(location => <ListRow key={location.id} icon="location-outline" title={location.name || location.address}
      subtitle={[location.address, location.city, location.province].filter(Boolean).join(', ')}
      onPress={() => { onChange({ address: location.address, city: location.city, province: (QUOTE_PROVINCES as readonly string[]).includes(location.province) ? location.province : stop.province }); setShowSaved(false); }} />)}
    <TextField label={t('Street address')} value={stop.address} onChangeText={address => onChange({ address })} maxLength={300} editable={!disabled} autoCorrect={false} />
    <TextField label={t('City')} value={stop.city} onChangeText={city => onChange({ city })} maxLength={100} editable={!disabled} />
    <AppText tone="caption">{t('Province')}</AppText>
    <FilterChips options={QUOTE_PROVINCES.map(p => ({ value: p, label: p }))} value={stop.province} onChange={province => { if (!disabled) onChange({ province }); }} />
  </Card>;
}

/**
 * One car on a quote: VIN with look-up, year, make, model, type, running or not, open or enclosed. On a new quote it also
 * asks for the release form (a file, or "No release needed"), as the web form does.
 */
export function QuoteVehicleFields({ title, vehicle, onChange, onRemove, disabled, release }: {
  title: string; vehicle: QuoteVehicleDraft; onChange(patch: Partial<QuoteVehicleDraft>): void; onRemove?(): void; disabled?: boolean;
  /** New quote: pick a file or take a photo; while the server reads it, `reading`; then what to check (`note`). */
  release?: { onPick(): void; onPhoto?(): void; busy?: boolean; reading?: boolean; note?: { text: string; warn: boolean } | null; onUseForAll?(): void };
}) {
  const { api, session } = useAuth();
  const [decoding, setDecoding] = useState(false); const [note, setNote] = useState<string | null>(null);
  const vin = cleanVin(vehicle.vin);
  async function decode() {
    if (session?.demo) { setNote(t('Demo preview: VIN look-up works when you sign in. Enter the details below.')); return; }
    if (!api || vin.length !== 17 || decoding) return;
    setDecoding(true); setNote(null);
    try {
      const found = await api.get<{ vehicle?: { year?: string | null; make?: string | null; model?: string | null; vehicle_type?: string | null } }>(vinDecodePath(vin));
      const v = found.vehicle ?? {};
      const type = STAFF_VEHICLE_TYPES.some(item => item.value === v.vehicle_type) ? v.vehicle_type! : null;
      onChange({ year: v.year || vehicle.year, make: v.make || vehicle.make, model: v.model || vehicle.model, ...(type ? { type } : {}) });
      setNote(v.make ? t('Filled in from the VIN. Check the details.') : t('No details found for this VIN. Enter them below.'));
    } catch { setNote(t('Could not look up this VIN. Enter the details below.')); } finally { setDecoding(false); }
  }
  return <Card style={{ gap: 10 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText tone="label">{title}</AppText>
      {onRemove && !disabled && <IconButton icon="trash-outline" label={t('Remove {0}', [title])} onPress={onRemove} color={colors.danger} />}
    </View>
    <View style={[styles.row, { gap: 10, alignItems: 'flex-end' }]}>
      <View style={{ flex: 1 }}><TextField label={t('VIN')} value={vehicle.vin} autoCapitalize="characters" autoCorrect={false} maxLength={17} editable={!disabled}
        onChangeText={value => onChange({ vin: cleanVin(value) })} hint={vin.length ? `${vin.length}/17` : undefined} /></View>
      <Button compact secondary title={t('Look up')} icon="search" busy={decoding} disabled={disabled || vin.length !== 17} onPress={() => void decode()} />
    </View>
    {note && <AppText tone="caption">{note}</AppText>}
    <View style={[styles.row, { gap: 10 }]}>
      <View style={{ width: 96 }}><TextField label={t('Year')} value={vehicle.year} keyboardType="number-pad" maxLength={4} editable={!disabled} onChangeText={year => onChange({ year: year.replace(/\D/g, '') })} /></View>
      <View style={{ flex: 1 }}><TextField label={t('Make')} value={vehicle.make} maxLength={50} editable={!disabled} onChangeText={make => onChange({ make })} /></View>
    </View>
    <TextField label={t('Model')} value={vehicle.model} maxLength={100} editable={!disabled} onChangeText={model => onChange({ model })} />
    <AppText tone="caption">{t('Vehicle type')}</AppText>
    <FilterChips options={STAFF_VEHICLE_TYPES.map(item => ({ value: item.value as string, label: t(item.label) }))} value={vehicle.type} onChange={type => { if (!disabled) onChange({ type }); }} />
    <Segmented options={[{ value: 'running', label: t('Running') }, { value: 'non_running', label: t('Not running') }]} value={vehicle.condition}
      onChange={condition => onChange({ condition })} disabled={disabled} label={t('Condition')} />
    <Segmented options={[{ value: 'open', label: t('Open trailer') }, { value: 'enclosed', label: t('Enclosed') }]} value={vehicle.transport}
      onChange={transport => onChange({ transport })} disabled={disabled} label={t('Transport')} />
    {release && <View style={{ gap: 6 }}>
      <AppText tone="caption">{t('Release form')}</AppText>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6, alignItems: 'center' }]}>
        <Button compact secondary icon="attach" title={vehicle.release === 'attach' && vehicle.releaseName ? t('Change file') : t('Attach release')} busy={release.busy}
          disabled={disabled} onPress={release.onPick} />
        {release.onPhoto && <Button compact secondary icon="camera-outline" title={t('Take a photo')} disabled={disabled || release.busy} onPress={release.onPhoto} />}
        {vehicle.release === 'attach' && vehicle.releaseName && <AppText tone="caption" numberOfLines={1} style={{ flex: 1 }}>{vehicle.releaseName}</AppText>}
      </View>
      {release.reading && <AppText tone="caption">{t('Reading the release form…')}</AppText>}
      {release.note && <Notice tone={release.note.warn ? 'warning' : 'info'} message={release.note.text} />}
      {release.onUseForAll && !disabled && <Button compact variant="ghost" icon="copy-outline" title={t('Use this release for every car')} onPress={release.onUseForAll} />}
      <Checkbox label={t('No release needed')} checked={vehicle.release === 'not_required'} disabled={disabled}
        onPress={() => onChange(vehicle.release === 'not_required' ? { release: null } : { release: 'not_required' })} />
    </View>}
  </Card>;
}
