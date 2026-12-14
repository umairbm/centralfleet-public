import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ListRow, Notice, SectionHeader, Segmented, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../auth/provider';
import { appendFile, pickFile } from '../carrier/pick-file';
import { openFile } from '../loads/documents';
import { customerDocumentPath, documentTypeLabel, moneyCad, type CustomerOrder, type OrderDocument } from '../../api/customer';
import { formatDateTime, formatDay } from '../../lib/format';
import { useCustomerWrite, useOrderDocuments, useOrderInvoice } from './queries';
import {
  activityActor, orderFileProblem, orderPricing, orderReleaseNeeded, ORDER_FILE_TYPES, ORDER_UPLOAD_TYPES, type ActivityEvent, type OrderUploadType,
} from './order-extras';

import { t } from '../../i18n';

function Line({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'warning' }) {
  return <View style={[styles.row, { justifyContent: 'space-between', gap: 12 }]}>
    <AppText tone="muted" style={{ flex: 1 }}>{label}</AppText>
    <AppText style={{ fontWeight: '600', color: tone === 'success' ? colors.success : tone === 'warning' ? colors.amber : colors.ink }}>{value}</AppText>
  </View>;
}

/** The web's "Pricing" block: transport, taxes, total, credit, balance due and the invoice, once there is one. */
export function OrderPricingCard({ order }: { order: CustomerOrder }) {
  const invoice = useOrderInvoice(order.id);
  if (order.customer_price == null && !invoice.data) return null;
  const p = orderPricing(order.customer_price, invoice.data ?? null);
  return <>
    <SectionHeader title={t('Pricing')} />
    <Card style={{ gap: 8 }}>
      <Line label={t('Transport')} value={moneyCad(p.transport)} />
      <Line label={p.tax.label} value={p.tax.amount != null ? moneyCad(p.tax.amount) : '—'} />
      <Line label={t('Total')} value={moneyCad(p.total)} />
      {p.credit > 0 && <Line label={t('Credit applied')} value={`−${moneyCad(p.credit)}`} tone="success" />}
      {p.balanceDue != null && <Line label={t('Balance due')} value={moneyCad(p.balanceDue)} tone="warning" />}
      <Line label={t('Invoice status')} value={invoice.isPending ? '…' : p.status} />
      <Line label={t('Invoice number')} value={p.invoiceId ?? '—'} />
      {invoice.isError && <AppText tone="caption">{t('The invoice could not be loaded. Pull down to try again.')}</AppText>}
      {p.invoiceId && <Button compact variant="ghost" icon="receipt-outline" title={t('View invoice')}
        onPress={() => router.push({ pathname: '/(workspace)/invoices/[id]', params: { id: p.invoiceId! } })} />}
    </Card>
  </>;
}

type Upload = { documentType: OrderUploadType };
/**
 * The web's order documents tab: every document, the release form request until pickup (or the
 * dealership's "not required"), and an upload of a release form or another document. PDF, JPG or PNG, 10 MB.
 */
export function OrderDocumentsSection({ order }: { order: CustomerOrder }) {
  const { api, session } = useAuth(); const docs = useOrderDocuments(order.id);
  const [problem, setProblem] = useState<string | null>(null); const [opening, setOpening] = useState<number | null>(null);
  const [nextType, setNextType] = useState<OrderUploadType>('other');
  const upload = useCustomerWrite<Upload, unknown>({
    invalidate: [['order-docs', order.id], ['order', order.id], ['order-activity', order.id]],
    run: async (client, { documentType }) => {
      const picked = await pickFile(ORDER_FILE_TYPES);
      if (!picked) return null;
      const bad = orderFileProblem(picked);
      if (bad) throw new Error(bad);
      const data = new FormData(); data.append('document_type', documentType);
      appendFile(data, 'file', picked);
      return client.upload(`/api/portal/orders/${encodeURIComponent(order.id)}/documents`, data, t('A document is already uploading.'));
    },
    success: (output, input) => output === null ? null : input.documentType === 'vehicle_release' ? t('Release form uploaded.') : t('Document uploaded.'),
  });
  async function open(doc: OrderDocument) {
    if (session?.demo) { setProblem(t('Demo preview: documents open when you sign in.')); return; }
    if (!api || opening !== null) return;
    setProblem(null); setOpening(doc.id);
    try { await openFile(api, customerDocumentPath(doc.file_url), { filename: doc.filename, label: documentTypeLabel(doc.document_type) }); }
    catch (e) { setProblem(errorMessage(e)); } finally { setOpening(null); }
  }

  if (docs.isPending) return <><SectionHeader title={t('Documents')} /><CardSkeleton /></>;
  if (docs.isError || !docs.data) return <><SectionHeader title={t('Documents')} /><Notice error message={errorMessage(docs.error)}>
    <Button compact variant="ghost" title={t('Try again')} onPress={() => void docs.refetch()} /></Notice></>;

  const documents = docs.data.documents ?? [];
  const hasRelease = documents.some(doc => doc.document_type === 'vehicle_release');
  const releaseNeeded = orderReleaseNeeded(order.status) && !hasRelease;
  const closed = order.status === 'cancelled';
  return <>
    <SectionHeader title={t('Documents')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {documents.length === 0 ? <AppText tone="muted" style={{ padding: 10 }}>{t('The bill of lading and inspection report appear here once available.')}</AppText>
        : documents.map(doc => <ListRow key={doc.id} icon="document-text-outline" title={documentTypeLabel(doc.document_type)}
          subtitle={opening === doc.id ? t('Opening…') : `${doc.filename} · ${formatDay(doc.uploaded_at)}`} disabled={opening !== null} onPress={() => void open(doc)} />)}
    </Card>
    {releaseNeeded && (docs.data.release_not_required
      ? <Notice tone="neutral" title={t('Release form')} message={t('Not required for this vehicle. The dealership confirmed none is needed.')} />
      : <Notice tone="warning" title={t('Release form')} message={t('We need this before the vehicle can be collected. PDF, JPG or PNG.')}>
        <Button compact icon="attach-outline" title={t('Upload release form')} busy={upload.pending && nextType === 'vehicle_release'} disabled={upload.pending || closed}
          onPress={() => { setProblem(null); setNextType('vehicle_release'); void upload.submit({ documentType: 'vehicle_release' }); }} />
      </Notice>)}
    {!closed && <>
      <Segmented<OrderUploadType> label={t('Type of the next upload')} value={nextType} onChange={setNextType} disabled={upload.pending}
        options={ORDER_UPLOAD_TYPES.map(item => ({ ...item }))} />
      <Button title={t('Upload a document')} icon="cloud-upload-outline" secondary busy={upload.pending} disabled={upload.pending}
        onPress={() => { setProblem(null); void upload.submit({ documentType: nextType }); }} />
      <AppText tone="caption">{t('PDF, JPG or PNG, up to 10 MB. A new release form replaces the previous one.')}</AppText>
    </>}
    {problem && <Notice error message={problem} />}
    {upload.error && <Notice error message={upload.error} />}
    {upload.message && <Notice tone={upload.demo ? 'info' : 'success'} message={upload.message} />}
  </>;
}

/** "Activity": what happened, newest first. Loaded only when opened, like the web's Activity tab. */
export function ActivitySection({ query, open, onOpen }: {
  query: { isPending: boolean; isError: boolean; data?: ActivityEvent[]; error: unknown; refetch(): unknown; fetchStatus: string }; open: boolean; onOpen(): void;
}) {
  if (!open) return <><SectionHeader title={t('Activity')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}><ListRow icon="time-outline" title={t('Show activity')} subtitle={t('Everything that happened, newest first')} onPress={onOpen} /></Card></>;
  return <>
    <SectionHeader title={t('Activity')} />
    {query.isPending ? <CardSkeleton /> : query.isError || !query.data ? <Notice error message={errorMessage(query.error)}>
      <Button compact variant="ghost" title={t('Try again')} onPress={() => void query.refetch()} /></Notice>
      : <Card style={{ gap: 0 }}>
        {query.data.length === 0 ? <AppText tone="muted">{t('No activity recorded yet.')}</AppText>
          : query.data.map((event, index) => <View key={event.id} style={[{ flexDirection: 'row', gap: 10, paddingVertical: 10 }, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand, marginTop: 7 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText>{event.description}</AppText>
              <AppText tone="caption">{activityActor(event.actor_type)} · {formatDateTime(event.created_at)}</AppText>
            </View>
          </View>)}
      </Card>}
  </>;
}

