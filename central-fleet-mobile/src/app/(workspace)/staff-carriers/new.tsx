import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, Notice, Segmented, SectionHeader, TextField, styles } from '../../../components/ui';
import { useStaffMe, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import { CARRIERS_MANAGE } from '../../../api/staff-carrier-profile';
import { blankCarrier, carriersCreatePath, newCarrierBody, newCarrierProblems, type NewCarrierForm } from '../../../api/staff-records';

import { t } from '../../../i18n';
type Created = { carrier?: { id: string }; invite_email?: { attempted: number; sent: number; failed: number } };

/** New carrier (web /admin/carriers/new). Coverage areas and the insurance certificate are added from the carrier's profile afterwards. */
export default function NewStaffCarrier() {
  const me = useStaffMe(); const manage = (me.data?.permissions ?? []).includes(CARRIERS_MANAGE);
  const [form, setForm] = useState<NewCarrierForm>(blankCarrier); const [tried, setTried] = useState(false);
  const set = <K extends keyof NewCarrierForm>(key: K) => (value: NewCarrierForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const problems = tried ? newCarrierProblems(form) : {};
  const create = useStaffWrite<NewCarrierForm, Created>({ run: (api, value) => api.write('POST', carriersCreatePath, newCarrierBody(value)),
    success: out => out?.invite_email?.failed ? t('Carrier added, but the signup email could not be sent.') : t('Carrier added.') });

  async function save() {
    setTried(true); create.reset();
    if (Object.keys(newCarrierProblems(form)).length) return;
    const out = await create.submit(form);
    if (out?.carrier?.id) router.replace({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: out.carrier.id } });
  }

  if (me.data && !manage) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('New carrier') }} />
    <Notice tone="warning" message={t('Adding carriers needs the "Manage carriers" permission.')} /></ScrollView>;
  const busy = create.pending;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="new-carrier">
      <Stack.Screen options={{ title: t('New carrier') }} />
      <AppText tone="muted">{t('The main contact gets an email to finish their signup. Their areas and insurance certificate can be added from their profile afterwards.')}</AppText>

      <SectionHeader title={t('The company')} />
      <Card style={{ gap: 12 }}>
        <TextField label={t('Company name')} value={form.company} onChangeText={set('company')} error={problems.company} maxLength={200} editable={!busy} />
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><TextField label={t('DOT number (optional)')} value={form.dot} onChangeText={set('dot')} error={problems.dot} keyboardType="number-pad" maxLength={10} editable={!busy} /></View>
          <View style={{ flex: 1 }}><TextField label={t('MC number (optional)')} value={form.mc} onChangeText={set('mc')} error={problems.mc} autoCapitalize="characters" autoCorrect={false} maxLength={13} editable={!busy} /></View>
        </View>
        <TextField label={t('Street address (optional)')} value={form.address} onChangeText={set('address')} error={problems.address} editable={!busy}
          hint={t('Saved as their Head Office.')} />
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 2 }}><TextField label={t('City')} value={form.city} onChangeText={set('city')} error={problems.city} editable={!busy} /></View>
          <View style={{ flex: 1 }}><TextField label={t('Province / state')} value={form.province} onChangeText={v => set('province')(v.toUpperCase().replace(/[^A-Z]/g, ''))}
            error={problems.province} maxLength={2} autoCapitalize="characters" autoCorrect={false} editable={!busy} placeholder="QC" /></View>
        </View>
        <TextField label={t('Postal / ZIP code')} value={form.postal} onChangeText={set('postal')} error={problems.postal} maxLength={10} autoCapitalize="characters"
          autoCorrect={false} editable={!busy} />
      </Card>

      <SectionHeader title={t('Main contact')} />
      <Card style={{ gap: 12 }}>
        <TextField label={t('Name')} value={form.name} onChangeText={set('name')} error={problems.name} editable={!busy} autoComplete="off" />
        <TextField label={t('Phone')} value={form.phone} onChangeText={set('phone')} error={problems.phone} keyboardType="phone-pad" editable={!busy} autoComplete="off" />
        <TextField label={t('Email')} value={form.email} onChangeText={set('email')} error={problems.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          editable={!busy} autoComplete="off" hint={t('A separate email from any customer login.')} />
      </Card>

      <SectionHeader title={t('Status and notes')} />
      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Status')}</AppText>
        <Segmented label={t('Status')} value={form.status} onChange={set('status')} disabled={busy}
          options={[{ value: 'active', label: t('Active') }, { value: 'inactive', label: t('Inactive') }]} />
        <TextField label={t('Insurance expires (optional)')} value={form.insuranceExpiry} onChangeText={set('insuranceExpiry')} error={problems.insuranceExpiry}
          placeholder="YYYY-MM-DD" maxLength={10} keyboardType="numbers-and-punctuation" autoCorrect={false} editable={!busy} />
        <TextField label={t('Internal note (optional)')} value={form.notes} onChangeText={set('notes')} error={problems.notes} multiline maxLength={2000} editable={!busy}
          hint={t('For the team. The carrier does not see it.')} />
      </Card>

      {tried && Object.keys(problems).length > 0 && <Notice error message={t('Fill in the fields marked in red.')} />}
      <WriteOutcome write={create} onRefresh={() => create.reset()} />
      <Button title={busy ? t('Adding…') : t('Add carrier')} icon="checkmark" busy={busy} disabled={busy} onPress={() => void save()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
