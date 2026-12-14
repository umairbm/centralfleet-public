import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { AppText, Button, Card, ConfirmDialog, ListRow, Notice, Pill, ScreenHeader, SectionHeader, styles, type IconName } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { apiOrigin, errorMessage, useAuth } from '../../../features/auth/provider';
import { useCarrier } from '../../../features/loads/queries';
import { useFeatures } from '../../../features/carrier/queries';
import { useCustomerMe } from '../../../features/customer/queries';
import { useStaffMe } from '../../../features/staff/queries';
import { StaffHub } from '../../../features/staff/hub';
import { draftStorage } from '../../../storage/drafts';
import { initials } from '../../../lib/format';
import { LanguagePicker } from '../../../components/language-picker';
import { ThemePicker } from '../../../components/theme-picker';

import { t, tn } from '../../../i18n';
type Item = { icon: IconName; title: string; subtitle: string; href: Href };
/** "More": everything beyond the main tabs for carriers and customers, plus the account itself (staff: the web admin modules they may open, see features/staff/modules.ts). */
export default function More() {
  const auth = useAuth(); const carrier = useCarrier(); const features = useFeatures(); const customer = useCustomerMe(); const staff = useStaffMe();
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false); const [unsent, setUnsent] = useState(0);
  const demo = Boolean(auth.session?.demo); const isCarrier = auth.session?.accountType === 'carrier'; const isCustomer = auth.session?.accountType === 'customer';
  const name = carrier.data?.company_name ?? customer.data?.customer.company_name ?? staff.data?.staff.name ?? t('Central Fleet account');
  const person = carrier.data ? { name: carrier.data.contact_name, email: carrier.data.contact_email } : customer.data ? { name: customer.data.contact.name, email: customer.data.contact.email }
    : staff.data ? { name: staff.data.staff.role_label, email: staff.data.staff.email } : null;
  const link = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };
  async function askSignOut() {
    if (demo) { void auth.logout(); return; }
    setUnsent(await draftStorage.count().catch(() => 0)); setConfirming(true);
  }
  function signOut() {
    setBusy(true);
    void auth.logout().finally(() => { setBusy(false); setConfirming(false); });
  }
  const work: Item[] = [
    { icon: 'cash-outline', title: t('Payments'), subtitle: t('Purchase orders, what is paid and what is due'), href: '/(workspace)/payments' },
    { icon: 'document-text-outline', title: t('Company documents'), subtitle: t('Insurance certificates and your agreement'), href: '/(workspace)/documents' },
    { icon: 'pricetags-outline', title: t('My rates'), subtitle: t('Your prices on the routes you run'), href: '/(workspace)/rates' },
    { icon: 'barcode-outline', title: t('Find a load by VIN'), subtitle: t('At the lot? Type the last 8 characters'), href: '/(workspace)/find-vin' },
    ...(features.live_tracking ? [{ icon: 'radio-outline', title: t('Tracking tags'), subtitle: t('Your tags, batteries and alerts'), href: '/(workspace)/tracking-tags' } as Item] : []),
  ];
  const company: Item[] = [
    { icon: 'business-outline', title: t('Company profile'), subtitle: t('Contact, notifications, language and password'), href: '/(workspace)/profile' },
    { icon: 'navigate-circle-outline', title: t('Coverage and equipment'), subtitle: t('Where you drive and what you haul'), href: '/(workspace)/coverage' },
  ];
  const customerItems: Item[] = [
    { icon: 'calculator-outline', title: t('Get an estimate'), subtitle: t('Instant rates by vehicle type for a route'), href: '/(workspace)/estimator' },
    { icon: 'receipt-outline', title: t('Invoices'), subtitle: t('What is owed, overdue and paid'), href: '/(workspace)/invoices' },
    { icon: 'location-outline', title: t('Saved addresses'), subtitle: t('Your lots, for quicker transport requests'), href: '/(workspace)/addresses' },
    { icon: 'person-circle-outline', title: t('My profile'), subtitle: t('Name, phone, dealerships and password'), href: '/(workspace)/my-profile' },
    { icon: 'notifications-outline', title: t('Settings'), subtitle: t('Notifications, booking defaults and email language'), href: '/(workspace)/settings' },
  ];
  const rows = (items: Item[]) => <Card style={{ gap: 0, paddingVertical: 6 }}>
    {items.map(item => <ListRow key={item.title} icon={item.icon} title={item.title} subtitle={item.subtitle} onPress={() => router.push(item.href)} />)}
  </Card>;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={styles.page}>
    <ScreenHeader eyebrow={t('Central Fleet')} title={t('More')} />
    {demo && <Notice tone="info" message={t('Demo workspace · Not connected to your database.')} />}
    <Card style={[styles.row, { alignItems: 'center' }]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center' }}>
        <AppText style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>{initials(name)}</AppText>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText tone="subheading">{name}</AppText>
        {person?.name && <AppText tone="muted">{person.name}</AppText>}
        {person?.email && <AppText tone="caption" selectable>{person.email}</AppText>}
        <Pill label={auth.session?.accountType === 'admin' ? t('Staff account') : auth.session?.accountType === 'carrier' ? t('Carrier account') : t('Customer account')} tone="info" />
      </View>
    </Card>

    {isCarrier && <><SectionHeader title={t('Your work')} />{rows(work)}<SectionHeader title={t('Your company')} />{rows(company)}</>}
    {isCustomer && <><SectionHeader title={t('Your account')} />{rows(customerItems)}</>}
    {staff.data && <StaffHub permissions={staff.data.permissions} onError={setError} />}

    <SectionHeader title={t('App colours')} />
    <Card style={{ gap: 8 }}>
      <ThemePicker />
      <AppText tone="caption">{t('Saved on this phone. Every screen uses the colours you choose.')}</AppText>
    </Card>

    <SectionHeader title={t('Language')} />
    <Card style={{ gap: 8 }}>
      <LanguagePicker />
      <AppText tone="caption">{t('The screens of this app. Emails and the web portal follow the language saved in your profile.')}</AppText>
    </Card>

    <SectionHeader title={t('Support')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="mail-outline" title={t('Email operations')} subtitle="orders@centralfleet.ca" onPress={() => link('mailto:orders@centralfleet.ca')} />
      <ListRow icon="globe-outline" title={t('Visit Central Fleet')} subtitle={t('Web portal and documents')} onPress={() => link('https://centralfleet.ca/')} />
    </Card>

    <SectionHeader title={t('About this app')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="information-circle-outline" title={t('Version')} subtitle={t('{0} · development build', [Constants.expoConfig?.version ?? '0.1.0'])} />
      <ListRow icon="server-outline" title={t('Connection')} subtitle={demo ? t('Demo data on this device') : apiOrigin ?? t('Not configured')} />
      <ListRow icon="lock-closed-outline" title={t('Privacy on this phone')} subtitle={t('Unsent reports are kept on this phone until confirmed. Signing out removes them.')} />
    </Card>

    {error && <Notice error message={error} />}
    <Button title={demo ? t('Leave demo') : t('Sign out')} variant="danger" icon="log-out-outline" busy={busy && !confirming} onPress={() => void askSignOut()} />
    <ConfirmDialog visible={confirming} title={t('Sign out?')} destructive busy={busy} confirmLabel={t('Sign out')} onCancel={() => setConfirming(false)} onConfirm={signOut}
      message={unsent ? tn(unsent, '{0} unsent stop report saved on this phone will be deleted. Finish it first if you can.', '{0} unsent stop reports saved on this phone will be deleted. Finish them first if you can.') : t('You will need your email and password to sign in again.')} />
  </ScrollView></SafeAreaView>;
}
