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
import { draftStorage } from '../../../storage/drafts';
import { initials } from '../../../lib/format';

type Item = { icon: IconName; title: string; subtitle: string; href: Href };
/** "More": everything beyond the main tabs for carriers and customers, plus the account itself (staff: account and support). */
export default function More() {
  const auth = useAuth(); const carrier = useCarrier(); const features = useFeatures(); const customer = useCustomerMe(); const staff = useStaffMe();
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false); const [unsent, setUnsent] = useState(0);
  const demo = Boolean(auth.session?.demo); const isCarrier = auth.session?.accountType === 'carrier'; const isCustomer = auth.session?.accountType === 'customer';
  const name = carrier.data?.company_name ?? customer.data?.customer.company_name ?? staff.data?.staff.name ?? 'Central Fleet account';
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
    { icon: 'cash-outline', title: 'Payments', subtitle: 'Purchase orders, what is paid and what is due', href: '/(workspace)/payments' },
    { icon: 'document-text-outline', title: 'Company documents', subtitle: 'Insurance certificates and your agreement', href: '/(workspace)/documents' },
    { icon: 'pricetags-outline', title: 'My rates', subtitle: 'Your prices on the routes you run', href: '/(workspace)/rates' },
    { icon: 'barcode-outline', title: 'Find a load by VIN', subtitle: 'At the lot? Type the last 8 characters', href: '/(workspace)/find-vin' },
    ...(features.live_tracking ? [{ icon: 'radio-outline', title: 'Tracking tags', subtitle: 'Your tags, batteries and alerts', href: '/(workspace)/tracking-tags' } as Item] : []),
  ];
  const company: Item[] = [
    { icon: 'business-outline', title: 'Company profile', subtitle: 'Contact, notifications, language and password', href: '/(workspace)/profile' },
    { icon: 'navigate-circle-outline', title: 'Coverage and equipment', subtitle: 'Where you drive and what you haul', href: '/(workspace)/coverage' },
  ];
  const customerItems: Item[] = [
    { icon: 'receipt-outline', title: 'Invoices', subtitle: 'What is owed, overdue and paid', href: '/(workspace)/invoices' },
    { icon: 'location-outline', title: 'Saved addresses', subtitle: 'Your lots, for quicker transport requests', href: '/(workspace)/addresses' },
    { icon: 'person-circle-outline', title: 'My profile', subtitle: 'Name, phone, dealerships and password', href: '/(workspace)/my-profile' },
  ];
  const rows = (items: Item[]) => <Card style={{ gap: 0, paddingVertical: 6 }}>
    {items.map(item => <ListRow key={item.title} icon={item.icon} title={item.title} subtitle={item.subtitle} onPress={() => router.push(item.href)} />)}
  </Card>;

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={styles.page}>
    <ScreenHeader eyebrow="Central Fleet" title="More" />
    {demo && <Notice tone="info" message="Demo workspace · Not connected to your database." />}
    <Card style={[styles.row, { alignItems: 'center' }]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center' }}>
        <AppText style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>{initials(name)}</AppText>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText tone="subheading">{name}</AppText>
        {person?.name && <AppText tone="muted">{person.name}</AppText>}
        {person?.email && <AppText tone="caption" selectable>{person.email}</AppText>}
        <Pill label={auth.session?.accountType === 'admin' ? 'Staff account' : `${auth.session?.accountType ?? 'account'} account`} tone="success" />
      </View>
    </Card>

    {isCarrier && <><SectionHeader title="Your work" />{rows(work)}<SectionHeader title="Your company" />{rows(company)}</>}
    {isCustomer && <><SectionHeader title="Your account" />{rows(customerItems)}</>}

    <SectionHeader title="Support" />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="mail-outline" title="Email operations" subtitle="orders@centralfleet.ca" onPress={() => link('mailto:orders@centralfleet.ca')} />
      <ListRow icon="globe-outline" title="Visit Central Fleet" subtitle="Web portal and documents" onPress={() => link('https://centralfleet.ca/')} />
    </Card>

    <SectionHeader title="About this app" />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="information-circle-outline" title="Version" subtitle={`${Constants.expoConfig?.version ?? '0.1.0'} · development build`} />
      <ListRow icon="server-outline" title="Connection" subtitle={demo ? 'Demo data on this device' : apiOrigin ?? 'Not configured'} />
      <ListRow icon="lock-closed-outline" title="Privacy on this phone" subtitle="Unsent reports are kept on this phone until confirmed. Signing out removes them." />
    </Card>

    {error && <Notice error message={error} />}
    <Button title={demo ? 'Leave demo' : 'Sign out'} variant="danger" icon="log-out-outline" busy={busy && !confirming} onPress={() => void askSignOut()} />
    <ConfirmDialog visible={confirming} title="Sign out?" destructive busy={busy} confirmLabel="Sign out" onCancel={() => setConfirming(false)} onConfirm={signOut}
      message={unsent ? `${unsent} unsent stop report${unsent === 1 ? '' : 's'} saved on this phone will be deleted. Finish ${unsent === 1 ? 'it' : 'them'} first if you can.` : 'You will need your email and password to sign in again.'} />
  </ScrollView></SafeAreaView>;
}
