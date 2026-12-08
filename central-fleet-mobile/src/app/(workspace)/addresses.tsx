import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, Checkbox, ConfirmDialog, EmptyState, Notice, Pill, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useCustomerHome, useCustomerWrite, useSavedLocations } from '../../features/customer/queries';
import { FilterChips } from '../../features/customer/components';
import { PROVINCES, normalizePostalCode, phoneDigits, type SavedLocation } from '../../features/customer/booking';
import { addressErrors, addressFromLocation, addressLine, addressPayload, emptyAddress, type AddressForm } from '../../features/customer/addresses';

import { t } from '../../i18n';
type Editing = { id: string | null; form: AddressForm };

/** Saved pickup and delivery addresses of a dealership: add, change, make default, remove (the web portal's address book). */
export default function Addresses() {
  const { session } = useAuth(); const home = useCustomerHome();
  const orgs = home.data?.organizations ?? [];
  const [chosen, setChosen] = useState('');
  const organizationId = chosen || home.data?.active_organization_id || orgs[0]?.id || '';
  const locations = useSavedLocations(organizationId);
  const [editing, setEditing] = useState<Editing | null>(null); const [attempted, setAttempted] = useState(false);
  const [removing, setRemoving] = useState<SavedLocation | null>(null);

  const save = useCustomerWrite<Editing, unknown>({
    invalidate: [['locations']],
    run: (api, { id, form }) => id
      ? api.write('PATCH', `/api/portal/locations/${encodeURIComponent(id)}`, addressPayload(form, organizationId))
      : api.write('POST', '/api/portal/locations', addressPayload(form, organizationId)),
    success: (_, { id }) => id ? t('Address saved.') : t('Address added.'),
  });
  const makeDefault = useCustomerWrite<string, unknown>({
    invalidate: [['locations']],
    run: (api, id) => api.write('PATCH', `/api/portal/locations/${encodeURIComponent(id)}`, { is_default: true }),
    success: t('Default address changed.'),
  });
  const remove = useCustomerWrite<string, unknown>({
    invalidate: [['locations']],
    run: (api, id) => api.write('DELETE', `/api/portal/locations/${encodeURIComponent(id)}`),
    success: t('Address removed.'),
  });

  const errors = editing && attempted ? addressErrors(editing.form) : {};
  const update = (patch: Partial<AddressForm>) => setEditing(current => current && { ...current, form: { ...current.form, ...patch } });
  function start(location: SavedLocation | null) {
    setAttempted(false);
    setEditing(location ? { id: location.id, form: addressFromLocation(location) } : { id: null, form: { ...emptyAddress(), isDefault: !(locations.data?.length) } });
  }
  async function submit() {
    if (!editing) return;
    setAttempted(true);
    if (Object.keys(addressErrors(editing.form)).length) return;
    const done = await save.submit(editing);
    if (done !== undefined) setEditing(null);
  }
  async function confirmRemove() {
    if (!removing) return;
    await remove.submit(removing.id);
    setRemoving(null);
  }
  const busy = save.pending || makeDefault.pending || remove.pending;
  const message = [save, makeDefault, remove].map(write => write.message).find(Boolean);
  const error = [save, makeDefault, remove].map(write => write.error).find(Boolean);

  if (session?.accountType !== 'customer') return <View style={styles.page}><Notice tone="info" message={t('Saved addresses belong to customer accounts.')} /></View>;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Saved addresses') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={locations.isRefetching} onRefresh={() => void locations.refetch()} tintColor={colors.brand} />}>
      <AppText tone="muted">{t('Pick these when you request transport, so you do not type the lot address every time.')}</AppText>
      {orgs.length > 1 && <FilterChips options={orgs.map(org => ({ value: org.id, label: org.company_name }))} value={organizationId}
        onChange={value => { setChosen(value); setEditing(null); }} />}

      {editing ? <Card style={{ gap: 12 }}>
        <AppText tone="subheading">{editing.id ? t('Change address') : t('New address')}</AppText>
        <TextField label={t('Name')} value={editing.form.name} onChangeText={name => update({ name })} error={errors.name} maxLength={150} placeholder={t('Main lot')} />
        <TextField label={t('Street address')} value={editing.form.address} onChangeText={address => update({ address })} error={errors.address} maxLength={300} autoComplete="street-address" />
        <View style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
          <View style={{ flex: 2 }}><TextField label={t('City')} value={editing.form.city} onChangeText={city => update({ city })} error={errors.city} maxLength={100} /></View>
          <View style={{ flex: 1 }}><TextField label={t('Postal code')} value={editing.form.postalCode} autoCapitalize="characters" maxLength={7} error={errors.postalCode}
            onChangeText={postalCode => update({ postalCode })} onBlur={() => update({ postalCode: normalizePostalCode(editing.form.postalCode) })} /></View>
        </View>
        <AppText tone="caption">{t('Province')}</AppText>
        <FilterChips options={PROVINCES.map(p => ({ value: p, label: p }))} value={editing.form.province} onChange={province => update({ province })} />
        <TextField label={t('Contact name (optional)')} value={editing.form.contactName} onChangeText={contactName => update({ contactName })} maxLength={150} />
        <TextField label={t('Contact phone (optional)')} value={editing.form.contactPhone} keyboardType="phone-pad" maxLength={11} error={errors.contactPhone}
          onChangeText={value => update({ contactPhone: phoneDigits(value) })} />
        <Checkbox label={t('Default address')} description={t('Shown first when you request transport')} checked={editing.form.isDefault} onPress={() => update({ isDefault: !editing.form.isDefault })} />
        <View style={[styles.row, { gap: 10 }]}>
          <View style={{ flex: 1 }}><Button title={t('Cancel')} secondary disabled={save.pending} onPress={() => setEditing(null)} /></View>
          <View style={{ flex: 1 }}><Button title={t('Save')} busy={save.pending} disabled={busy} onPress={() => void submit()} /></View>
        </View>
      </Card> : <Button title={t('Add an address')} icon="add-outline" disabled={!organizationId || busy} onPress={() => start(null)} />}

      {error && <Notice error message={error} />}
      {message && !error && <Notice tone="success" message={message} />}

      {locations.isPending ? <><CardSkeleton /><CardSkeleton /></>
        : locations.isError ? <Notice error message={errorMessage(locations.error)} />
        : !locations.data?.length ? <EmptyState icon="location-outline" title={t('No saved addresses yet')} message={t('Add the lots you ship from and to.')} />
        : locations.data.map(location => <Card key={location.id} style={{ gap: 8 }}>
          <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
            <AppText tone="label" style={{ flex: 1 }}>{location.name}</AppText>
            {location.is_default && <Pill label={t('Default')} tone="success" />}
          </View>
          <AppText selectable>{addressLine(location)}</AppText>
          {Boolean(location.contact_name || location.contact_phone) && <AppText tone="caption">{[location.contact_name, location.contact_phone].filter(Boolean).join(' · ')}</AppText>}
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
            <Button compact secondary title={t('Change')} icon="create-outline" disabled={busy} onPress={() => start(location)} />
            {!location.is_default && <Button compact variant="ghost" title={t('Make default')} disabled={busy} onPress={() => void makeDefault.submit(location.id)} />}
            <Button compact variant="ghost" title={t('Remove')} icon="trash-outline" disabled={busy} onPress={() => setRemoving(location)} />
          </View>
        </Card>)}
      {(locations.data?.length ?? 0) > 12 && <AppText tone="caption">{t('Request transport shows the first 12 as quick picks, default first.')}</AppText>}

      <ConfirmDialog visible={Boolean(removing)} destructive busy={remove.pending} title={t('Remove this address?')} confirmLabel={t('Remove')}
        message={removing ? t('{0}: {1}. Orders already booked are not changed.', [removing.name, addressLine(removing)]) : ''}
        onCancel={() => setRemoving(null)} onConfirm={() => void confirmRemove()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
