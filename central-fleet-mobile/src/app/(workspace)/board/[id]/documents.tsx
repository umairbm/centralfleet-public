import { useState } from 'react';
import { Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Pill, SectionHeader, TextField, styles } from '../../../../components/ui';
import { colors } from '../../../../design/theme';
import { errorMessage, useAuth } from '../../../../features/auth/provider';
import { FilterChips } from '../../../../features/customer/components';
import { appendFile, pickFile, type PickedFile } from '../../../../features/carrier/pick-file';
import { capturePhoto } from '../../../../features/loads/capture-photo';
import { openFile } from '../../../../features/loads/documents';
import { carrierPaymentPdfPath, invoicePdfPath, orderDocumentPath } from '../../../../features/staff/file-paths';
import { useOrderBol, useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import {
  bolPath, bolSendPath, canMakeBol, canSendInvoice, documentLabel, financeAccess, financeDocsPath, invoiceRecipients, ORDER_UPLOAD_TYPES,
  orderDocumentDeletePath, orderUploadPath, parseEmailList, sendInvoiceBody, sendInvoicePath, UPLOAD_SECTIONS, uploadProblem,
  type OrderDocument, type OrderInvoice, type UploadSection,
} from '../../../../api/staff-order';
import { MANAGE, words, type StaffOrderDetail } from '../../../../api/staff';
import { moneyCad } from '../../../../api/customer';
import { formatDateTime, formatDay } from '../../../../lib/format';

import { t, tc } from '../../../../i18n';
type Upload = { section: UploadSection; file: PickedFile };

/**
 * Everything on paper for one order (web: Documents tab, BOL panel, invoice and PO): open files, add a photo or a file,
 * delete a file, make and email the Central Fleet bill of lading, open the invoice and PO, send the invoice.
 * Files are downloaded with the staff sign-in and opened on the phone; the server checks every permission.
 */
export default function OrderDocuments() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe();
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Documents') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (!detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Documents') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void detail.refetch()} />} /></ScrollView>;
  const permissions = me.data?.permissions ?? [];
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: t('Documents · {0}', [id]) }} />
    <Files detail={detail.data} manage={permissions.includes(MANAGE) && detail.data.order.status !== 'cancelled'} onRefresh={() => void detail.refetch()} />
    <Bol detail={detail.data} permissions={permissions} />
    <Money detail={detail.data} permissions={permissions} onRefresh={() => void detail.refetch()} />
  </ScrollView>;
}

/** Downloads with the staff sign-in, then previews or shares (the demo has no files). */
function useOpener() {
  const { session, api } = useAuth();
  const [opening, setOpening] = useState<string | null>(null); const [problem, setProblem] = useState<string | null>(null);
  async function open(key: string, path: string, filename: string, label: string) {
    if (session?.demo || !api) { setProblem(t('Opening files is available with a real account.')); return; }
    setOpening(key); setProblem(null);
    try { await openFile(api, path, { filename, label }); } catch (error) { setProblem(errorMessage(error)); } finally { setOpening(null); }
  }
  return { open, opening, problem };
}

function Files({ detail, manage, onRefresh }: { detail: StaffOrderDetail; manage: boolean; onRefresh(): void }) {
  const { order } = detail; const files = detail.attachments ?? [];
  const opener = useOpener();
  const [section, setSection] = useState<UploadSection>('vehicle_photos');
  const [problem, setProblem] = useState<string | null>(null); const [removing, setRemoving] = useState<OrderDocument | null>(null);
  const upload = useStaffWrite<Upload>({
    run: async (api, input) => {
      const form = new FormData(); form.append('section', input.section);
      if (Platform.OS === 'web' && !input.file.file) {
        const blob = await (await fetch(input.file.uri)).blob(); form.append('files', blob, input.file.name);
      } else appendFile(form, 'files', input.file);
      return api.upload(orderUploadPath(order.id), form, t('A document is already uploading.'));
    },
    success: t('Uploaded. It is on the order now.'),
  });
  const remove = useStaffWrite<OrderDocument>({ run: (api, doc) => api.write('DELETE', orderDocumentDeletePath(order.id, doc.id)), success: t('Document deleted.') });

  async function send(file: PickedFile) {
    const bad = uploadProblem(file); if (bad) { setProblem(bad); return; }
    await upload.submit({ section, file });
  }
  async function photo(camera: boolean) {
    setProblem(null); upload.reset();
    try { const uri = await capturePhoto(camera); if (uri) await send({ uri, name: `photo-${Date.now()}.jpg`, mimeType: 'image/jpeg', size: null }); }
    catch (error) { setProblem(errorMessage(error)); }
  }
  async function choose() {
    setProblem(null); upload.reset();
    try { const picked = await pickFile(ORDER_UPLOAD_TYPES); if (picked) await send(picked); } catch (error) { setProblem(errorMessage(error)); }
  }
  async function confirmRemove() { if (removing && await remove.submit(removing) !== undefined) setRemoving(null); }

  return <>
    <SectionHeader title={t('Files')} />
    <Card style={{ gap: 12 }} testID="order-files">
      {files.length === 0 && <AppText tone="muted">{t('No files on this order yet.')}</AppText>}
      {files.map(doc => <View key={doc.id} style={{ gap: 4 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>{doc.name}</AppText>
          <Pill label={documentLabel(doc.document_type)} />
        </View>
        <AppText tone="caption">{[formatDateTime(doc.uploaded_at), doc.size_kb ? `${doc.size_kb} KB` : null].filter(Boolean).join(' · ')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          <Button compact variant="ghost" title={tc('action', 'Open')} icon="open-outline" busy={opener.opening === `doc-${doc.id}`} disabled={opener.opening != null}
            onPress={() => void opener.open(`doc-${doc.id}`, orderDocumentPath(order.id, doc.id), doc.name, documentLabel(doc.document_type))} />
          {manage && doc.document_type !== 'bill_of_lading' && <Button compact variant="ghost" title={t('Delete')} icon="trash-outline" disabled={remove.pending}
            onPress={() => { remove.reset(); setRemoving(doc); }} />}
        </View>
      </View>)}
      {opener.problem && <Notice error message={opener.problem} />}
      {!removing && <WriteOutcome write={remove} onRefresh={onRefresh} />}
    </Card>

    {manage && <Card style={{ gap: 10 }}>
      <AppText tone="label">{t('Add to this order')}</AppText>
      <FilterChips<UploadSection> options={UPLOAD_SECTIONS.map(item => ({ value: item.value, label: t(item.label) }))} value={section} onChange={setSection} />
      <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
        {Platform.OS !== 'web' && <Button compact title={t('Take photo')} icon="camera-outline" disabled={upload.pending} onPress={() => void photo(true)} />}
        <Button compact variant="secondary" title={t('Choose photo')} icon="image-outline" disabled={upload.pending} onPress={() => void photo(false)} />
        <Button compact variant="secondary" title={t('Choose file')} icon="document-attach-outline" disabled={upload.pending} busy={upload.pending} onPress={() => void choose()} />
      </View>
      <AppText tone="caption">{t('PDF or photo, up to 10 MB. Carrier BOLs and photos stay internal; the Central Fleet BOL is made below, not uploaded.')}</AppText>
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={upload} onRefresh={onRefresh} />
    </Card>}

    {removing && <ConfirmDialog visible destructive title={t('Delete this file?')} confirmLabel={t('Delete')} busy={remove.pending}
      message={t('{0} is removed from the order for everyone. This cannot be undone.', [removing.name])}
      onConfirm={() => void confirmRemove()} onCancel={() => setRemoving(null)}>
      <WriteOutcome write={{ ...remove, message: null }} onRefresh={() => { setRemoving(null); onRefresh(); }} />
    </ConfirmDialog>}
  </>;
}

function Bol({ detail, permissions }: { detail: StaffOrderDetail; permissions: string[] }) {
  const { order } = detail; const bol = useOrderBol(order.id); const opener = useOpener();
  const allowed = canMakeBol(order, permissions);
  const [sending, setSending] = useState(false); const [note, setNote] = useState('');
  const make = useStaffWrite<void>({ run: api => api.write('POST', bolPath(order.id)), success: t('Bill of lading made from the current order details.') });
  const send = useStaffWrite<string, { sent_to?: string[] }>({
    run: (api, text) => api.write('POST', bolSendPath(order.id), { note: text.trim().slice(0, 300) || undefined }),
    success: out => t('Bill of lading emailed to {0}.', [(out?.sent_to ?? []).join(', ') || t('the customer')]),
  });
  async function confirmSend() { if (await send.submit(note) !== undefined) { setSending(false); setNote(''); } }
  const state = bol.data;

  return <>
    <SectionHeader title={t('Bill of lading')} />
    <Card style={{ gap: 10 }} testID="order-bol">
      {bol.isPending ? <CardSkeleton /> : bol.isError || !state ? <Notice error message={errorMessage(bol.error)}><Button compact variant="ghost" title={t('Try again')} onPress={() => void bol.refetch()} /></Notice> : <>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <AppText selectable style={{ fontWeight: '600' }}>{state.bol_number}</AppText>
          <Pill label={state.signed ? t('Signed') : state.document ? t('Made') : t('Not made yet')} tone={state.signed ? 'success' : state.document ? 'info' : 'neutral'} />
        </View>
        {state.document && <AppText tone="caption">{t('Made {0}', [formatDateTime(state.document.made_at)])}{state.received_by ? ' · ' + t('Received by {0}', [state.received_by]) : ''}</AppText>}
        {(state.pickup_address_incomplete || state.delivery_address_incomplete) && <Notice tone="warning"
          message={t('The {0} address has no street number, so the BOL will not show a full address. Fix it under Addresses and VIN first.', [state.pickup_address_incomplete ? t('pickup') : t('delivery')])} />}
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          {state.document && <Button compact variant="ghost" title={t('Open BOL')} icon="open-outline" busy={opener.opening === 'bol'} disabled={opener.opening != null}
            onPress={() => void opener.open('bol', orderDocumentPath(order.id, state.document!.id), state.document!.name, t('Bill of lading'))} />}
          {allowed && <Button compact variant="ghost" title={state.document ? t('Remake BOL') : t('Make BOL')} icon="refresh" busy={make.pending} disabled={make.pending || send.pending}
            onPress={() => { send.reset(); void make.submit(); }} />}
          {allowed && state.document && <Button compact variant="ghost" title={t('Email to customer')} icon="mail-outline" disabled={make.pending || send.pending}
            onPress={() => { make.reset(); send.reset(); setSending(true); }} />}
        </View>
        {state.document && <AppText tone="caption">{t('Odometer corrections and the carrier BOL review are on the web admin.')}</AppText>}
      </>}
      {opener.problem && <Notice error message={opener.problem} />}
      <WriteOutcome write={make} onRefresh={() => void bol.refetch()} />
      {!sending && <WriteOutcome write={send} onRefresh={() => void bol.refetch()} />}
    </Card>
    {sending && <ConfirmDialog visible title={t('Email the bill of lading?')} confirmLabel={t('Send')} busy={send.pending}
      message={t('The current BOL (PDF) goes to the customer contacts who get delivery emails.')} onConfirm={() => void confirmSend()} onCancel={() => setSending(false)}>
      <TextField label={t('Note (optional)')} value={note} onChangeText={setNote} maxLength={300} editable={!send.pending} placeholder={t('For example: corrected delivery address')} />
      <WriteOutcome write={{ ...send, message: null }} onRefresh={() => setSending(false)} />
    </ConfirmDialog>}
  </>;
}

const INVOICE_TONE: Record<string, 'success' | 'info' | 'warning' | 'neutral' | 'danger'> = { paid: 'success', sent: 'info', overdue: 'danger', draft: 'neutral', void: 'neutral', cancelled: 'neutral' };

function Money({ detail, permissions, onRefresh }: { detail: StaffOrderDetail; permissions: string[]; onRefresh(): void }) {
  const { order, customer } = detail; const access = financeAccess(permissions); const opener = useOpener();
  const invoices = detail.invoices ?? []; const pos = detail.carrier_payments ?? [];
  const [sending, setSending] = useState<OrderInvoice | null>(null); const [to, setTo] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const create = useStaffWrite<'invoice' | 'po', { created?: boolean }>({
    run: (api, kind) => api.write('POST', financeDocsPath(order.id), { kind }),
    success: (out, kind) => out?.created === false ? t('It already exists; nothing new was made.') : kind === 'invoice' ? t('Invoice made as a draft.') : t('Purchase order made.'),
  });
  const send = useStaffWrite<{ invoice: OrderInvoice; to: string[] }, { recipients?: string[] }>({
    run: (api, input) => api.write('POST', sendInvoicePath(order.id), sendInvoiceBody(order.id, input.invoice, input.to)),
    success: out => t('Invoice emailed to {0}.', [(out?.recipients ?? []).join(', ')]),
  });
  if (!access.view) return null;
  function startSend(invoice: OrderInvoice) { send.reset(); setProblem(null); setTo(invoiceRecipients(customer).join(', ')); setSending(invoice); }
  async function confirmSend() {
    if (!sending) return;
    const list = parseEmailList(to); if (list.problem) { setProblem(list.problem); return; }
    setProblem(null);
    if (await send.submit({ invoice: sending, to: list.emails }) !== undefined) setSending(null);
  }
  const closed = order.status === 'cancelled';

  return <>
    <SectionHeader title={t('Invoice and purchase order')} />
    <Card style={{ gap: 12 }} testID="order-money">
      {invoices.length === 0 && <AppText tone="muted">{t('No invoice on this order yet.')}</AppText>}
      {invoices.map(invoice => <View key={invoice.id} style={{ gap: 4 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <AppText selectable style={{ fontWeight: '600' }}>{t('Invoice {0}', [invoice.id])}</AppText>
          <Pill label={words(invoice.status)} tone={INVOICE_TONE[invoice.status] ?? 'neutral'} />
        </View>
        <AppText tone="caption">{[t('{0} with tax', [moneyCad(invoice.total_due)]), invoice.due_date ? t('Due {0}', [formatDay(invoice.due_date)]) : null].filter(Boolean).join(' · ')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          <Button compact variant="ghost" title={t('Open PDF')} icon="open-outline" busy={opener.opening === `inv-${invoice.id}`} disabled={opener.opening != null}
            onPress={() => void opener.open(`inv-${invoice.id}`, invoicePdfPath(invoice.id), `invoice-${invoice.id}.pdf`, t('Invoice'))} />
          {access.manage && canSendInvoice(invoice) && <Button compact variant="ghost" title={invoice.status === 'draft' ? t('Send to customer') : t('Send again')} icon="mail-outline"
            disabled={send.pending} onPress={() => startSend(invoice)} />}
        </View>
      </View>)}
      {pos.map(po => <View key={po.id} style={{ gap: 4 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <AppText selectable style={{ fontWeight: '600' }}>{t('Purchase order {0}', [po.po_number ?? String(po.id)])}</AppText>
          <Pill label={words(po.status)} />
        </View>
        <AppText tone="caption">{t('Carrier payment {0}', [moneyCad(po.amount)])}</AppText>
        <Button compact variant="ghost" title={t('Open PDF')} icon="open-outline" busy={opener.opening === `po-${po.id}`} disabled={opener.opening != null}
          onPress={() => void opener.open(`po-${po.id}`, carrierPaymentPdfPath(po.id), `po-${po.po_number ?? po.id}.pdf`, t('Purchase order'))} />
      </View>)}
      {access.manage && !closed && (invoices.length === 0 || (pos.length === 0 && order.carrier_id)) && <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
        {invoices.length === 0 && <Button compact variant="secondary" title={t('Make invoice')} icon="add" busy={create.pending} disabled={create.pending} onPress={() => void create.submit('invoice')} />}
        {pos.length === 0 && order.carrier_id && <Button compact variant="secondary" title={t('Make purchase order')} icon="add" busy={create.pending} disabled={create.pending} onPress={() => void create.submit('po')} />}
      </View>}
      {opener.problem && <Notice error message={opener.problem} />}
      <WriteOutcome write={create} onRefresh={onRefresh} />
      {!sending && <WriteOutcome write={send} onRefresh={onRefresh} />}
      <AppText tone="caption">{t('Marking paid, credits and refunds are on the web admin.')}</AppText>
    </Card>
    {sending && <ConfirmDialog visible title={t('Email invoice {0}?', [sending.id])} confirmLabel={t('Send')} busy={send.pending}
      message={t('The invoice PDF and the pay link go to these addresses. A draft invoice becomes Sent.')} onConfirm={() => void confirmSend()} onCancel={() => setSending(null)}>
      <TextField label={t('Send to')} value={to} onChangeText={setTo} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!send.pending}
        hint={t('Separate addresses with commas.')} />
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={{ ...send, message: null }} onRefresh={() => { setSending(null); onRefresh(); }} />
    </ConfirmDialog>}
  </>;
}
