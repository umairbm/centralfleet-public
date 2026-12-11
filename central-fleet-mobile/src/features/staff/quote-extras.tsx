import { useState } from 'react';
import { Platform, View } from 'react-native';
import { AppText, Button, Card, ConfirmDialog, Notice, Pill, SectionHeader, TextField, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import { openFile } from '../loads/documents';
import { appendFile, fileSize, pickFile, type PickedFile } from '../carrier/pick-file';
import { useQuoteAttachments, useQuoteNotes, useStaffWrite } from './queries';
import { WriteOutcome } from './order-actions';
import {
  NOTE_MAX, quoteAttachmentFilePath, quoteAttachmentPath, quoteAttachmentsPath, quoteNotesPath, RELEASE_MAX_BYTES, RELEASE_TYPES, visibleNotes,
  type QuoteAttachment, type QuoteDetail,
} from '../../api/staff-quotes';
import { formatDateTime } from '../../lib/format';

import { t, tc } from '../../i18n';
const SHOWN_NOTES = 5;
const FILE_TYPES = [...RELEASE_TYPES, 'image/webp'];
type Upload = { file: PickedFile; vin: string | null };

/** The quote's notes (web: Notes panel): newest first, the customer's own notes marked, and a box to add one. */
export function QuoteNotes({ quote, manage }: { quote: QuoteDetail; manage: boolean }) {
  const notes = useQuoteNotes(quote.id);
  const [text, setText] = useState(''); const [all, setAll] = useState(false); const [problem, setProblem] = useState<string | null>(null);
  const add = useStaffWrite<string>({ run: (api, content) => api.write('POST', quoteNotesPath(quote.id), { content }), success: t('Note added.') });
  const list = visibleNotes(notes.data?.notes ?? []);
  const shown = all ? list : list.slice(0, SHOWN_NOTES);

  async function save() {
    setProblem(null); add.reset();
    const content = text.trim();
    if (!content) { setProblem(t('Write the note first.')); return; }
    if (content.length > NOTE_MAX) { setProblem(t('Keep it under 2000 characters.')); return; }
    if (await add.submit(content) !== undefined) setText('');
  }

  return <>
    <SectionHeader title={t('Notes')} />
    <Card style={{ gap: 12 }} testID="quote-notes">
      {notes.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {notes.isError && <Notice error message={errorMessage(notes.error)} />}
      {!notes.isPending && list.length === 0 && <AppText tone="muted">{t('No notes on this quote yet.')}</AppText>}
      {shown.map(note => <View key={note.id} style={{ gap: 2 }}>
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          <AppText style={{ fontWeight: '600' }}>{note.author}</AppText>
          {note.pinned && <Pill label={t('Pinned')} icon="pin" />}
        </View>
        <AppText selectable>{note.content}</AppText>
        <AppText tone="caption">{formatDateTime(note.created_at)}</AppText>
      </View>)}
      {list.length > SHOWN_NOTES && <Button compact variant="ghost" title={all ? t('Show fewer') : t('Show all {0} notes', [list.length])} onPress={() => setAll(v => !v)} />}
      {manage && <View style={{ gap: 8 }}>
        <TextField label={t('Add a note')} value={text} onChangeText={setText} multiline maxLength={NOTE_MAX} editable={!add.pending} style={{ minHeight: 60 }}
          hint={t('For the team. The customer does not see it.')} />
        {problem && <Notice error message={problem} />}
        <WriteOutcome write={add} onRefresh={() => void notes.refetch()} />
        <Button compact secondary title={t('Save note')} icon="create-outline" busy={add.pending} disabled={add.pending} onPress={() => void save()} />
      </View>}
    </Card>
  </>;
}

/**
 * The quote's files (web: Attachments): release forms per car and other files. Open with the staff sign-in, add a release
 * form for one car or any other file, delete a file. Orders made from the quote keep their own copies.
 */
export function QuoteFiles({ quote, manage }: { quote: QuoteDetail; manage: boolean }) {
  const { session, api } = useAuth();
  const files = useQuoteAttachments(quote.id);
  const [problem, setProblem] = useState<string | null>(null); const [opening, setOpening] = useState<string | null>(null);
  const [vin, setVin] = useState<string | null>(null); const [removing, setRemoving] = useState<QuoteAttachment | null>(null);
  const vins = quote.vehicles.filter(v => v.vin && !/^0+$/.test(v.vin));
  const upload = useStaffWrite<Upload>({
    run: async (client, input) => {
      const form = new FormData();
      if (input.vin) { form.append('document_type', 'vehicle_release'); form.append('vehicle_vin', input.vin); } else form.append('document_type', 'other');
      if (Platform.OS === 'web' && !input.file.file) form.append('file', await (await fetch(input.file.uri)).blob(), input.file.name); else appendFile(form, 'file', input.file);
      return client.upload(quoteAttachmentsPath(quote.id), form, t('A document is already uploading.'));
    },
    success: (_, input) => input.vin ? t('Release form added for VIN {0}.', [input.vin]) : t('File added to the quote.'),
  });
  const remove = useStaffWrite<QuoteAttachment>({ run: (client, file) => client.write('DELETE', quoteAttachmentPath(quote.id, file.id)), success: t('File deleted.') });
  const label = (file: QuoteAttachment) => file.document_type === 'vehicle_release' ? (file.vehicle_vin ? t('Release · {0}', [file.vehicle_vin]) : t('Release form')) : t('File');

  async function open(file: QuoteAttachment) {
    if (session?.demo || !api) { setProblem(t('Opening files is available with a real account.')); return; }
    setOpening(file.id); setProblem(null);
    try { await openFile(api, quoteAttachmentFilePath(quote.id, file.id), { filename: file.file_name, label: label(file) }); }
    catch (error) { setProblem(errorMessage(error)); } finally { setOpening(null); }
  }
  async function add() {
    setProblem(null); upload.reset(); remove.reset();
    try {
      const picked = await pickFile(vin ? RELEASE_TYPES : FILE_TYPES); if (!picked) return;
      if (picked.size != null && picked.size > RELEASE_MAX_BYTES) throw new Error(t('The file must be 10 MB or smaller.'));
      await upload.submit({ file: picked, vin });
    } catch (error) { setProblem(errorMessage(error)); }
  }
  async function confirmRemove() { if (removing && await remove.submit(removing) !== undefined) setRemoving(null); }

  const list = files.data?.attachments ?? [];
  return <>
    <SectionHeader title={t('Files')} />
    <Card style={{ gap: 12 }} testID="quote-files">
      {files.isPending && <AppText tone="muted">{t('Loading…')}</AppText>}
      {files.isError && <Notice error message={errorMessage(files.error)} />}
      {!files.isPending && list.length === 0 && <AppText tone="muted">{t('No files on this quote yet.')}</AppText>}
      {list.map(file => <View key={file.id} style={{ gap: 4 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <AppText style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>{file.file_name}</AppText>
          <Pill label={label(file)} tone={file.document_type === 'vehicle_release' ? 'info' : 'neutral'} />
        </View>
        <AppText tone="caption">{[formatDateTime(file.created_at), fileSize(file.size)].filter(Boolean).join(' · ')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
          <Button compact variant="ghost" title={tc('action', 'Open')} icon="open-outline" busy={opening === file.id} disabled={opening != null} onPress={() => void open(file)} />
          {manage && <Button compact variant="ghost" title={t('Delete')} icon="trash-outline" disabled={remove.pending} onPress={() => { remove.reset(); setRemoving(file); }} />}
        </View>
      </View>)}
      {manage && <View style={{ gap: 8 }}>
        <AppText tone="caption">{t('Add to this quote')}</AppText>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
          <Button compact variant={vin === null ? 'primary' : 'secondary'} title={t('Other file')} onPress={() => setVin(null)} />
          {vins.map(v => <Button key={v.id} compact variant={vin === v.vin ? 'primary' : 'secondary'} title={t('Release · {0}', [[v.year, v.make, v.model].filter(Boolean).join(' ') || v.vin!])}
            onPress={() => setVin(v.vin)} />)}
        </View>
        <Button compact secondary icon="attach" title={vin ? t('Choose the release form') : t('Choose a file')} busy={upload.pending} disabled={upload.pending} onPress={() => void add()} />
      </View>}
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={upload} onRefresh={() => void files.refetch()} />
      {!removing && <WriteOutcome write={remove} onRefresh={() => void files.refetch()} />}
    </Card>
    {removing && <ConfirmDialog visible title={t('Delete this file?')} message={removing.file_name} destructive busy={remove.pending} confirmLabel={t('Delete')}
      onConfirm={() => void confirmRemove()} onCancel={() => setRemoving(null)}>
      <WriteOutcome write={{ ...remove, message: null }} onRefresh={() => { setRemoving(null); void files.refetch(); }} />
    </ConfirmDialog>}
  </>;
}
