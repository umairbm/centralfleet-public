import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, TextField, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { openFile } from '../../../features/loads/documents';
import {
  useCarrierActivity, useCarrierContacts, useCarrierDocuments, useCarrierGrades, useCarrierLateCars, useCarrierNotes, useCarrierProfile, useStaffMe, useStaffWrite,
} from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import { OpenOnWeb } from '../../../features/staff/hub';
import { CarrierDocumentUpload, ContactEditor } from '../../../features/staff/record-editors';
import { carrierDocumentPath } from '../../../features/staff/file-paths';
import {
  CARRIERS_MANAGE, carrierDocumentLabel, carrierNotePostPath, carrierOnboardingPath, carrierProfilePath, carrierProfileStatusLabel, carrierProfileStatusTone,
  carrierStatusActions, carrierStatusPath, contactInvitePath, contactResetPath, hasEmail, insuranceNote, liveDocuments, NOTE_MAX, sortedContacts, stars,
  STATUS_ACTION_LABEL, statusChangeBody, type CarrierContact, type CarrierDocument, type CarrierProfileResponse, type CarrierStatusAction,
} from '../../../api/staff-carrier-profile';
import { telHref, words } from '../../../api/staff';
import { moneyCad } from '../../../api/customer';
import { formatDateTime, localToday, timeAgo } from '../../../lib/format';

import { t, tc, tn } from '../../../i18n';
type Dialog = { kind: 'status'; action: CarrierStatusAction } | { kind: 'favourite' } | { kind: 'approve' } | { kind: 'invite' | 'reset'; contact: CarrierContact };
const STATUS_TEXT: Record<CarrierStatusAction, { title: string; message: string; destructive?: boolean }> = {
  activate: { title: 'Activate this carrier?', message: 'The carrier can be assigned loads again.' },
  suspend: { title: 'Suspend this carrier?', message: 'They cannot be assigned new loads until they are reinstated. Loads they already have are not changed.', destructive: true },
  reinstate: { title: 'Reinstate this carrier?', message: 'The carrier becomes active and can be assigned loads again.' },
};

/**
 * One carrier for staff (web /admin/carriers/[id]): status, insurance, numbers, contacts (call, email, portal invite,
 * reset link, add, edit, remove), documents (open, upload), grades and late cars, notes, recent activity, and the web menu's status changes. Editing the
 * company details, coverage, locations, route pricing, payments and deleting stay on the web admin.
 */
export default function StaffCarrierProfile() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const profile = useCarrierProfile(id); const me = useStaffMe();
  if (profile.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Carrier') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (profile.isError || !profile.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Carrier') }} />
    <EmptyState icon="alert-circle-outline" title={t('Carrier not available')} message={profile.error ? errorMessage(profile.error) : t('This carrier could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void profile.refetch()} />} /></ScrollView>;
  return <Profile data={profile.data} permissions={me.data?.permissions ?? []} refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()} />;
}

function Profile({ data, permissions, refreshing, onRefresh }: { data: CarrierProfileResponse; permissions: string[]; refreshing: boolean; onRefresh(): void }) {
  const { carrier, summary } = data;
  const manage = permissions.includes(CARRIERS_MANAGE);
  const [dialog, setDialog] = useState<Dialog | null>(null); const [error, setError] = useState<string | null>(null);
  const insurance = insuranceNote(carrier.insurance_expiry, localToday());
  const open = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };

  const status = useStaffWrite<CarrierStatusAction>({ run: (api, action) => api.write('PATCH', carrierStatusPath(carrier.id), statusChangeBody(action, carrier.status)),
    success: (_, action) => t('{0}: done.', [t(STATUS_ACTION_LABEL[action])]) });
  const favourite = useStaffWrite<boolean>({ run: (api, preferred) => api.write('PUT', carrierProfilePath(carrier.id), { preferred }),
    success: (_, preferred) => preferred ? t('Marked as a favourite carrier.') : t('Removed from favourite carriers.') });
  const approve = useStaffWrite<void, { message?: string }>({ run: api => api.write('POST', carrierOnboardingPath(carrier.id), { action: 'approve' }),
    success: out => out?.message ?? t('Agreement approved.') });
  const invite = useStaffWrite<CarrierContact>({ run: (api, contact) => api.write('POST', contactInvitePath(carrier.id, contact.id), {}),
    success: (_, contact) => t('Portal invite sent to {0}.', [contact.email ?? ''])});
  const reset = useStaffWrite<CarrierContact>({ run: (api, contact) => api.write('POST', contactResetPath(carrier.id, contact.id), {}),
    success: (_, contact) => t('Password reset link sent to {0}.', [contact.email ?? ''])});
  const writes = [status, favourite, approve, invite, reset]; const busy = writes.some(w => w.pending);
  const last = writes.find(w => w.message || w.error) ?? status;
  const active = !dialog ? status : dialog.kind === 'status' ? status : dialog.kind === 'favourite' ? favourite : dialog.kind === 'approve' ? approve : dialog.kind === 'invite' ? invite : reset;
  const text = !dialog ? null : dialog.kind === 'status' ? STATUS_TEXT[dialog.action]
    : dialog.kind === 'favourite' ? (carrier.preferred ? { title: 'Remove from favourites?', message: 'The carrier is no longer marked as a favourite.' } : { title: 'Make this a favourite carrier?', message: 'Favourite carriers are marked on the board and in carrier lists.' })
      : dialog.kind === 'approve' ? { title: 'Approve the carrier agreement?', message: 'This countersigns the agreement for Central Fleet under your name, files it for the carrier and emails them the signed copy.' }
        : dialog.kind === 'invite' ? { title: 'Send a portal invite?', message: 'An email with a link to set up their carrier portal account.' }
          : { title: 'Send a password reset link?', message: 'An email with a link to choose a new password. Their current password keeps working until then.' };

  function start(next: Dialog) { writes.forEach(w => w.reset()); setError(null); setDialog(next); }
  async function confirm() {
    if (!dialog) return;
    const done = dialog.kind === 'status' ? await status.submit(dialog.action) : dialog.kind === 'favourite' ? await favourite.submit(!carrier.preferred)
      : dialog.kind === 'approve' ? await approve.submit() : dialog.kind === 'invite' ? await invite.submit(dialog.contact) : await reset.submit(dialog.contact);
    if (done !== undefined) setDialog(null);
  }

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: carrier.company_name }} />
    {carrier.status === 'suspended' && <Notice tone="warning" message={t('This carrier is suspended. They cannot be assigned new loads until they are reinstated.')} />}
    {carrier.flag && <Notice tone="warning" title={t('Flagged: {0}', [words(carrier.flag)])} message={carrier.flag_reason ?? ''} />}

    <Card style={{ gap: 10 }} testID="carrier-profile">
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText tone="subheading" style={{ flex: 1 }} selectable>{carrier.company_name}</AppText>
        <Pill label={carrierProfileStatusLabel(carrier.status)} tone={carrierProfileStatusTone(carrier.status)} />
      </View>
      <AppText tone="muted" selectable>{[carrier.dot_number ? t('DOT {0}', [carrier.dot_number]) : null, carrier.mc_number ? t('MC {0}', [carrier.mc_number]) : null,
        carrier.preferred ? t('Favourite') : null].filter(Boolean).join(' · ') || t('No DOT or MC number on file')}</AppText>
      <Pill label={insurance.text} tone={insurance.tone} icon="shield-checkmark-outline" />
      <AppText tone="caption">{[carrier.last_active_at ? t('Last active {0}', [timeAgo(carrier.last_active_at)]) : t('Never signed in'),
        carrier.portal_access ? t('Portal access on') : t('No portal access')].join(' · ')}</AppText>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        <Button compact secondary title={t('Orders')} icon="cube-outline"
          onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]/orders', params: { id: carrier.id, name: carrier.company_name } })} />
        {carrier.contact_phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(carrier.contact_phone!))} />}
        {carrier.contact_email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => open('mailto:' + carrier.contact_email)} />}
      </View>
      {manage && <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        <Button compact variant="secondary" title={carrier.preferred ? t('Remove favourite') : t('Make favourite')} icon={carrier.preferred ? 'star' : 'star-outline'} disabled={busy}
          onPress={() => start({ kind: 'favourite' })} />
        {carrierStatusActions(carrier.status, permissions).map(action => <Button key={action} compact variant={action === 'suspend' ? 'danger' : 'secondary'}
          title={t(STATUS_ACTION_LABEL[action])} disabled={busy} onPress={() => start({ kind: 'status', action })} />)}
      </View>}
      {error && <Notice error message={error} />}
      {!dialog && <WriteOutcome write={last} onRefresh={onRefresh} />}
    </Card>

    {summary.agreement_awaiting_approval && <Card style={{ gap: 8 }}>
      <Notice tone="warning" title={t('Agreement waiting for approval')} message={t('The carrier signed the agreement. Approve it to countersign for Central Fleet.')} />
      {manage && <Button title={t('Approve agreement')} icon="checkmark-done" disabled={busy} onPress={() => start({ kind: 'approve' })} />}
    </Card>}

    <Card style={{ gap: 6 }}>
      <Stat label={t('Loads now')} value={String(summary.active_loads)} />
      <Stat label={t('Delivered')} value={String(summary.delivered_count)} />
      <Stat label={t('Routes')} value={String(summary.route_count)} />
      <Stat label={t('Grade')} value={`${stars(summary.star_rating)}${summary.graded_cars ? ' · ' + tn(summary.graded_cars, '{0} graded car', '{0} graded cars') : ''}`} />
      <Stat label={t('Paid out (delivered)')} value={moneyCad(summary.delivered_carrier_cost)} />
      <Stat label={t('Not paid yet')} value={moneyCad(summary.unpaid_total)} strong={summary.unpaid_total > 0} />
      <AppText tone="caption">{[summary.has_insurance_document ? t('Insurance on file') : t('No insurance document'),
        summary.has_carrier_agreement ? t('Agreement signed') : t('No signed agreement')].join(' · ')}</AppText>
    </Card>

    <Contacts carrierId={carrier.id} manage={manage} busy={busy} onAsk={start} onError={setError} />
    <Documents carrierId={carrier.id} manage={manage} />
    <Grades carrierId={carrier.id} />
    <Notes carrierId={carrier.id} manage={manage} />
    <Activity carrierId={carrier.id} />

    <Card style={{ gap: 6 }}>
      <AppText tone="caption">{t('Editing company details, coverage, locations, route prices, payments, analytics and deleting a carrier are on the web admin.')}</AppText>
      <OpenOnWeb path={`/admin/carriers/${encodeURIComponent(carrier.id)}`} onError={setError} />
    </Card>

    {dialog && text && <ConfirmDialog visible title={t(text.title)} message={t(text.message)} destructive={'destructive' in text ? text.destructive : false} busy={active.pending}
      confirmLabel={dialog.kind === 'status' ? t(STATUS_ACTION_LABEL[dialog.action]) : dialog.kind === 'approve' ? t('Approve') : dialog.kind === 'favourite' ? t('Confirm') : t('Send')}
      onConfirm={() => void confirm()} onCancel={() => setDialog(null)}>
      {(dialog.kind === 'invite' || dialog.kind === 'reset') && <AppText style={{ fontWeight: '600' }}>{[dialog.contact.name, dialog.contact.email].filter(Boolean).join(' · ')}</AppText>}
      <WriteOutcome write={{ ...active, message: null }} onRefresh={() => { setDialog(null); onRefresh(); }} />
    </ConfirmDialog>}
  </ScrollView>;
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="muted">{label}</AppText><AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText></View>;
}

function Contacts({ carrierId, manage, busy, onAsk, onError }: { carrierId: string; manage: boolean; busy: boolean; onAsk(dialog: Dialog): void; onError(message: string): void }) {
  const contacts = useCarrierContacts(carrierId); const [editing, setEditing] = useState<{ contact: CarrierContact | null } | null>(null);
  const list = sortedContacts(contacts.data?.contacts ?? []);
  const open = (url: string) => void Linking.openURL(url).catch(e => onError(errorMessage(e)));
  return <>
    <SectionHeader title={t('Contacts')} />
    <Card style={{ gap: 12 }} testID="carrier-contacts">
      {contacts.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {contacts.isError && <Notice error message={errorMessage(contacts.error)} />}
      {!contacts.isPending && list.length === 0 && <AppText tone="muted">{t('No contacts on file.')}</AppText>}
      {list.map(contact => <View key={contact.id} style={{ gap: 4 }}>
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          <AppText style={{ fontWeight: '600' }}>{contact.name || contact.email || t('Contact')}</AppText>
          {contact.is_primary && <Pill label={t('Primary')} tone="info" />}
          {contact.role && <AppText tone="caption">{words(contact.role)}</AppText>}
        </View>
        <AppText tone="caption" selectable>{[contact.phone, contact.email].filter(Boolean).join(' · ')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          {contact.phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => open(telHref(contact.phone!))} />}
          {contact.email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => open('mailto:' + contact.email)} />}
          {manage && hasEmail(contact) && <Button compact variant="ghost" title={t('Send portal invite')} icon="person-add-outline" disabled={busy} onPress={() => onAsk({ kind: 'invite', contact })} />}
          {manage && hasEmail(contact) && <Button compact variant="ghost" title={t('Send reset link')} icon="key-outline" disabled={busy} onPress={() => onAsk({ kind: 'reset', contact })} />}
          {manage && <Button compact variant="ghost" title={t('Edit')} icon="create-outline" disabled={busy} onPress={() => setEditing({ contact })} />}
        </View>
      </View>)}
      {manage && !contacts.isPending && <Button compact secondary title={t('Add a contact')} icon="person-add-outline" disabled={busy} onPress={() => setEditing({ contact: null })} />}
    </Card>
    {editing && <ContactEditor key={editing.contact?.id ?? 'new'} owner={{ kind: 'carrier', id: carrierId }} contact={editing.contact} onClose={() => setEditing(null)} />}
  </>;
}

function Documents({ carrierId, manage }: { carrierId: string; manage: boolean }) {
  const { session, api } = useAuth();
  const docs = useCarrierDocuments(carrierId);
  const [opening, setOpening] = useState<number | null>(null); const [problem, setProblem] = useState<string | null>(null); const [uploading, setUploading] = useState(false);
  const list = liveDocuments(docs.data?.documents ?? []);
  async function openDoc(doc: CarrierDocument) {
    if (session?.demo || !api) { setProblem(t('Opening files is available with a real account.')); return; }
    setOpening(doc.id); setProblem(null);
    try { await openFile(api, carrierDocumentPath(carrierId, doc.id), { filename: doc.filename, label: carrierDocumentLabel(doc.document_type) }); }
    catch (error) { setProblem(errorMessage(error)); } finally { setOpening(null); }
  }
  return <>
    <SectionHeader title={t('Documents')} />
    <Card style={{ gap: 12 }} testID="carrier-documents">
      {docs.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {docs.isError && <Notice error message={errorMessage(docs.error)} />}
      {!docs.isPending && list.length === 0 && <AppText tone="muted">{t('No documents on file.')}</AppText>}
      {list.map(doc => <View key={doc.id} style={{ gap: 2 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1, fontWeight: '600' }}>{carrierDocumentLabel(doc.document_type)}</AppText>
          <Button compact variant="ghost" title={tc('action', 'Open')} icon="open-outline" busy={opening === doc.id} disabled={opening != null} onPress={() => void openDoc(doc)} />
        </View>
        <AppText tone="caption">{[doc.filename, doc.expiry_date ? t('Expires {0}', [doc.expiry_date]) : null, formatDateTime(doc.uploaded_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
      {problem && <Notice error message={problem} />}
      {manage && !uploading && <Button compact secondary title={t('Upload a document')} icon="cloud-upload-outline" onPress={() => setUploading(true)} />}
    </Card>
    {uploading && <CarrierDocumentUpload carrierId={carrierId} onClose={() => setUploading(false)} />}
  </>;
}

function Grades({ carrierId }: { carrierId: string }) {
  const grades = useCarrierGrades(carrierId); const late = useCarrierLateCars(carrierId);
  const routes = grades.data?.route_grades ?? []; const cars = late.data?.late_cars ?? [];
  return <>
    <SectionHeader title={t('Grades by route')} />
    <Card style={{ gap: 10 }} testID="carrier-grades">
      {grades.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {!grades.isPending && routes.length === 0 && <AppText tone="muted">{t('No graded routes yet.')}</AppText>}
      {routes.map(g => <View key={g.route_id} style={{ gap: 2 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1 }} numberOfLines={2}>{g.route_name}</AppText>
          <AppText style={{ fontWeight: '600' }}>{stars(g.effective_stars)}</AppText>
        </View>
        <AppText tone="caption">{[tn(g.graded_cars, '{0} graded car', '{0} graded cars'), g.effective_stars < g.stars ? t('Penalty until {0}', [g.penalty_until ?? '—']) : null].filter(Boolean).join(' · ')}</AppText>
      </View>)}
      {cars.length > 0 && <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
        <AppText tone="label">{tn(cars.length, '{0} late or broken-promise car', '{0} late or broken-promise cars')}</AppText>
        {cars.slice(0, 10).map(car => <Button key={car.order_id} compact variant="ghost" icon="open-outline"
          title={[car.order_id, car.business_days_late ? tn(car.business_days_late, '{0} business day late', '{0} business days late') : null, car.broken_promise ? t('Broken promise') : null,
            car.grade_excluded ? t('Excused') : null].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/(workspace)/board/[id]', params: { id: car.order_id } })} />)}
      </View>}
    </Card>
  </>;
}

function Notes({ carrierId, manage }: { carrierId: string; manage: boolean }) {
  const notes = useCarrierNotes(carrierId);
  const [text, setText] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const add = useStaffWrite<string>({ run: (api, content) => api.write('POST', carrierNotePostPath(carrierId), { content }), success: t('Note added.') });
  async function save() {
    setProblem(null); add.reset();
    const content = text.trim();
    if (!content) { setProblem(t('Write the note first.')); return; }
    if (content.length > NOTE_MAX) { setProblem(t('Keep it under 2000 characters.')); return; }
    if (await add.submit(content) !== undefined) setText('');
  }
  const list = notes.data?.notes ?? [];
  return <>
    <SectionHeader title={t('Internal notes')} />
    <Card style={{ gap: 12 }} testID="carrier-notes">
      {notes.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {!notes.isPending && list.length === 0 && <AppText tone="muted">{t('No notes yet.')}</AppText>}
      {list.map(note => <View key={note.id} style={{ gap: 2 }}>
        <AppText style={{ fontWeight: '600' }}>{note.author}</AppText>
        <AppText selectable>{note.content}</AppText>
        <AppText tone="caption">{formatDateTime(note.created_at)}</AppText>
      </View>)}
      {(notes.data?.total ?? 0) > list.length && <AppText tone="caption">{t('Older notes are on the web admin.')}</AppText>}
      {manage && <View style={{ gap: 8 }}>
        <TextField label={t('Add a note')} value={text} onChangeText={setText} multiline maxLength={NOTE_MAX} editable={!add.pending} style={{ minHeight: 60 }}
          hint={t('For the team. The carrier does not see it.')} />
        {problem && <Notice error message={problem} />}
        <WriteOutcome write={add} onRefresh={() => void notes.refetch()} />
        <Button compact secondary title={t('Save note')} icon="create-outline" busy={add.pending} disabled={add.pending} onPress={() => void save()} />
      </View>}
    </Card>
  </>;
}

function Activity({ carrierId }: { carrierId: string }) {
  const activity = useCarrierActivity(carrierId);
  const list = activity.data?.events ?? [];
  return <>
    <SectionHeader title={t('Recent activity')} />
    <Card style={{ gap: 10 }} testID="carrier-activity">
      {activity.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {!activity.isPending && list.length === 0 && <AppText tone="muted">{t('No activity yet.')}</AppText>}
      {list.map(event => <View key={event.id} style={{ gap: 2 }}>
        <AppText>{event.description}</AppText>
        <AppText tone="caption">{[event.actor_name, formatDateTime(event.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
    </Card>
  </>;
}
