import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, View } from 'react-native';
import { AppText, Button, Card, CardSkeleton, Notice, SectionHeader, Segmented, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useCarrierWrite, useLanguage, useProfile } from '../../features/carrier/queries';
import type { NotificationPrefs, Profile } from '../../api/carrier';

import { t } from '../../i18n';
const PREFS: [keyof NotificationPrefs, string, string][] = [
  ['rate_requests', 'Rate requests', 'When Central Fleet asks for your price'],
  ['load_updates', 'Load updates', 'Offers, changes and reminders on your loads'],
  ['payment_notifications', 'Payments', 'When a purchase order is issued or paid'],
];

export default function CompanyProfile() {
  const { session } = useAuth(); const profile = useProfile();
  if (profile.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (profile.isError || !profile.data) return <ScrollView contentContainerStyle={styles.page}><Notice error message={errorMessage(profile.error)} /></ScrollView>;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {session?.demo && <Notice tone="info" message={t('Demo profile · Changes are not saved.')} />}
      <CompanyCard key={profile.data.carrier.id + profile.dataUpdatedAt} profile={profile.data} />
      <Notifications profile={profile.data} />
      <Language />
      <Password />
    </ScrollView>
  </KeyboardAvoidingView>;
}

function CompanyCard({ profile }: { profile: Profile }) {
  const [form, setForm] = useState({ company_name: profile.carrier.company_name ?? '', dot_number: profile.carrier.dot_number ?? '', mc_number: profile.carrier.mc_number ?? '',
    primary_contact_name: profile.primary_contact?.name ?? '', primary_contact_email: profile.primary_contact?.email ?? '' });
  const [problem, setProblem] = useState<string | null>(null);
  const save = useCarrierWrite<typeof form>({ run: (api, body) => api.write('PATCH', '/api/carriers/profile', { action: 'company', ...body }), invalidate: [['profile'], ['me']], success: t('Company details saved.') });
  const set = (key: keyof typeof form) => (value: string) => { setProblem(null); setForm(current => ({ ...current, [key]: value })); };
  function submit() {
    if (!form.company_name.trim() || !form.primary_contact_name.trim()) { setProblem(t('Company name and primary contact are required.')); return; }
    if (!/^\S+@\S+\.\S+$/.test(form.primary_contact_email.trim())) { setProblem(t('Enter a valid email address.')); return; }
    void save.submit(form);
  }
  return <><SectionHeader title={t('Company')} />
    <Card style={{ gap: 12 }}>
      <TextField label={t('Company name')} value={form.company_name} onChangeText={set('company_name')} autoComplete="organization" />
      <View style={[styles.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}><TextField label={t('DOT number')} value={form.dot_number} onChangeText={set('dot_number')} autoCapitalize="characters" /></View>
        <View style={{ flex: 1 }}><TextField label={t('MC number')} value={form.mc_number} onChangeText={set('mc_number')} autoCapitalize="characters" /></View>
      </View>
      <TextField label={t('Primary contact')} value={form.primary_contact_name} onChangeText={set('primary_contact_name')} autoComplete="name" />
      <TextField label={t('Login email')} value={form.primary_contact_email} onChangeText={set('primary_contact_email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email"
        hint={t('This is the account’s sign-in email. Only the primary contact can change it.')} />
      {problem && <Notice error message={problem} />}
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
      <Button title={t('Save company details')} busy={save.pending} onPress={submit} />
    </Card></>;
}

function Notifications({ profile }: { profile: Profile }) {
  const [prefs, setPrefs] = useState(profile.notification_prefs);
  const save = useCarrierWrite<Partial<NotificationPrefs>>({ run: (api, body) => api.write('PATCH', '/api/carriers/profile', { action: 'notifications', ...body }), invalidate: [['profile']] });
  async function toggle(key: keyof NotificationPrefs, value: boolean) {
    const before = prefs[key]; setPrefs(current => ({ ...current, [key]: value }));
    // Revert the switch if the server did not take it.
    if ((await save.submit({ [key]: value })) === undefined) setPrefs(current => ({ ...current, [key]: before }));
  }
  return <><SectionHeader title={t('Email notifications')} />
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      {PREFS.map(([key, title, subtitle]) => <View key={key} style={[styles.row, { paddingVertical: 10, gap: 12 }]}>
        <View style={{ flex: 1 }}><AppText style={{ fontWeight: '600' }}>{title}</AppText><AppText tone="caption">{subtitle}</AppText></View>
        <Switch accessibilityLabel={title} value={prefs[key]} disabled={save.pending} onValueChange={value => void toggle(key, value)}
          trackColor={{ true: colors.brand, false: colors.border }} thumbColor="#fff" />
      </View>)}
      {save.error && <Notice error message={save.error} />}
    </Card></>;
}

function Language() {
  const language = useLanguage();
  const save = useCarrierWrite<'en' | 'fr'>({ run: (api, value) => api.write('PATCH', '/api/carriers/preferences', { language: value }), invalidate: [['language']], success: t('Language saved for emails and the web portal.') });
  return <><SectionHeader title={t('Language')} />
    <Card style={{ gap: 10 }}>
      <AppText tone="caption">{t('Used for Central Fleet emails and the web portal. The app’s own language is chosen under More.')}</AppText>
      <Segmented<'en' | 'fr'> label={t('Language')} value={language.data ?? null} disabled={save.pending || language.isPending} onChange={value => void save.submit(value)}
        options={[{ value: 'en', label: t('English') }, { value: 'fr', label: t('Français') }]} />
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
    </Card></>;
}

function Password() {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [repeat, setRepeat] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const save = useCarrierWrite<{ current_password: string; new_password: string }>({ run: (api, body) => api.changePassword('PATCH', '/api/carriers/profile', { action: 'password', ...body }),
    success: t('Password changed. Your other phones were signed out; this one stays signed in.') });
  async function submit() {
    if (next.length < 8) { setProblem(t('Use at least 8 characters.')); return; }
    if (next !== repeat) { setProblem(t('The new passwords do not match.')); return; }
    setProblem(null);
    if ((await save.submit({ current_password: current, new_password: next })) !== undefined) { setCurrent(''); setNext(''); setRepeat(''); }
  }
  return <><SectionHeader title={t('Password')} />
    <Card style={{ gap: 12 }}>
      <TextField label={t('Current password')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <TextField label={t('New password')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint={t('At least 8 characters.')} />
      <TextField label={t('Repeat new password')} value={repeat} onChangeText={setRepeat} secureTextEntry autoComplete="new-password" />
      {problem && <Notice error message={problem} />}
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone={save.demo ? 'info' : 'success'} message={save.message} />}
      <Button title={t('Change password')} variant="secondary" busy={save.pending} disabled={!current || !next} onPress={() => void submit()} />
    </Card></>;
}
