import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { AppText, Button, Card, CardSkeleton, Notice, SectionHeader, Segmented, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { FilterChips } from '../../features/customer/components';
import { useCustomerHome, useCustomerPreferences, useCustomerWrite, useSavedLocations } from '../../features/customer/queries';
import {
  defaultsForDealership, notificationChange, NOTIFICATION_EVENTS, type BookingDefaults, type CustomerPreferences, type NotificationEvent, type NotificationPrefs,
} from '../../features/customer/preferences';

import { t } from '../../i18n';
type Patch = { booking_defaults?: BookingDefaults; notification_prefs?: Partial<NotificationPrefs>; account_preferences?: { language: 'en' | 'fr' } };

/** The web profile's settings: notification switches per event, booking defaults and the language of emails. */
export default function Settings() {
  const { session } = useAuth(); const prefs = useCustomerPreferences();
  if (session?.accountType !== 'customer') return <ScrollView contentContainerStyle={styles.page}><Notice message={t('Settings belong to customer accounts.')} /></ScrollView>;
  return <ScrollView contentContainerStyle={styles.page}>
    {session.demo && <Notice tone="info" message={t('Demo settings · Changes are not saved.')} />}
    {prefs.isPending ? <><CardSkeleton /><CardSkeleton /></> : prefs.isError || !prefs.data ? <Notice error message={errorMessage(prefs.error)}>
      <Button compact variant="ghost" title={t('Try again')} onPress={() => void prefs.refetch()} /></Notice> : <>
      <Notifications prefs={prefs.data} />
      <Defaults prefs={prefs.data} />
      <EmailLanguage prefs={prefs.data} />
    </>}
  </ScrollView>;
}

function usePreferencesWrite(success?: string) {
  return useCustomerWrite<Patch, CustomerPreferences>({ run: (api, body) => api.write('PATCH', '/api/portal/preferences', body), invalidate: [['preferences']], success });
}

/** One switch per event and channel. Each change is saved at once; a failed save puts the switch back. */
function Notifications({ prefs }: { prefs: CustomerPreferences }) {
  const [values, setValues] = useState(prefs.notification_prefs); const save = usePreferencesWrite();
  async function toggle(event: NotificationEvent, channel: 'email' | 'sms', on: boolean) {
    if (save.pending) return;
    const before = values; const { next, body } = notificationChange(values, event, channel, on);
    setValues(next);
    if ((await save.submit(body)) === undefined) setValues(before);
  }
  return <>
    <SectionHeader title={t('Notification preferences')} />
    <Card style={{ gap: 4 }}>
      <AppText tone="caption">{t('Choose how you would like to be told about each event.')}</AppText>
      <View style={[styles.row, { justifyContent: 'flex-end', gap: 18, paddingTop: 6 }]}>
        <AppText tone="label" style={{ width: 52, textAlign: 'center' }}>{t('Email')}</AppText>
        <AppText tone="label" style={{ width: 52, textAlign: 'center' }}>{t('SMS')}</AppText>
      </View>
      {NOTIFICATION_EVENTS.map(event => <View key={event.value} style={[styles.row, { gap: 18, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.divider }]}>
        <AppText style={{ flex: 1 }}>{t(event.label)}</AppText>
        {(['email', 'sms'] as const).map(channel => <View key={channel} style={{ width: 52, alignItems: 'center' }}>
          <Switch value={values[event.value]?.[channel] ?? false} disabled={save.pending} trackColor={{ true: colors.brand, false: colors.border }}
            accessibilityLabel={`${t(event.label)} · ${channel === 'email' ? t('Email') : t('SMS')}`}
            onValueChange={on => void toggle(event.value, channel, on)} />
        </View>)}
      </View>)}
      {save.error && <Notice error message={save.error} />}
      {save.demo && save.message && <Notice tone="info" message={save.message} />}
    </Card>
  </>;
}

/** Default dealership and saved pickup/delivery addresses: Request transport starts with them filled in. */
function Defaults({ prefs }: { prefs: CustomerPreferences }) {
  const home = useCustomerHome(); const orgs = home.data?.organizations ?? [];
  const [defaults, setDefaults] = useState(prefs.booking_defaults);
  const orgId = defaults.default_organization_id ?? home.data?.active_organization_id ?? '';
  const locations = useSavedLocations(orgId);
  const save = usePreferencesWrite(t('Booking defaults saved.'));
  const changed = JSON.stringify(defaults) !== JSON.stringify(prefs.booking_defaults);
  const none = { value: '', label: t('None') };
  const options = [none, ...(locations.data ?? []).map(location => ({ value: location.id, label: location.name }))];
  return <>
    <SectionHeader title={t('Default booking preferences')} />
    <Card style={{ gap: 10 }}>
      <AppText tone="caption">{t('Pre-fill Request transport to save time on every booking.')}</AppText>
      {orgs.length > 1 && <>
        <AppText tone="label">{t('Default dealership')}</AppText>
        <FilterChips options={orgs.map(org => ({ value: org.id, label: org.company_name }))} value={orgId}
          onChange={value => setDefaults(current => defaultsForDealership(current, value))} />
      </>}
      <AppText tone="label">{t('Default pickup location')}</AppText>
      <FilterChips options={options} value={defaults.default_pickup_location_id ?? ''} onChange={value => setDefaults(current => ({ ...current, default_pickup_location_id: value || null }))} />
      <AppText tone="label">{t('Default delivery location')}</AppText>
      <FilterChips options={options} value={defaults.default_delivery_location_id ?? ''} onChange={value => setDefaults(current => ({ ...current, default_delivery_location_id: value || null }))} />
      {locations.data && locations.data.length === 0 && <AppText tone="caption">{t('No saved addresses for this dealership yet. Add them under More > Saved addresses.')}</AppText>}
      {locations.isError && <Notice error message={errorMessage(locations.error)} />}
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
      <Button title={t('Save booking defaults')} variant="secondary" busy={save.pending} disabled={!changed || save.pending}
        onPress={() => void save.submit({ booking_defaults: { ...defaults, default_organization_id: defaults.default_organization_id ?? (orgs.length > 1 ? orgId || null : null) } })} />
    </Card>
  </>;
}

/** Language of Central Fleet emails and the web portal (the app's own language is under More > Language). */
function EmailLanguage({ prefs }: { prefs: CustomerPreferences }) {
  const [value, setValue] = useState(prefs.account_preferences.language); const save = usePreferencesWrite(t('Language saved for emails and the web portal.'));
  async function change(next: 'en' | 'fr') {
    if (next === value || save.pending) return;
    const before = value; setValue(next);
    if ((await save.submit({ account_preferences: { language: next } })) === undefined) setValue(before);
  }
  return <>
    <SectionHeader title={t('Language')} />
    <Card style={{ gap: 10 }}>
      <AppText tone="caption">{t('Used for Central Fleet emails and the web portal. The app’s own language is chosen under More.')}</AppText>
      <Segmented<'en' | 'fr'> label={t('Language')} value={value} onChange={next => void change(next)} disabled={save.pending}
        options={[{ value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }]} />
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
    </Card>
  </>;
}
