import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { AppText, Button, Card, CardSkeleton, ListRow, Notice, SectionHeader, TextField, styles } from '../../components/ui';
import { errorMessage } from '../../features/auth/provider';
import { useCustomerMe, useCustomerWrite } from '../../features/customer/queries';
import type { CustomerMe } from '../../api/customer';

/** Customer profile: name and phone, the dealerships this login can see, and the password. */
export default function MyProfile() {
  const me = useCustomerMe();
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {me.isPending ? <CardSkeleton /> : me.isError || !me.data ? <Notice error message={errorMessage(me.error)} /> : <>
        <Details me={me.data} />
        <SectionHeader title={me.data.accessible_organizations.length > 1 ? 'Your dealerships' : 'Your dealership'} />
        <Card style={{ gap: 0, paddingVertical: 6 }}>
          {me.data.accessible_organizations.map(org => <ListRow key={org.id} icon="business-outline" title={org.company_name}
            subtitle={[org.role_label, org.is_primary ? 'Main' : null].filter(Boolean).join(' · ') || undefined} />)}
        </Card>
        {me.data.accessible_organizations.length > 1 && <AppText tone="caption">Orders, quotes and invoices from every dealership above appear together in the app.</AppText>}
        <Password />
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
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
