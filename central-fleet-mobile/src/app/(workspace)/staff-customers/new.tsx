import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, Notice, Segmented, SectionHeader, TextField, styles } from '../../../components/ui';
import { FilterChips } from '../../../features/customer/components';
import { useStaffMe, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import {
  blankCustomer, CUSTOMER_TYPES, CUSTOMERS_MANAGE, customersCreatePath, customerTypeLabel, newCustomerBody, newCustomerProblems, PAYMENT_TERMS, termsLabel,
  type NewCustomerForm, type PaymentTerms,
} from '../../../api/staff-customers';

import { t } from '../../../i18n';
type Created = { customer?: { id: string }; invite_email?: { attempted: number; sent: number; failed: number } };

/** New customer (web /admin/customers/new). More contacts and addresses are added from the profile afterwards. */
export default function NewStaffCustomer() {
  const me = useStaffMe(); const manage = (me.data?.permissions ?? []).includes(CUSTOMERS_MANAGE);
  const [form, setForm] = useState<NewCustomerForm>(blankCustomer); const [tried, setTried] = useState(false);
  const set = <K extends keyof NewCustomerForm>(key: K) => (value: NewCustomerForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const problems = tried ? newCustomerProblems(form) : {};
  const create = useStaffWrite<NewCustomerForm, Created>({ run: (api, value) => api.write('POST', customersCreatePath, newCustomerBody(value)),
    success: out => out?.invite_email?.failed ? t('Customer added, but the portal invite email could not be sent.') : t('Customer added.') });

  async function save() {
    setTried(true); create.reset();
    if (Object.keys(newCustomerProblems(form)).length) return;
    const out = await create.submit(form);
    if (out?.customer?.id) router.replace({ pathname: '/(workspace)/staff-customers/[id]', params: { id: out.customer.id } });
  }

  if (me.data && !manage) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('New customer') }} />
    <Notice tone="warning" message={t('Adding customers needs the "Manage customers" permission.')} /></ScrollView>;
  const busy = create.pending;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="new-customer">
      <Stack.Screen options={{ title: t('New customer') }} />
      <AppText tone="muted">{t('Fill it in with them on the phone. More contacts and addresses can be added from their profile afterwards.')}</AppText>

      <SectionHeader title={t('The business')} />
      <Card style={{ gap: 12 }}>
        <TextField label={t('Business name')} value={form.company} onChangeText={set('company')} error={problems.company} maxLength={200} editable={!busy} />
        <AppText tone="label">{t('Type')}</AppText>
        <FilterChips options={CUSTOMER_TYPES.map(value => ({ value, label: customerTypeLabel(value) }))} value={form.type} onChange={set('type')} />
        <TextField label={t('Street address (optional)')} value={form.address} onChangeText={set('address')} error={problems.address} editable={!busy} />
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 2 }}><TextField label={t('City')} value={form.city} onChangeText={set('city')} error={problems.city} editable={!busy} /></View>
          <View style={{ flex: 1 }}><TextField label={t('Province')} value={form.province} onChangeText={v => set('province')(v.toUpperCase())} error={problems.province}
            maxLength={2} autoCapitalize="characters" autoCorrect={false} editable={!busy} placeholder="ON" /></View>
        </View>
        <TextField label={t('Postal code')} value={form.postal} onChangeText={set('postal')} error={problems.postal} maxLength={7} autoCapitalize="characters" autoCorrect={false} editable={!busy} />
      </Card>

      <SectionHeader title={t('Main contact')} />
      <Card style={{ gap: 12 }}>
        <TextField label={t('Name')} value={form.name} onChangeText={set('name')} error={problems.name} editable={!busy} autoComplete="off" />
        <TextField label={t('Phone')} value={form.phone} onChangeText={set('phone')} error={problems.phone} keyboardType="phone-pad" editable={!busy} autoComplete="off" />
        <TextField label={t('Email')} value={form.email} onChangeText={set('email')} error={problems.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          editable={!busy} autoComplete="off" />
      </Card>

      <SectionHeader title={t('Billing')} />
      <Card style={{ gap: 12 }}>
        <AppText tone="label">{t('Payment terms')}</AppText>
        <FilterChips<PaymentTerms> options={PAYMENT_TERMS.map(value => ({ value, label: termsLabel(value) }))} value={form.terms} onChange={set('terms')} />
        <AppText tone="label">{t('Credit')}</AppText>
        <Segmented label={t('Credit')} value={form.credit} onChange={set('credit')} disabled={busy}
          options={[{ value: 'good', label: t('Good standing') }, { value: 'on_hold', label: t('On hold') }]} />
        <AppText tone="label">{t('Night drop-off OK?')}</AppText>
        <Segmented label={t('Night drop-off OK?')} value={form.night} onChange={set('night')} disabled={busy}
          options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('Daytime only') }, { value: 'unknown', label: t('Didn’t ask') }]} />
        <AppText tone="label">{t('Invoices go to')}</AppText>
        <Segmented label={t('Invoices go to')} value={form.billing ? 'other' : 'main'} onChange={v => set('billing')(v === 'other')} disabled={busy}
          options={[{ value: 'main', label: t('The main contact') }, { value: 'other', label: t('Someone else') }]} />
        {form.billing && <>
          <TextField label={t('Billing contact name')} value={form.billName} onChangeText={set('billName')} error={problems.billName} editable={!busy} autoComplete="off" placeholder={t('Accounts payable')} />
          <TextField label={t('Billing email')} value={form.billEmail} onChangeText={set('billEmail')} error={problems.billEmail} keyboardType="email-address" autoCapitalize="none"
            autoCorrect={false} editable={!busy} autoComplete="off" />
          <TextField label={t('Billing phone (optional)')} value={form.billPhone} onChangeText={set('billPhone')} error={problems.billPhone} keyboardType="phone-pad" editable={!busy} autoComplete="off" />
        </>}
        <Segmented label={t('Email their portal login now?')} value={form.invite ? 'yes' : 'no'} onChange={v => set('invite')(v === 'yes')} disabled={busy}
          options={[{ value: 'yes', label: t('Send portal invite') }, { value: 'no', label: t('Not now') }]} />
        <TextField label={t('Internal note (optional)')} value={form.notes} onChangeText={set('notes')} error={problems.notes} multiline maxLength={2000} editable={!busy}
          hint={t('For the team. The customer does not see it.')} />
      </Card>

      {tried && Object.keys(problems).length > 0 && <Notice error message={t('Fill in the fields marked in red.')} />}
      <WriteOutcome write={create} onRefresh={() => create.reset()} />
      <Button title={busy ? t('Adding…') : t('Add customer')} icon="checkmark" busy={busy} disabled={busy} onPress={() => void save()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
