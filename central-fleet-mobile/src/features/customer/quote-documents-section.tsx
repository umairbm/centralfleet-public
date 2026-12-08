import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, ListRow, Notice, Pill, SectionHeader, Segmented, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import { appendFile, pickFile } from '../carrier/pick-file';
import { openFile } from '../loads/documents';
import { customerDocumentPath, documentTypeLabel, type OrderDocument } from '../../api/customer';
import { formatDay } from '../../lib/format';
import { useCustomerWrite, useQuoteDocuments } from './queries';
import { OTHER_DOCUMENT_TYPES, otherDocuments, releaseRows, releaseStatus, type ReleaseRow } from './quote-documents';

import { t, tc } from '../../i18n';
const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 10 * 1024 * 1024;
type Upload = { documentType: string; vehicleVin: string | null };
type OtherType = (typeof OTHER_DOCUMENT_TYPES)[number]['value'];

/** Release form per car and other documents of a quote (the web's quote documents section). */
export function QuoteDocumentsSection({ quoteId }: { quoteId: string }) {
  const { api, session } = useAuth(); const docs = useQuoteDocuments(quoteId);
  const [problem, setProblem] = useState<string | null>(null); const [opening, setOpening] = useState<number | null>(null);
  const [removing, setRemoving] = useState<OrderDocument | null>(null); const [nextType, setNextType] = useState<OtherType>('other');
  const upload = useCustomerWrite<Upload, unknown>({
    invalidate: [['quote-docs', quoteId]],
    run: async (client, { documentType, vehicleVin }) => {
      const picked = await pickFile(FILE_TYPES);
      if (!picked) return null;
      if (picked.size != null && picked.size > MAX_BYTES) throw new Error(t('The file must be 10 MB or smaller.'));
      const data = new FormData(); data.append('document_type', documentType);
      if (vehicleVin) data.append('vehicle_vin', vehicleVin);
      appendFile(data, 'file', picked);
      return client.upload(`/api/portal/quotes/${encodeURIComponent(quoteId)}/documents`, data, t('A document is already uploading.'));
    },
    success: (output, input) => output === null ? null : input.documentType === 'vehicle_release' ? t('Release form uploaded.') : t('Document uploaded.'),
  });
  const remove = useCustomerWrite<number, unknown>({
    invalidate: [['quote-docs', quoteId]],
    run: (client, documentId) => client.write('DELETE', `/api/portal/quotes/${encodeURIComponent(quoteId)}/documents/${documentId}`),
    success: t('Document removed.'),
  });
  async function open(doc: OrderDocument) {
    if (session?.demo) { setProblem(t('Demo preview: documents open when you sign in.')); return; }
    if (!api || opening !== null) return;
    setProblem(null); setOpening(doc.id);
    try { await openFile(api, customerDocumentPath(doc.file_url), { filename: doc.filename, label: documentTypeLabel(doc.document_type) }); }
    catch (e) { setProblem(errorMessage(e)); } finally { setOpening(null); }
  }
  async function confirmRemove() {
    if (!removing) return;
    await remove.submit(removing.id); setRemoving(null);
  }
  const busy = upload.pending || remove.pending;

  if (docs.isPending) return <><SectionHeader title={t('Documents')} /><CardSkeleton /></>;
  if (docs.isError || !docs.data) return <><SectionHeader title={t('Documents')} /><Notice error message={errorMessage(docs.error)}>
    <Button compact variant="ghost" title={t('Try again')} onPress={() => void docs.refetch()} /></Notice></>;

  const rows = releaseRows(docs.data.vehicles ?? [], docs.data.documents);
  const others = otherDocuments(docs.data.documents);
  const releaseRow = (row: ReleaseRow) => {
    const status = releaseStatus(row); const own = row.document && !row.coversAll ? row.document : null;
    return <View key={row.key} style={{ gap: 6, paddingVertical: 8 }}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontWeight: '600' }}>{row.title}</AppText>
          {row.vin && <AppText tone="caption">{t('VIN …{0}', [row.vin.slice(-8)])}</AppText>}
        </View>
        <Pill label={status.label} tone={status.tone} />
      </View>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {row.document && <Button compact secondary title={opening === row.document.id ? t('Opening…') : tc('action', 'Open')} icon="document-text-outline" disabled={opening !== null} onPress={() => void open(row.document!)} />}
        <Button compact variant="ghost" icon="attach-outline" title={own ? t('Replace') : t('Attach release')} disabled={busy}
          onPress={() => { setProblem(null); void upload.submit({ documentType: 'vehicle_release', vehicleVin: row.vin }); }} />
        {own && <Button compact variant="ghost" icon="trash-outline" title={t('Remove')} disabled={busy} onPress={() => setRemoving(own)} />}
      </View>
    </View>;
  };

  return <>
    <SectionHeader title={t('Release forms')} />
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      <AppText tone="caption" style={{ paddingTop: 6 }}>{t('The lot may ask the driver for a release form. One per vehicle; a form that lists every VIN can be attached to each.')}</AppText>
      {rows.map(releaseRow)}
    </Card>
    <SectionHeader title={t('Other documents')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {others.length === 0 ? <AppText tone="muted" style={{ padding: 10 }}>{t('No other documents on this quote.')}</AppText>
        : others.map(doc => <ListRow key={doc.id} icon="document-text-outline" title={documentTypeLabel(doc.document_type)}
          subtitle={opening === doc.id ? t('Opening…') : `${doc.filename} · ${formatDay(doc.uploaded_at)}`} disabled={opening !== null} onPress={() => void open(doc)}
          right={<Button compact variant="ghost" icon="trash-outline" title={t('Remove')} disabled={busy} onPress={() => setRemoving(doc)} />} />)}
    </Card>
    <Segmented<OtherType> label={t('Type of document to add')} value={nextType} onChange={setNextType} options={OTHER_DOCUMENT_TYPES.map(item => ({ ...item }))} />
    <Button title={t('Add {0}', [documentTypeLabel(nextType).toLowerCase()])} icon="add-outline" secondary busy={upload.pending} disabled={busy}
      onPress={() => { setProblem(null); void upload.submit({ documentType: nextType, vehicleVin: null }); }} />
    {problem && <Notice error message={problem} />}
    {(upload.error || remove.error) && <Notice error message={(upload.error ?? remove.error)!} />}
    {(upload.message || remove.message) && <Notice tone={upload.demo || remove.demo ? 'info' : 'success'} message={(upload.message ?? remove.message)!} />}
    <ConfirmDialog visible={Boolean(removing)} destructive busy={remove.pending} title={t('Remove this document?')} confirmLabel={t('Remove')}
      message={removing ? t('{0}: {1}. Our team will no longer see it on this quote.', [documentTypeLabel(removing.document_type), removing.filename]) : ''}
      onCancel={() => setRemoving(null)} onConfirm={() => void confirmRemove()} />
  </>;
}
