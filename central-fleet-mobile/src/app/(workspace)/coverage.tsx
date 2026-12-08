import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, Checkbox, Notice, Pill, SectionHeader, Segmented, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useCarrierWrite, useCoverage, useCoverageCatalogue, useProfile } from '../../features/carrier/queries';
import {
  FLEET_EQUIPMENT, FLEET_SERVICES, FLEET_VEHICLE_TYPES, areaCount, fleetForm, fleetPayload, hasProvince, hasZone, toggleCity, toggleItem, toggleProvince, toggleZone, type FleetForm,
} from '../../features/carrier/coverage';
import type { Coverage, CoverageCatalogue, FleetProfile } from '../../api/carrier';

import { t, tc } from '../../i18n';
/** Where the carrier drives and what it hauls. Feeds the routes and rate requests Central Fleet sends. */
export default function CoverageScreen() {
  const { session } = useAuth(); const coverage = useCoverage(); const catalogue = useCoverageCatalogue(); const profile = useProfile();
  if (coverage.isPending || catalogue.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (coverage.isError || catalogue.isError || !coverage.data || !catalogue.data) return <ScrollView contentContainerStyle={styles.page}>
    <Notice error message={errorMessage(coverage.error ?? catalogue.error)} /></ScrollView>;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <CoverageForm key={coverage.dataUpdatedAt} initial={coverage.data} catalogue={catalogue.data} demo={Boolean(session?.demo)}
      fleet={profile.data ? <FleetCard key={profile.dataUpdatedAt} initial={profile.data.fleet_profile} /> : profile.isError ? <Notice error message={errorMessage(profile.error)} /> : <CardSkeleton />} />
  </KeyboardAvoidingView>;
}

function CoverageForm({ initial, catalogue, demo, fleet }: { initial: Coverage; catalogue: CoverageCatalogue; demo: boolean; fleet: ReactNode }) {
  const [form, setForm] = useState(initial);
  const [open, setOpen] = useState<string | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const save = useCarrierWrite<Coverage>({ run: (api, body) => api.write('PUT', '/api/carriers/coverage', body), invalidate: [['coverage']], success: t('Coverage saved. Central Fleet will match you to routes in these areas.') });
  const update = (patch: Partial<Coverage>) => { setProblem(null); setForm(current => ({ ...current, ...patch })); };
  const int = (raw: string, max: number) => { const n = Number(raw.replace(/\D/g, '')); return raw.trim() === '' ? null : Math.min(max, n); };
  function submit() {
    if (!form.areas.length) { setProblem(t('Pick at least one area you drive in.')); return; }
    void save.submit(form);
  }
  const region = (key: string, title: string, count: number, body: ReactNode) => <View key={key}>
    <Pressable accessibilityRole="button" aria-expanded={open === key} accessibilityLabel={t('{0}, {1} selected', [title, count])}
      onPress={() => setOpen(open === key ? null : key)} style={[styles.row, { paddingVertical: 12, gap: 10, borderTopWidth: 1, borderTopColor: colors.divider }]}>
      <AppText style={{ flex: 1, fontWeight: '600' }}>{title}</AppText>
      {count > 0 && <Pill label={`${count}`} tone="success" />}
      <Ionicons name={open === key ? 'chevron-up' : 'chevron-down'} size={18} color={colors.subtle} accessible={false} />
    </Pressable>
    {open === key && <View style={{ paddingBottom: 8, gap: 2 }}>{body}</View>}
  </View>;

  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    {demo && <Notice tone="info" message={t('Demo coverage · Changes are not saved.')} />}
    <SectionHeader title={t('What you haul')} />
    <Card style={{ gap: 12 }}>
      <Segmented<NonNullable<Coverage['load_size']>> label={t('Load size')} value={form.load_size} onChange={load_size => update({ load_size })}
        options={[{ value: 'singles', label: t('1–2 cars') }, { value: 'loads', label: t('Full loads') }, { value: 'both', label: t('Both') }]} />
      <Segmented<NonNullable<Coverage['transport_preference']>> label={t('Trailer type')} value={form.transport_preference} onChange={transport_preference => update({ transport_preference })}
        options={[{ value: 'open_only', label: tc('trailer', 'Open') }, { value: 'enclosed_only', label: tc('trailer', 'Enclosed') }, { value: 'both', label: t('Both') }]} />
      <View style={[styles.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}><TextField label={t('Cars per trailer')} inputMode="numeric" value={form.trailer_capacity?.toString() ?? ''} onChangeText={raw => update({ trailer_capacity: int(raw, 20) })} /></View>
        <View style={{ flex: 1 }}><TextField label={t('Trucks')} inputMode="numeric" value={form.truck_count?.toString() ?? ''} onChangeText={raw => update({ truck_count: int(raw, 500) })} /></View>
      </View>
    </Card>

    <SectionHeader title={t('Where you drive · {0} selected', [areaCount(form)])} />
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      <AppText tone="caption" style={{ paddingBottom: 8 }}>{t('Pick zones, then untick any cities in a zone you do not serve. Where there are no zones, pick the whole province.')}</AppText>
      {catalogue.regions.CA.map(r => region('CA:' + r.code, r.name, form.areas.filter(a => a.country === 'CA' && a.province === r.code).length, r.zones.length
        ? r.zones.map(zone => { const area = form.areas.find(a => a.zone_id === zone.id);
          return <View key={zone.id}>
            <Checkbox label={zone.name} description={t('{0} cities · around {1}', [zone.cities.length, zone.hub_city])} checked={hasZone(form, zone.id)}
              onPress={() => update({ areas: toggleZone(form.areas, zone) })} />
            {area && zone.cities.length > 1 && <View style={{ paddingLeft: 36 }}>{zone.cities.map(city => <Checkbox key={city.key} label={city.city}
              checked={!area.excluded_city_keys.includes(city.key)} a11yLabel={`${city.city} in ${zone.name}`} onPress={() => update({ areas: toggleCity(form.areas, zone, city.key) })} />)}</View>}
          </View>; })
        : <Checkbox label={t('All of {0}', [r.name])} checked={hasProvince(form, 'CA', r.code)} onPress={() => update({ areas: toggleProvince(form.areas, 'CA', r.code) })} />))}
      {region('US', t('United States'), form.areas.filter(a => a.country === 'US').length,
        catalogue.regions.US.map(state => <Checkbox key={state.code} label={state.name} checked={hasProvince(form, 'US', state.code)} onPress={() => update({ areas: toggleProvince(form.areas, 'US', state.code) })} />))}
    </Card>
    {problem && <Notice error message={problem} />}
    {save.error && <Notice error message={save.error} />}
    {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
    <Button title={t('Save coverage')} busy={save.pending} onPress={submit} />
    {fleet}
  </ScrollView>;
}

/** Equipment, vehicle types and services: the web profile's fleet card. Saved on its own, separately from coverage. */
function FleetCard({ initial }: { initial: FleetProfile }) {
  const [form, setForm] = useState(() => fleetForm(initial));
  const save = useCarrierWrite<FleetForm>({ run: (api, body) => api.write('PATCH', '/api/carriers/profile', fleetPayload(body)), invalidate: [['profile']], success: t('Fleet profile saved.') });
  const update = (patch: Partial<FleetForm>) => setForm(current => ({ ...current, ...patch }));
  const group = (title: string, key: 'equipment' | 'vehicle_types' | 'services', options: string[]) => <View style={{ gap: 2 }}>
    <AppText tone="label">{title}</AppText>
    {[...options, ...form[key].filter(value => !options.includes(value))].map(option => <Checkbox key={option} label={option} checked={form[key].includes(option)}
      a11yLabel={`${title}: ${option}`} onPress={() => update({ [key]: toggleItem(form[key], option) } as Partial<FleetForm>)} />)}
  </View>;
  return <>
    <SectionHeader title={t('Fleet profile')} />
    <Card style={{ gap: 14 }}>
      <AppText tone="caption">{t('Helps Central Fleet send you the right loads. Same as the fleet profile on the web portal.')}</AppText>
      {group(t('Equipment'), 'equipment', FLEET_EQUIPMENT)}
      {group(t('Vehicle types you handle'), 'vehicle_types', FLEET_VEHICLE_TYPES)}
      {group(t('Specialty services'), 'services', FLEET_SERVICES)}
      <TextField label={t('Preferred routes')} value={form.preferred_routes} onChangeText={preferred_routes => update({ preferred_routes })} multiline maxLength={1000} placeholder={t('For example Toronto ↔ Montréal')} />
      <TextField label={t('Blackout or seasonal notes')} value={form.blackout_notes} onChangeText={blackout_notes => update({ blackout_notes })} multiline maxLength={1000} />
    </Card>
    {save.error && <Notice error message={save.error} />}
    {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
    <Button title={t('Save fleet profile')} secondary busy={save.pending} onPress={() => void save.submit(form)} />
  </>;
}
