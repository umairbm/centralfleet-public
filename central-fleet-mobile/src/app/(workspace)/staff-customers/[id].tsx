import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { openFile } from '../../../features/loads/documents';
import { useCustomerActivity, useCustomerProfile, useStaffMe, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import { OpenOnWeb } from '../../../features/staff/hub';
import { AddressEditor, ContactEditor, CustomerDetailsEditor } from '../../../features/staff/record-editors';
import {
  CUSTOMERS_MANAGE, creditBody, creditLabel, creditTone, customerInvitePath, customerPath, customerResetPath, customerStatementPath, customerTypeLabel, hasEmail,
  invoicePdfPath, invoiceStatusLabel, invoiceStatusTone, isPastDue, sortedCustomerContacts, sortedLocations, termsLabel,
  type CreditStatus, type CustomerContact, type CustomerInvoiceRow, type CustomerLocationRow, type CustomerProfileResponse,
} from '../../../api/staff-customers';
import { telHref, words } from '../../../api/staff';
import { moneyCad } from '../../../api/customer';
import { formatDateTime, localToday, timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
type Dialog = { kind: 'credit'; next: CreditStatus } | { kind: 'invite' | 'reset'; contact: CustomerContact };
type Editing = { kind: 'details' } | { kind: 'contact'; contact: CustomerContact | null } | { kind: 'address'; location: CustomerLocationRow | null };

/**
 * One customer for staff (web /admin/customers/[id]): account figures, details and terms (edit), credit hold, contacts
 * (call, email, portal invite, reset link, add, edit, remove), saved addresses (add, edit, delete), recent orders,
 * invoices (PDF), statement of account (PDF), notes and recent activity. API access and deleting stay on the web admin.
 */
export default function StaffCustomerProfile() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const profile = useCustomerProfile(id); const me = useStaffMe();
  if (profile.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Customer') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (profile.isError || !profile.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Customer') }} />
    <EmptyState icon="alert-circle-outline" title={t('Customer not available')} message={profile.error ? errorMessage(profile.error) : t('This customer could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void profile.refetch()} />} /></ScrollView>;
  return <Profile data={profile.data} permissions={me.data?.permissions ?? []} refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()} />;
}

function Profile({ data, permissions, refreshing, onRefresh }: { data: CustomerProfileResponse; permissions: string[]; refreshing: boolean; onRefresh(): void }) {
  const { customer: c, account_summary: sum } = data;
  const { session, api } = useAuth();
  const manage = permissions.includes(CUSTOMERS_MANAGE);
  const [dialog, setDialog] = useState<Dialog | null>(null); const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null); const [editing, setEditing] = useState<Editing | null>(null);
  const edit = (next: Editing) => { writes.forEach(w => w.reset()); setError(null); setEditing(next); };
  const today = localToday();
  const open = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };

  const credit = useStaffWrite<CreditStatus>({ run: (api, next) => api.write('PUT', customerPath(c.id), creditBody(next)),
    success: (_, next) => next === 'on_hold' ? t('Customer put on credit hold.') : t('Credit hold removed.') });
  const invite = useStaffWrite<CustomerContact>({ run: (api, contact) => api.write('POST', customerInvitePath(c.id, contact.id), {}),
    success: (_, contact) => t('Portal invite sent to {0}.', [contact.email ?? '']) });
  const reset = useStaffWrite<CustomerContact>({ run: (api, contact) => api.write('POST', customerResetPath(c.id, contact.id), {}),
    success: (_, contact) => t('Password reset link sent to {0}.', [contact.email ?? '']) });
  const writes = [credit, invite, reset]; const busy = writes.some(w => w.pending);
  const last = writes.find(w => w.message || w.error) ?? credit;
  const active = !dialog || dialog.kind === 'credit' ? credit : dialog.kind === 'invite' ? invite : reset;
  const text = !dialog ? null : dialog.kind === 'credit'
    ? (dialog.next === 'on_hold' ? { title: 'Put this customer on credit hold?', message: 'The account is marked on hold for the team, as on the web.' }
      : { title: 'Remove the credit hold?', message: 'The account goes back to good standing.' })
    : dialog.kind === 'invite' ? { title: 'Send a portal invite?', message: 'An email with a link to set up their customer portal account.' }
      : { title: 'Send a password reset link?', message: 'An email with a link to choose a new password. Their current password keeps working until then.' };

  function start(next: Dialog) { writes.forEach(w => w.reset()); setError(null); setDialog(next); }
  async function confirm() {
    if (!dialog) return;
    const done = dialog.kind === 'credit' ? await credit.submit(dialog.next) : dialog.kind === 'invite' ? await invite.submit(dialog.contact) : await reset.submit(dialog.contact);
    if (done !== undefined) setDialog(null);
  }
  async function openPdf(key: string, path: string, filename: string, label: string) {
    if (session?.demo || !api) { setError(t('Opening files is available with a real account.')); return; }
    setOpening(key); setError(null);
    try { await openFile(api, path, { filename, label }); } catch (e) { setError(errorMessage(e)); } finally { setOpening(null); }
  }

  const contacts = sortedCustomerContacts(c.contacts); const locations = sortedLocations(c.locations);
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: c.company_name }} />
    {c.credit_status === 'on_hold' && <Notice tone="warning" message={t('This customer is on credit hold.')} />}

    <Card style={{ gap: 10 }} testID="customer-profile">
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="subheading" style={{ flex: 1 }} selectable>{c.company_name}</AppText>
        <Pill label={creditLabel(c.credit_status)} tone={creditTone(c.credit_status)} />
      </View>
      <AppText tone="muted">{[customerTypeLabel(c.customer_type), termsLabel(c.payment_terms, c.billing_cycle), c.portal_access ? t('Portal access on') : t('No portal access')].join(' · ')}</AppText>
      <AppText tone="caption" selectable>{[c.contact_name, c.contact_phone, c.contact_email].filter(Boolean).join(' · ')}</AppText>
      {c.billing_email && <AppText tone="caption" selectable>{t('Invoices to {0}', [c.billing_email])}</AppText>}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        {c.contact_phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(c.contact_phone!))} />}
        {c.contact_email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => open('mailto:' + c.contact_email)} />}
        <Button compact secondary title={t('Statement')} icon="document-text-outline" busy={opening === 'st-en'} disabled={opening != null}
          onPress={() => void openPdf('st-en', customerStatementPath(c.id, 'en'), `statement-${c.id}.pdf`, t('Statement of account'))} />
        <Button compact variant="ghost" title={t('Statement (French)')} icon="document-text-outline" busy={opening === 'st-fr'} disabled={opening != null}
          onPress={() => void openPdf('st-fr', customerStatementPath(c.id, 'fr'), `releve-${c.id}.pdf`, t('Statement of account'))} />
      </View>
      {manage && editing?.kind !== 'details' && <Button compact secondary title={t('Edit details')} icon="create-outline" disabled={busy} onPress={() => edit({ kind: 'details' })} />}
      {manage && <Button compact variant={c.credit_status === 'on_hold' ? 'secondary' : 'danger'} disabled={busy}
        title={c.credit_status === 'on_hold' ? t('Remove credit hold') : t('Put on credit hold')} icon={c.credit_status === 'on_hold' ? 'lock-open-outline' : 'lock-closed-outline'}
        onPress={() => start({ kind: 'credit', next: c.credit_status === 'on_hold' ? 'good' : 'on_hold' })} />}
      {error && <Notice error message={error} />}
      {!dialog && <WriteOutcome write={last} onRefresh={onRefresh} />}
    </Card>
    {editing?.kind === 'details' && <CustomerDetailsEditor customer={c} onClose={() => setEditing(null)} />}

    {sum && <Card style={{ gap: 6 }}>
      <Stat label={t('Orders')} value={`${sum.totalOrders}${sum.activeOrders ? ' · ' + t('{0} active', [sum.activeOrders]) : ''}`} />
      <Stat label={t('Revenue')} value={moneyCad(sum.revenue)} />
      {sum.avgOrder != null && <Stat label={t('Average order')} value={moneyCad(sum.avgOrder)} />}
      <Stat label={t('Quotes')} value={`${sum.totalInquiries}${sum.openInquiries ? ' · ' + t('{0} open', [sum.openInquiries]) : ''}`} />
      <Stat label={t('Outstanding')} value={`${moneyCad(sum.outstanding)}${sum.outstandingCount ? ' · ' + tn(sum.outstandingCount, '{0} invoice', '{0} invoices') : ''}`} />
      <Stat label={t('Past due')} value={moneyCad(sum.pastDueAmount)} strong={sum.pastDueAmount > 0} />
      <AppText tone="caption">{[sum.lastOrderAt ? t('Last order {0}', [timeAgo(sum.lastOrderAt)]) : t('No orders yet'),
        sum.lastPaymentAt ? t('Last payment {0}', [timeAgo(sum.lastPaymentAt)]) : null].filter(Boolean).join(' · ')}</AppText>
    </Card>}

    <SectionHeader title={t('Contacts')} />
    <Card style={{ gap: 12 }} testID="customer-contacts">
      {contacts.length === 0 && <AppText tone="muted">{t('No contacts on file.')}</AppText>}
      {contacts.map(contact => <View key={contact.id} style={{ gap: 4 }}>
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          <AppText style={{ fontWeight: '600' }}>{contact.name || contact.email || t('Contact')}</AppText>
          {contact.is_primary && <Pill label={t('Primary')} tone="info" />}
          {contact.role && <AppText tone="caption">{words(contact.role)}</AppText>}
          {contact.language === 'fr' && <AppText tone="caption">{t('French')}</AppText>}
        </View>
        <AppText tone="caption" selectable>{[contact.phone, contact.email].filter(Boolean).join(' · ')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          {contact.phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(contact.phone!))} />}
          {contact.email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => open('mailto:' + contact.email)} />}
          {manage && hasEmail(contact) && <Button compact variant="ghost" title={t('Send portal invite')} icon="person-add-outline" disabled={busy} onPress={() => start({ kind: 'invite', contact })} />}
          {manage && hasEmail(contact) && contact.portal_access && <Button compact variant="ghost" title={t('Send reset link')} icon="key-outline" disabled={busy} onPress={() => start({ kind: 'reset', contact })} />}
          {manage && <Button compact variant="ghost" title={t('Edit')} icon="create-outline" disabled={busy} onPress={() => edit({ kind: 'contact', contact })} />}
        </View>
      </View>)}
      {manage && <Button compact secondary title={t('Add a contact')} icon="person-add-outline" disabled={busy} onPress={() => edit({ kind: 'contact', contact: null })} />}
    </Card>
    {editing?.kind === 'contact' && <ContactEditor key={editing.contact?.id ?? 'new'} owner={{ kind: 'customer', id: c.id, portal: c.portal_access }} contact={editing.contact}
      onClose={() => setEditing(null)} />}

    <SectionHeader title={t('Saved addresses')} />
    <Card style={{ gap: 10 }} testID="customer-locations">
      {locations.length === 0 && <AppText tone="muted">{t('No saved addresses.')}</AppText>}
      {locations.map(loc => <View key={loc.id} style={{ gap: 2 }}>
        <View style={[styles.row, { gap: 6 }]}>
          <AppText style={{ fontWeight: '600' }}>{loc.name}</AppText>
          {loc.is_default && <Pill label={t('Default')} tone="info" />}
        </View>
        <AppText tone="caption" selectable>{[loc.address, loc.city, loc.province, loc.postal_code].filter(Boolean).join(', ')}</AppText>
        {(loc.contact_name || loc.contact_phone) && <AppText tone="caption">{[loc.contact_name, loc.contact_phone].filter(Boolean).join(' · ')}</AppText>}
        {manage && <Button compact variant="ghost" title={t('Edit')} icon="create-outline" disabled={busy} onPress={() => edit({ kind: 'address', location: loc })} />}
      </View>)}
      {manage && <Button compact secondary title={t('Add an address')} icon="add" disabled={busy} onPress={() => edit({ kind: 'address', location: null })} />}
    </Card>
    {editing?.kind === 'address' && <AddressEditor key={editing.location?.id ?? 'new'} customerId={c.id} location={editing.location} onClose={() => setEditing(null)} />}

    <SectionHeader title={t('Recent orders')} />
    <Card style={{ gap: 4 }} testID="customer-orders">
      {c.orders.length === 0 && <AppText tone="muted">{t('No orders yet')}</AppText>}
      {c.orders.slice(0, 10).map(order => <Button key={order.id} compact variant="ghost" icon="cube-outline"
        title={[order.id, [order.year, order.make, order.model].filter(Boolean).join(' '), [order.pickup_city, order.delivery_city].filter(Boolean).join(' → '), words(order.status)].filter(Boolean).join(' · ')}
        onPress={() => router.push({ pathname: '/(workspace)/board/[id]', params: { id: order.id } })} />)}
      {c.orders.length > 10 && <AppText tone="caption">{t('Older orders are on the web admin.')}</AppText>}
    </Card>

    <SectionHeader title={t('Invoices')} />
    <Card style={{ gap: 12 }} testID="customer-invoices">
      {c.invoices.length === 0 && <AppText tone="muted">{t('No invoices yet.')}</AppText>}
      {c.invoices.slice(0, 15).map(inv => <InvoiceRow key={inv.id} invoice={inv} pastDue={isPastDue(inv, today)} opening={opening}
        onOpen={() => void openPdf('inv-' + inv.id, invoicePdfPath(inv.id), `${inv.id}.pdf`, t('Invoice {0}', [inv.id]))} />)}
      {c.invoices.length > 15 && <AppText tone="caption">{t('Older invoices are on the web admin.')}</AppText>}
    </Card>

    {(c.notes_text || c.notes.length > 0) && <>
      <SectionHeader title={t('Internal notes')} />
      <Card style={{ gap: 10 }}>
        {c.notes_text && <AppText selectable>{c.notes_text}</AppText>}
        {c.notes.slice(0, 10).map(note => <View key={note.id} style={{ gap: 2 }}>
          <AppText style={{ fontWeight: '600' }}>{note.author}</AppText>
          <AppText selectable>{note.content}</AppText>
          <AppText tone="caption">{formatDateTime(note.created_at)}</AppText>
        </View>)}
      </Card>
    </>}

    <Activity customerId={c.id} />

    <Card style={{ gap: 6 }}>
      <AppText tone="caption">{t('API access, documents and deleting a customer are on the web admin.')}</AppText>
      <OpenOnWeb path={`/admin/customers/${encodeURIComponent(c.id)}`} onError={setError} />
    </Card>

    {dialog && text && <ConfirmDialog visible title={t(text.title)} message={t(text.message)} destructive={dialog.kind === 'credit' && dialog.next === 'on_hold'} busy={active.pending}
      confirmLabel={dialog.kind === 'credit' ? t('Confirm') : t('Send')} onConfirm={() => void confirm()} onCancel={() => setDialog(null)}>
      {dialog.kind !== 'credit' && <AppText style={{ fontWeight: '600' }}>{[dialog.contact.name, dialog.contact.email].filter(Boolean).join(' · ')}</AppText>}
      <WriteOutcome write={{ ...active, message: null }} onRefresh={() => { setDialog(null); onRefresh(); }} />
    </ConfirmDialog>}
  </ScrollView>;
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="muted">{label}</AppText><AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText></View>;
}

function InvoiceRow({ invoice, pastDue, opening, onOpen }: { invoice: CustomerInvoiceRow; pastDue: boolean; opening: string | null; onOpen(): void }) {
  return <View style={{ gap: 2 }}>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
      <AppText style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>{invoice.id}</AppText>
      <Pill label={pastDue && invoice.status !== 'overdue' ? t('Past due') : invoiceStatusLabel(invoice.status)} tone={pastDue ? 'danger' : invoiceStatusTone(invoice.status)} />
    </View>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
      <AppText tone="caption" style={{ flex: 1 }}>{[moneyCad(invoice.total_due), invoice.due_date ? t('Due {0}', [invoice.due_date.slice(0, 10)]) : null].filter(Boolean).join(' · ')}</AppText>
      <Button compact variant="ghost" title={t('PDF')} icon="open-outline" busy={opening === 'inv-' + invoice.id} disabled={opening != null} onPress={onOpen} />
    </View>
  </View>;
}

function Activity({ customerId }: { customerId: string }) {
  const activity = useCustomerActivity(customerId);
  const list = activity.data?.events ?? [];
  return <>
    <SectionHeader title={t('Recent activity')} />
    <Card style={{ gap: 10 }} testID="customer-activity">
      {activity.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {activity.isError && <Notice error message={errorMessage(activity.error)} />}
      {!activity.isPending && list.length === 0 && <AppText tone="muted">{t('No activity yet.')}</AppText>}
      {list.map(event => <View key={event.id} style={{ gap: 2 }}>
        <AppText>{event.description}</AppText>
        <AppText tone="caption">{[event.actor_name, formatDateTime(event.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
    </Card>
  </>;
}
