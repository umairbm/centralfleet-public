import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, IconButton, ListRow, Notice, Pill, SectionHeader, Segmented, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { colors, type Tone } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useCarrierDocuments, useCarrierWrite } from '../../features/carrier/queries';
import { appendFile, fileSize, pickFile, type PickedFile } from '../../features/carrier/pick-file';
import { openFile } from '../../features/loads/documents';
import { CARRIER_UPLOAD_TYPES, documentNeedsExpiry, documentTypeLabel, type CarrierDocument, type CarrierUploadType } from '../../api/carrier';
import { formatDay, localToday } from '../../lib/format';

import { t } from '../../i18n';
const statusPill: Record<string, [string, Tone]> = {
  valid: ['Valid', 'success'], expiring_soon: ['Expires soon', 'warning'], expired: ['Expired', 'danger'], replaced: ['Replaced', 'neutral'], pending_approval: ['Pending', 'info'],
};
const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

/** Company documents: insurance certificates (with expiry) and the countersigned agreement. */
export default function Documents() {
  const { session, api } = useAuth(); const documents = useCarrierDocuments();
  const [type, setType] = useState<CarrierUploadType>('insurance_cert'); const [expiry, setExpiry] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CarrierDocument | null>(null); const [opening, setOpening] = useState<number | null>(null);
  const upload = useCarrierWrite<{ type: CarrierUploadType; expiry: string; file: PickedFile }>({
    run: (client, input) => {
      const form = new FormData(); form.append('document_type', input.type);
      if (input.expiry) form.append('expiry_date', input.expiry);
      appendFile(form, 'file', input.file);
      return client.upload('/api/carriers/documents', form, t('A document is already uploading.'));
    },
    invalidate: [['documents']], success: t('Document uploaded. It replaces the previous one of the same type.'),
  });
  const remove = useCarrierWrite<number>({ run: (client, id) => client.write('DELETE', `/api/carriers/documents/${id}`), invalidate: [['documents']], success: t('Document deleted.') });
  const current = (documents.data ?? []).filter(doc => doc.status !== 'replaced');
  const attention = current.filter(doc => doc.status === 'expired' || doc.status === 'expiring_soon');

  async function choose() {
    setProblem(null);
    try { const picked = await pickFile(ACCEPTED); if (picked) setFile(picked); } catch (error) { setProblem(errorMessage(error)); }
  }
  async function send() {
    if (!file) { setProblem(t('Choose a file first.')); return; }
    if (documentNeedsExpiry(type) && !expiry) { setProblem(t('Insurance documents need their expiry date.')); return; }
    setProblem(null);
    const done = await upload.submit({ type, expiry, file });
    if (done !== undefined) { setFile(null); setExpiry(''); }
  }
  async function open(doc: CarrierDocument) {
    if (session?.demo || !api) { setProblem(t('Opening files is available with a real account.')); return; }
    setOpening(doc.id); setProblem(null);
    try { await openFile(api, `/api/carriers/documents/${doc.id}/file`, { filename: doc.filename, label: documentTypeLabel(doc.document_type) }); }
    catch (error) { setProblem(errorMessage(error)); } finally { setOpening(null); }
  }

  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={documents.isRefetching} onRefresh={() => void documents.refetch()} tintColor={colors.brand} />}>
    {session?.demo && <Notice tone="info" message={t('Demo documents · Uploads are not sent.')} />}
    {attention.length > 0 && <Notice tone="warning" title={t('Insurance needs attention')}
      message={attention.map(doc => `${documentTypeLabel(doc.document_type)} ${doc.status === 'expired' ? 'expired' : 'expires'} ${formatDay(doc.expiry_date) ?? ''}`).join(' · ') + '. Upload the renewed certificate below.'} />}
    <SectionHeader title={t('On file')} />
    {documents.isPending ? <CardSkeleton /> : documents.isError ? <Notice error message={errorMessage(documents.error)} />
      : current.length === 0 ? <Card><EmptyState icon="document-text-outline" title={t('No documents yet')} message={t('Upload your insurance certificate so Central Fleet can assign you loads.')} /></Card>
      : <Card style={{ gap: 0, paddingVertical: 6 }}>{current.map(doc => { const [label, tone] = statusPill[doc.status] ?? [doc.status, 'neutral'];
        return <ListRow key={doc.id} icon={doc.mime_type?.startsWith('image/') ? 'image-outline' : 'document-outline'} title={documentTypeLabel(doc.document_type)}
          subtitle={[doc.filename, doc.expiry_date && t('Expires {0}', [formatDay(doc.expiry_date)])].filter(Boolean).join(' · ')} disabled={opening === doc.id} onPress={() => void open(doc)}
          right={<View style={[styles.row, { gap: 2 }]}><Pill label={label} tone={tone} />
            {doc.document_type !== 'carrier_agreement' && <IconButton icon="trash-outline" label={t('Delete {0}', [documentTypeLabel(doc.document_type)])} onPress={() => setRemoving(doc)} />}</View>} />; })}
      </Card>}
    {remove.message && <Notice tone={remove.demo ? 'info' : 'success'} message={remove.message} />}
    {remove.error && <Notice error message={remove.error} />}

    <SectionHeader title={t('Upload a document')} />
    <Card style={{ gap: 14 }}>
      <Segmented<CarrierUploadType> label={t('Document type')} value={type} onChange={value => { setType(value); setProblem(null); }}
        options={CARRIER_UPLOAD_TYPES.map(value => ({ value, label: value === 'insurance_cert' ? t('Insurance') : value === 'cargo_insurance' ? t('Cargo') : t('Other') }))} />
      <AppText tone="caption">{documentNeedsExpiry(type) ? t('{0} · the expiry date is required. PDF, Word or photo, up to 15 MB.', [documentTypeLabel(type)]) : t('{0}. PDF, Word or photo, up to 15 MB.', [documentTypeLabel(type)])}</AppText>
      {documentNeedsExpiry(type) && <DateField label={t('Expiry date')} value={expiry} minimumDate={localToday()} onChange={setExpiry} />}
      {file ? <ListRow icon="attach-outline" title={file.name} subtitle={fileSize(file.size)} right={<IconButton icon="close" label={t('Remove chosen file')} onPress={() => setFile(null)} />} />
        : <Button title={t('Choose file')} icon="folder-open-outline" variant="secondary" onPress={() => void choose()} />}
      {problem && <Notice error message={problem} />}
      {upload.message && <Notice tone={upload.demo ? 'info' : 'success'} message={upload.message} />}
      {upload.error && <Notice error message={upload.error} />}
      <Button title={t('Upload document')} icon="cloud-upload-outline" busy={upload.pending} disabled={!file} onPress={() => void send()} />
    </Card>
    <ConfirmDialog visible={Boolean(removing)} destructive busy={remove.pending} title={t('Delete this document?')} confirmLabel={t('Delete')}
      message={removing ? t('{0} ({1}) will be removed from your company file.', [documentTypeLabel(removing.document_type), removing.filename]) : ''}
      onCancel={() => setRemoving(null)} onConfirm={() => { const doc = removing; if (doc) void remove.submit(doc.id).then(() => setRemoving(null)); }} />
  </ScrollView>;
}
