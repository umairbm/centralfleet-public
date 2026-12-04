import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, ListRow, Notice, Pill, SectionHeader, TextField, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useIsOnline } from '../../features/loads/queries';
import { useCustomerMe, useCustomerWrite } from '../../features/customer/queries';
import type { CustomerMe, Organization } from '../../api/customer';

/** Customer profile: name and phone, the dealerships this login can see, and the password. */
export default function MyProfile() {
  const me = useCustomerMe();
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {me.isPending ? <CardSkeleton /> : me.isError || !me.data ? <Notice error message={errorMessage(me.error)} /> : <>
        <Details me={me.data} />
        <Dealerships me={me.data} />
        <Password />
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}

/**
 * The dealerships this login belongs to. Lists show every dealership together (like the web portal);
 * the active one is used for new bookings, the profile and statements. Switching gets new sign-in
 * tokens from the server and empties the app's cache, so nothing of the previous one stays on screen.
 */
function Dealerships({ me }: { me: CustomerMe }) {
  const { switchOrganization } = useAuth(); const online = useIsOnline();
  const [target, setTarget] = useState<Organization | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const orgs = me.accessible_organizations; const many = orgs.length > 1;
  async function confirm() {
    if (!target || busy) return;
    if (!online) { setError('You are offline. Reconnect before switching.'); setTarget(null); return; }
    setBusy(true); setError(null);
    try { await switchOrganization(target.id); } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); setTarget(null); }
  }
  return <>
    <SectionHeader title={many ? 'Your dealerships' : 'Your dealership'} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {orgs.map(org => { const active = org.id === me.active_organization_id;
        return <ListRow key={org.id} icon="business-outline" title={org.company_name} disabled={busy}
          subtitle={[org.role_label, org.is_primary ? 'Main' : null, many && !active ? 'Tap to make active' : null].filter(Boolean).join(' · ') || undefined}
          right={active && many ? <Pill label="Active" tone="success" /> : undefined}
          onPress={many && !active ? () => { setError(null); setTarget(org); } : undefined} />; })}
    </Card>
    {many && <AppText tone="caption">Orders, quotes and invoices from every dealership appear together. The active dealership is used for new transport requests and your profile.</AppText>}
    {error && <Notice error message={error} />}
    <ConfirmDialog visible={target !== null} busy={busy} title="Switch dealership?" confirmLabel="Switch"
      message={`${target?.company_name ?? ''} becomes your active dealership. The app reloads its information.`}
      onCancel={() => setTarget(null)} onConfirm={() => void confirm()} />
  </>;
}

function Details({ me }: { me: CustomerMe }) {
  const [name, setName] = useState(me.contact.name); const [phone, setPhone] = useState(me.contact.phone ?? '');
  const save = useCustomerWrite<{ name: string; phone: string | null }>({ run: (api, body) => api.write('PATCH', '/api/portal/me', body),
    invalidate: [['me']], success: 'Saved.' });
  const changed = name.trim() !== me.contact.name || phone.trim() !== (me.contact.phone ?? '');
  return <><SectionHeader title="Your details" />
    <Card style={{ gap: 12 }}>
      <TextField label="Name" value={name} onChangeText={setName} maxLength={150} autoComplete="name" />
      <TextField label="Phone" value={phone} onChangeText={setPhone} maxLength={30} keyboardType="phone-pad" autoComplete="tel" />
      <ListRow icon="mail-outline" title="Sign-in email" subtitle={`${me.contact.email} · change it on the web portal`} />
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone="success" message={save.message} />}
      <Button title="Save details" variant="secondary" busy={save.pending} disabled={!changed || !name.trim()}
        onPress={() => void save.submit({ name: name.trim(), phone: phone.trim() || null })} />
    </Card></>;
}

function Password() {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [repeat, setRepeat] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const save = useCustomerWrite<{ current_password: string; new_password: string; confirm_password: string }>({
    run: (api, body) => api.changePassword('POST', '/api/portal/me', body),
    success: 'Password changed. Your other phones were signed out; this one stays signed in.' });
  async function submit() {
    if (next.length < 8) { setProblem('Use at least 8 characters.'); return; }
    if (next !== repeat) { setProblem('The new passwords do not match.'); return; }
    setProblem(null);
    if ((await save.submit({ current_password: current, new_password: next, confirm_password: repeat })) !== undefined) { setCurrent(''); setNext(''); setRepeat(''); }
  }
  return <><SectionHeader title="Password" />
    <Card style={{ gap: 12 }}>
      <TextField label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <TextField label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint="At least 8 characters." />
      <TextField label="Repeat new password" value={repeat} onChangeText={setRepeat} secureTextEntry autoComplete="new-password" />
      {problem && <Notice error message={problem} />}
      {save.error && <Notice error message={save.error} />}
      {save.message && <Notice tone="success" message={save.message} />}
      <Button title="Change password" variant="secondary" busy={save.pending} disabled={!current || !next} onPress={() => void submit()} />
    </Card></>;
}
