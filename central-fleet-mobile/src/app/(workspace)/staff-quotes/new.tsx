import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, IconButton, ListRow, Notice, SectionHeader, TextField, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { capturePhoto } from '../../../features/loads/capture-photo';
import { DateField } from '../../../components/date-field';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useCustomerLocations, useCustomerPick, useStaffMe, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import { QuoteStopFields, QuoteVehicleFields } from '../../../features/staff/quote-forms';
import { appendFile, fileSize, pickFile, type PickedFile } from '../../../features/carrier/pick-file';
import {
  applyReleaseRead, cleanVin, emptyNewQuote, emptyQuoteVehicle, MAX_NEW_QUOTE_FILES, MAX_QUOTE_VEHICLES, newQuoteBody, newQuoteProblems, QUOTE_FILE_TYPES, QUOTES_MANAGE,
  quoteAttachmentsPath, quotesPath, READ_RELEASE_PATH, releaseVinNote, RELEASE_MAX_BYTES, RELEASE_TYPES,
  type NewQuoteForm, type NewQuoteResult, type QuoteStopDraft, type QuoteVehicleDraft, type ReleaseRead, type StaffCustomerPick,
} from '../../../api/staff-quotes';
import { localToday } from '../../../lib/format';

import { t, tn } from '../../../i18n';
type Created = NewQuoteResult & { releaseFailed: number; filesFailed: number };
type ReadState = { reading: boolean; note: { text: string; warn: boolean } | null };
const photoFile = (uri: string, prefix: string): PickedFile => ({ uri, name: `${prefix}-${Date.now()}.jpg`, mimeType: 'image/jpeg', size: null });
async function addToForm(data: FormData, file: PickedFile) {
  if (Platform.OS === 'web' && !file.file) data.append('file', await (await fetch(file.uri)).blob(), file.name); else appendFile(data, 'file', file);
}

/**
 * New quote for a customer (web: "New quote" on /admin/quotes): customer, pickup and delivery, ready date, one or more
 * cars with VIN and release form, and an optional staff note. The server prices it at once when the lane has a ready
 * price (and sends it to the customer), otherwise it goes to sourcing. A release form (file or photo) is read by the server
 * as soon as it is attached: the VIN and pickup fill in where still empty. Release forms and other files upload after
 * the quote exists; a failed upload is reported, never retried as a new quote.
 */
export default function NewQuote() {
  const me = useStaffMe(); const { session, api } = useAuth();
  const permissions = me.data?.permissions ?? [];
  const [form, setForm] = useState<NewQuoteForm>(emptyNewQuote);
  const [customer, setCustomer] = useState<StaffCustomerPick | null>(null);
  const [search, setSearch] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const customers = useCustomerPick(q, !customer && q.length >= 2);
  const locations = useCustomerLocations(customer?.id ?? '');
  const [releases, setReleases] = useState<Record<string, PickedFile>>({});
  const releasesRef = useRef(releases);
  const formRef = useRef<NewQuoteForm | null>(null);
  const readQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [reads, setReads] = useState<Record<string, ReadState>>({});
  const [pickupOffer, setPickupOffer] = useState<QuoteStopDraft | null>(null);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [problems, setProblems] = useState<string[]>([]); const [pickProblem, setPickProblem] = useState<string | null>(null);
  const today = localToday();

  const create = useStaffWrite<{ form: NewQuoteForm; releases: Record<string, PickedFile>; files: PickedFile[] }, Created>({
    run: async (api, input) => {
      const created = await api.write<NewQuoteResult>('POST', quotesPath, newQuoteBody(input.form));
      let releaseFailed = 0;
      for (const vehicle of input.form.vehicles) {
        const file = vehicle.release === 'attach' ? input.releases[vehicle.key] : undefined;
        if (!file) continue;
        const data = new FormData(); data.append('document_type', 'vehicle_release'); data.append('vehicle_vin', cleanVin(vehicle.vin));
        try { await addToForm(data, file); await api.upload(quoteAttachmentsPath(created.inquiry.id), data, t('The release form is already uploading.')); } catch { releaseFailed++; }
      }
      let filesFailed = 0;
      for (const file of input.files) {
        const data = new FormData(); data.append('document_type', 'other');
        try { await addToForm(data, file); await api.upload(quoteAttachmentsPath(created.inquiry.id), data, t('A file is already uploading.')); } catch { filesFailed++; }
      }
      return { ...created, releaseFailed, filesFailed };
    },
    success: out => out?.customer_approval_required ? t('Quote {0} priced and sent to the customer for approval.', [out.inquiry.id])
      : t('Quote {0} created and sent to sourcing.', [out?.inquiry.id ?? '']),
  });
  const [result, setResult] = useState<Created | null>(null);
  const done = result?.inquiry?.id ?? null;
  const busy = create.pending; const editable = !busy && !done && !create.message;
  const allowed = permissions.includes(QUOTES_MANAGE);
  const canSearch = permissions.includes('customers.view');

  const setStop = (side: 'pickup' | 'delivery', patch: Partial<QuoteStopDraft>) => setForm(f => ({ ...f, [side]: { ...f[side], ...patch } }));
  const setVehicle = (key: string, patch: Partial<QuoteVehicleDraft>) => setForm(f => ({ ...f, vehicles: f.vehicles.map(v => v.key === key ? { ...v, ...patch } : v) }));
  // Read back when a release form's answer arrives (the file may have changed meanwhile).
  useEffect(() => { releasesRef.current = releases; formRef.current = form; });
  async function pickRelease(key: string, camera: boolean) {
    setPickProblem(null);
    try {
      const picked = camera ? await capturePhoto(true).then(uri => uri ? photoFile(uri, 'release') : null) : await pickFile(RELEASE_TYPES);
      if (!picked) return;
      if (picked.size != null && picked.size > RELEASE_MAX_BYTES) throw new Error(t('The release form must be 10 MB or smaller.'));
      setReleases(current => ({ ...current, [key]: picked })); setVehicle(key, { release: 'attach', releaseName: picked.name });
      void readRelease(key, picked);
    } catch (error) { setPickProblem(errorMessage(error)); }
  }
  /** The server reads the release (saves nothing); its VIN and pickup fill in where still empty. Dropped if the file changed meanwhile. */
  async function readRelease(key: string, file: PickedFile) {
    const set = (state: ReadState) => setReads(current => ({ ...current, [key]: state }));
    if (session?.demo || !api) { set({ reading: false, note: { text: t('Demo preview: reading the release form works when you sign in.'), warn: false } }); return; }
    set({ reading: true, note: null });
    let state: ReadState;
    try {
      const data = new FormData(); await addToForm(data, file);
      // One read at a time (two cars attached quickly would otherwise clash).
      const run = readQueue.current.then(() => api.upload<{ read: ReleaseRead }>(READ_RELEASE_PATH, data, t('A release form is already being read.')));
      readQueue.current = run.catch(() => undefined);
      const out = await run;
      if (releasesRef.current[key] !== file || !formRef.current) return;
      const applied = applyReleaseRead(formRef.current, key, out.read);
      setForm(applied.form); setPickupOffer(applied.pickupOffer);
      const check = releaseVinNote(out.read);
      state = { reading: false, note: check ? { text: check, warn: true } : { text: t('Read from the release form: the VIN and pickup were filled in where empty. Check them.'), warn: false } };
    } catch (error) {
      if (releasesRef.current[key] !== file) return;
      state = { reading: false, note: { text: t('The release form could not be read ({0}). Enter the details yourself; the file is still attached.', [errorMessage(error)]), warn: true } };
    }
    set(state);
  }
  /** One release that lists every car: the same file for each (only the car it was read for got its VIN from it). */
  function giveToAll(key: string) {
    const file = releases[key]; if (!file) return;
    setReleases(current => Object.fromEntries(form.vehicles.map(v => [v.key, current[v.key] && v.key !== key && v.release === 'attach' ? current[v.key] : file])));
    setForm(f => ({ ...f, vehicles: f.vehicles.map(v => v.release === 'attach' && v.key !== key ? v : { ...v, release: 'attach', releaseName: file.name }) }));
  }
  async function addFile(camera: boolean) {
    setPickProblem(null);
    try {
      const picked = camera ? await capturePhoto(true).then(uri => uri ? photoFile(uri, 'photo') : null) : await pickFile(QUOTE_FILE_TYPES);
      if (!picked) return;
      if (picked.size != null && picked.size > RELEASE_MAX_BYTES) throw new Error(t('The file must be 10 MB or smaller.'));
      setFiles(current => [...current, picked].slice(0, MAX_NEW_QUOTE_FILES));
    } catch (error) { setPickProblem(errorMessage(error)); }
  }
  async function submit() {
    create.reset();
    const found = newQuoteProblems(form, today); setProblems(found);
    if (found.length) return;
    const out = await create.submit({ form, releases, files });
    if (out?.inquiry?.id) setResult(out);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('New quote') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && <Notice tone="warning" message={t('Creating quotes needs the "Manage quotes" permission.')} />}
      {session?.demo && <Notice tone="info" message={t('Demo preview: nothing is sent.')} />}

      <SectionHeader title={t('Customer')} />
      <Card style={{ gap: 10 }}>
        {customer ? <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <AppText tone="subheading">{customer.company_name}</AppText>
            {(customer.contact_name || customer.contact_email) && <AppText tone="caption">{[customer.contact_name, customer.contact_email].filter(Boolean).join(' · ')}</AppText>}
          </View>
          {editable && <Button compact variant="ghost" title={t('Change')} onPress={() => { setCustomer(null); setForm(f => ({ ...f, customerId: '' })); }} />}
        </View> : !canSearch ? <AppText tone="muted">{t('Choosing a customer needs the "View customers" permission. Create this quote on the web admin.')}</AppText> : <>
          <TextField label={t('Search customers')} value={search} onChangeText={setSearch} placeholder={t('Company, contact or email')} autoCorrect={false} editable={editable} />
          {q.length < 2 ? <AppText tone="caption">{t('Type at least 2 letters.')}</AppText>
            : customers.isPending ? <CardSkeleton />
              : customers.isError ? <Notice error message={errorMessage(customers.error)} />
                : (customers.data?.customers.length ?? 0) === 0 ? <AppText tone="muted">{t('No customer matches “{0}”.', [q])}</AppText>
                  : customers.data!.customers.map(c => <ListRow key={c.id} icon="business-outline" title={c.company_name} subtitle={[c.contact_name, c.contact_email].filter(Boolean).join(' · ') || undefined}
                    onPress={() => { setCustomer(c); setForm(f => ({ ...f, customerId: c.id })); setSearch(''); }} />)}
        </>}
      </Card>

      <SectionHeader title={t('Lane')} />
      <QuoteStopFields title={t('Pickup')} stop={form.pickup} onChange={patch => setStop('pickup', patch)} locations={locations.data?.locations} disabled={!editable} />
      <QuoteStopFields title={t('Delivery')} stop={form.delivery} onChange={patch => setStop('delivery', patch)} locations={locations.data?.locations} disabled={!editable} />
      <Card style={{ gap: 8 }}>
        <DateField label={t('Ready for pickup (optional)')} value={form.date} minimumDate={today} disabled={!editable} onChange={date => setForm(f => ({ ...f, date }))} />
        {form.date !== '' && editable && <Button compact variant="ghost" title={t('Clear date')} onPress={() => setForm(f => ({ ...f, date: '' }))} />}
      </Card>

      <SectionHeader title={tn(form.vehicles.length, '{0} vehicle', '{0} vehicles')} />
      {form.vehicles.map((vehicle, index) => <QuoteVehicleFields key={vehicle.key} title={t('Vehicle {0}', [index + 1])} vehicle={vehicle} disabled={!editable}
        onChange={patch => setVehicle(vehicle.key, patch)}
        onRemove={form.vehicles.length > 1 ? () => setForm(f => ({ ...f, vehicles: f.vehicles.filter(v => v.key !== vehicle.key) })) : undefined}
        release={{
          onPick: () => void pickRelease(vehicle.key, false), onPhoto: Platform.OS === 'web' ? undefined : () => void pickRelease(vehicle.key, true),
          reading: reads[vehicle.key]?.reading, busy: reads[vehicle.key]?.reading, note: reads[vehicle.key]?.note ?? null,
          onUseForAll: form.vehicles.length > 1 && vehicle.release === 'attach' && releases[vehicle.key] ? () => giveToAll(vehicle.key) : undefined,
        }} />)}
      {pickupOffer && editable && <Notice tone="info" message={t('The release form gives a different pickup: {0}', [pickupOffer.address])}>
        <View style={[styles.row, { gap: 8 }]}>
          <Button compact secondary title={t('Use it')} onPress={() => { setForm(f => ({ ...f, pickup: { ...pickupOffer, province: pickupOffer.province || f.pickup.province } })); setPickupOffer(null); }} />
          <Button compact variant="ghost" title={t('Keep mine')} onPress={() => setPickupOffer(null)} />
        </View>
      </Notice>}
      {pickProblem && <Notice error message={pickProblem} />}
      {editable && form.vehicles.length < MAX_QUOTE_VEHICLES && <Button secondary icon="add" title={t('Add another vehicle')} onPress={() => setForm(f => ({ ...f, vehicles: [...f.vehicles, emptyQuoteVehicle()] }))} />}

      <SectionHeader title={t('Other files (optional)')} />
      <Card style={{ gap: 8 }} testID="new-quote-files">
        <AppText tone="caption">{t('Photos of the car, a bill of sale or anything else for the team. They are added to the quote once it is created.')}</AppText>
        {files.map((file, index) => <View key={file.uri + index} style={[styles.row, { gap: 8, alignItems: 'center' }]}>
          <AppText style={{ flex: 1 }} numberOfLines={1}>{[file.name, fileSize(file.size)].filter(Boolean).join(' · ')}</AppText>
          {editable && <IconButton icon="close-circle" label={t('Remove {0}', [file.name])} color={colors.danger} onPress={() => setFiles(current => current.filter((_, i) => i !== index))} />}
        </View>)}
        {editable && files.length < MAX_NEW_QUOTE_FILES && <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
          <Button compact secondary icon="attach" title={t('Add a file')} onPress={() => void addFile(false)} />
          {Platform.OS !== 'web' && <Button compact secondary icon="camera-outline" title={t('Take a photo')} onPress={() => void addFile(true)} />}
        </View>}
      </Card>

      <Card style={{ gap: 8 }}>
        <TextField label={t('Staff note (optional)')} value={form.note} onChangeText={note => setForm(f => ({ ...f, note }))} multiline maxLength={2000} editable={editable}
          hint={t('Pinned on the quote for the team. The customer does not see it.')} style={{ minHeight: 70 }} />
      </Card>

      {problems.length > 0 && <Notice error title={t('Check these first')} message={problems.join('\n')} />}
      <WriteOutcome write={create} onRefresh={() => undefined} />
      {result && result.releaseFailed > 0 && <Notice tone="warning" message={tn(result.releaseFailed,
        'The quote was created, but {0} release form did not upload. Add it from the quote page.', 'The quote was created, but {0} release forms did not upload. Add them from the quote page.')} />}
      {result && result.filesFailed > 0 && <Notice tone="warning" message={tn(result.filesFailed,
        'The quote was created, but {0} file did not upload. Add it from the quote page.', 'The quote was created, but {0} files did not upload. Add them from the quote page.')} />}
      {!done && !create.message && <Button title={t('Create quote')} icon="checkmark" busy={busy} disabled={!allowed || busy} onPress={() => void submit()} />}
      {done && <Button title={t('Open the quote')} icon="arrow-forward" onPress={() => router.replace({ pathname: '/(workspace)/staff-quotes/[id]', params: { id: done } })} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
