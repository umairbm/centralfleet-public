import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, ListRow, Notice, SectionHeader, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import type { LoadDetail } from '../../api/contracts';
import { money } from '../../api/carrier';
import { useIsOnline } from '../loads/queries';
import { openDocument } from '../loads/documents';
import { capturePhoto } from '../loads/capture-photo';
import { useCarrierWrite, useFeatures } from './queries';
import { appendFile, pickFile, type PickedFile } from './pick-file';
import { BOL_TYPES, DISPATCH_PHONE, bolFileProblem, bolState, loadInvoiceStatus, telHref } from './load-money';
import { formatDay } from '../../lib/format';

import { t } from '../../i18n';
const INVOICE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** Per-load tools beyond the stop reports: live tracking, calling dispatch, reporting a problem, and the carrier's invoice after delivery. */
export function LoadExtras({ detail }: { detail: LoadDetail }) {
  const load = detail.order; const features = useFeatures();
  const [problem, setProblem] = useState<string | null>(null);
  const invoice = useCarrierWrite<PickedFile>({
    run: (api, file) => { const form = new FormData(); appendFile(form, 'file', file); return api.upload(`/api/carriers/loads/${encodeURIComponent(load.id)}/invoice`, form, t('An invoice is already uploading.')); },
    invalidate: [['load', load.id], ['payments']], success: t('Invoice sent to Central Fleet accounting.') });
  const trackable = features.live_tracking && ['dispatched', 'in_transit'].includes(load.status);
  const canReport = load.status !== 'cancelled';
  async function sendInvoice() {
    setProblem(null);
    try { const file = await pickFile(INVOICE_TYPES); if (file) await invoice.submit(file); } catch (error) { setProblem(errorMessage(error)); }
  }
  function callDispatch() { setProblem(null); void Linking.openURL(telHref(DISPATCH_PHONE)).catch(error => setProblem(errorMessage(error))); }
  return <>
    <SectionHeader title={t('More for this load')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="call-outline" title={t('Call dispatch')} subtitle={t('Central Fleet Dispatch · {0}', [DISPATCH_PHONE])} onPress={callDispatch} />
      {trackable && <ListRow icon="radio-outline" title={t('Live tracking')} subtitle={load.live_tracking_enabled ? t('On · see the vehicle on the map') : t('Off · start with a tag from your inventory')}
        onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/tracking', params: { id: load.id } })} />}
      {load.status === 'delivered' && <ListRow icon="receipt-outline" title={invoice.pending ? t('Uploading invoice…') : t('Upload my invoice')} subtitle={t('PDF or photo, up to 15 MB')}
        disabled={invoice.pending} onPress={() => void sendInvoice()} />}
      {canReport && <ListRow icon="alert-circle-outline" title={t('Report a problem')} subtitle={t('Running late, damage, vehicle not ready…')}
        onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/issue', params: { id: load.id } })} />}
    </Card>
    {problem && <Notice error message={problem} />}
    {invoice.error && <Notice error message={invoice.error} />}
    {invoice.message && <Notice tone={invoice.demo ? 'info' : 'success'} message={invoice.message} />}
  </>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between', gap: 12 }]}>
    <AppText tone="muted" style={{ flexShrink: 1 }}>{label}</AppText>
    <AppText style={[{ textAlign: 'right', flexShrink: 1 }, strong && { fontWeight: '700' }]}>{value}</AppText>
  </View>;
}

/** The web's "Financials" card: the carrier's pay, where the invoice stands, and the payment once made. */
export function LoadFinancials({ detail }: { detail: LoadDetail }) {
  const load = detail.order; const payment = detail.payment ?? null; const invoices = detail.invoices ?? [];
  if (load.status === 'carrier_pending_acceptance' && load.carrier_cost == null) return null;
  return <>
    <SectionHeader title={t('Financials')} />
    <Card style={{ gap: 10 }}>
      <Row label={t('Carrier pay (before tax)')} value={money(load.carrier_cost)} strong />
      <Row label={t('Invoice status')} value={loadInvoiceStatus(payment, invoices.length > 0)} />
      <Row label={t('Paid amount')} value={payment?.status === 'paid' ? money(payment.amount) : '—'} />
      <Row label={t('Paid date')} value={(payment?.paid_date && formatDay(payment.paid_date, '')) || '—'} />
      {payment && <Button compact secondary icon="document-text-outline" title={payment.po_number ? t('Open {0}', [payment.po_number]) : t('Open purchase order')}
        onPress={() => router.push({ pathname: '/(workspace)/payments/[id]', params: { id: String(payment.id) } })} />}
      <AppText tone="label" style={{ marginTop: 4 }}>{t('Uploaded invoices')}</AppText>
      {invoices.length === 0 ? <AppText tone="caption">{t('No invoice uploaded yet for this load.')}</AppText>
        : invoices.map(doc => <AppText key={doc.id} tone="caption">{[doc.filename, doc.uploaded_at ? formatDay(doc.uploaded_at, '') : null].filter(Boolean).join(' · ')}</AppText>)}
    </Card>
  </>;
}

async function photoFile(camera: boolean): Promise<PickedFile | null> {
  const uri = await capturePhoto(camera);
  if (!uri) return null;
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return { uri, name: 'signed-bol.jpg', mimeType: 'image/jpeg', size: blob.size, file: new File([blob], 'signed-bol.jpg', { type: 'image/jpeg' }) };
  }
  return { uri, name: 'signed-bol.jpg', mimeType: 'image/jpeg', size: null };
}

/**
 * Documents shared for this load (release form, the carrier's signed BOL) and the signed-BOL upload,
 * with the web's rules: a delivery signed on the phone is the proof of delivery; otherwise a delivered
 * load asks for the paper BOL. The customer never sees the carrier's BOL.
 */
export function LoadDocuments({ detail }: { detail: LoadDetail }) {
  const load = detail.order; const { api, session } = useAuth(); const online = useIsOnline();
  const [opening, setOpening] = useState<number | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const bol = bolState(detail); const docs = detail.documents ?? [];
  const upload = useCarrierWrite<PickedFile>({
    run: (client, file) => { const form = new FormData(); appendFile(form, 'files', file); return client.upload(`/api/carriers/loads/${encodeURIComponent(load.id)}/documents`, form, t('A BOL is already uploading.')); },
    invalidate: [['load', load.id]], success: t('Signed BOL uploaded. Central Fleet can see it now.') });
  async function open(doc: LoadDetail['documents'][number]) {
    if (!api || opening) return;
    setOpening(doc.id); setProblem(null);
    try { await openDocument(api, load.id, doc); } catch (error) { setProblem(errorMessage(error)); } finally { setOpening(null); }
  }
  async function add(source: 'camera' | 'library' | 'file') {
    setProblem(null);
    try {
      const file = source === 'file' ? await pickFile(BOL_TYPES) : await photoFile(source === 'camera');
      if (!file) return;
      const issue = bolFileProblem(file);
      if (issue) { setProblem(issue); return; }
      await upload.submit(file);
    } catch (error) { setProblem(errorMessage(error)); }
  }
  if (!docs.length && !bol.canUpload) return null;
  return <>
    <SectionHeader title={t('Documents')} />
    <Card style={{ gap: 10 }}>
      {bol.signed && <Notice tone="success" title={bol.signedBy ? t('Delivery signed by {0}.', [bol.signedBy]) : t('Delivery signed.')} message={t('The signature is your proof of delivery, nothing else to upload.')} />}
      {bol.needed && <Notice tone="warning" title={t('Signed BOL needed.')} message={t('Upload a photo or PDF of the BOL the receiver signed.')} />}
      {docs.length === 0 ? <AppText tone="caption">{t('No documents for this load yet.')}</AppText>
        : <View style={{ marginHorizontal: -4 }}>{docs.map(doc => <ListRow key={doc.id} icon="document-text-outline" title={doc.document_type === 'carrier_bol' ? t('Signed BOL') : doc.document_type === 'vehicle_release' ? t('Release form') : doc.label}
          subtitle={[doc.filename, doc.size_kb ? `${doc.size_kb} KB` : null].filter(Boolean).join(' · ')} disabled={Boolean(opening) || session?.demo || !online}
          onPress={() => void open(doc)} right={opening === doc.id ? <AppText tone="caption">{t('Opening…')}</AppText> : undefined} />)}</View>}
      {bol.canUpload && <>
        <AppText tone="label">{bol.buttonLabel}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
          <Button compact secondary icon="camera-outline" title={t('Take photo')} disabled={upload.pending} busy={upload.pending} onPress={() => void add('camera')} style={{ flexGrow: 1 }} />
          {Platform.OS !== 'web' && <Button compact variant="ghost" icon="images-outline" title={t('Choose photo')} disabled={upload.pending} onPress={() => void add('library')} style={{ flexGrow: 1 }} />}
          <Button compact variant="ghost" icon="document-attach-outline" title={t('Choose file')} disabled={upload.pending} onPress={() => void add('file')} style={{ flexGrow: 1 }} />
        </View>
        <AppText tone="caption">{t('Photo or PDF of the BOL signed by the receiver, up to 10 MB. Central Fleet keeps it; the customer does not see it.')}</AppText>
      </>}
      {problem && <Notice error message={problem} />}
      {upload.error && <Notice error message={upload.error} />}
      {upload.message && <Notice tone={upload.demo ? 'info' : 'success'} message={upload.message} />}
    </Card>
  </>;
}
