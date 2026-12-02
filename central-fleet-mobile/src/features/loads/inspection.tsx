import { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import type { EvidencePhoto } from '../../api/contracts';
import { ApiError, MutationOutcomeUnknown } from '../../api/client';
import { AppText, Button, Card, Notice, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import { useLoadDetail } from './queries';
import SignaturePad from './signature-pad';
import { capturePhoto, photoForm } from './capture-photo';
import { inspectionOdometer } from './inspection-validation';

type Phase = 'pickup' | 'delivery'; type Category = EvidencePhoto['category'];
type PendingPhoto = { uri: string; uploadId: string; category: Category };
type PendingCompletion = { operationId: string; body: Record<string, unknown>; version: string };
function Check({ title, checked, onPress, disabled }: { title: string; checked: boolean; onPress(): void; disabled?: boolean }) {
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} onPress={onPress} disabled={disabled} style={[styles.row, { minHeight: 52, paddingVertical: 8 }]}><AppText style={{ fontSize: 23 }}>{checked ? '☑' : '☐'}</AppText><AppText style={{ flex: 1 }}>{title}</AppText></Pressable>;
}
export default function Inspection({ id, phase }: { id: string; phase: Phase }) {
  const { session, api } = useAuth(); const detail = useLoadDetail(id); const queryClient = useQueryClient();
  const [parked, setParked] = useState(false); const [noDamage, setNoDamage] = useState<boolean | null>(null);
  const [odometer, setOdometer] = useState(''); const [unit, setUnit] = useState<'km' | 'mi'>('km'); const [unreadable, setUnreadable] = useState(false);
  const [receiver, setReceiver] = useState(''); const [signature, setSignature] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false); const [reason, setReason] = useState(''); const [tag, setTag] = useState('');
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [needsRefresh, setNeedsRefresh] = useState(false);
  const [done, setDone] = useState(false); const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null); const [uncertain, setUncertain] = useState(false);
  const pending = useRef<PendingCompletion | null>(null); const latch = useRef(false);
  const [demoPhotos, setDemoPhotos] = useState<EvidencePhoto[]>([]); const [excluded, setExcluded] = useState<number[]>([]); const [images, setImages] = useState<Record<number, string>>({});
  const endpoint = '/api/mobile/v1/loads/' + encodeURIComponent(id);
  const evidence = useQuery({ queryKey: [session?.key, 'evidence', id], enabled: Boolean(session && !session.demo), queryFn: ({ signal }) => api!.get<{ evidence: EvidencePhoto[] }>(endpoint + '/evidence', signal) });
  const photos = (session?.demo ? demoPhotos : evidence.data?.evidence ?? []).filter(photo => photo.phase === phase);
  const load = detail.data?.order;
  const expected = phase === 'pickup' ? 'dispatched' : 'in_transit';
  const frozen = Boolean(busy) || needsRefresh || uncertain;
  const selected = photos.filter(photo => !excluded.includes(photo.id));
  async function run(label: string, job: () => Promise<void>) {
    if (latch.current) return; latch.current = true; setBusy(label); setError(null);
    try { await job(); } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) setNeedsRefresh(true);
    } finally { latch.current = false; setBusy(null); }
  }
  async function upload(photo: PendingPhoto) {
    if (!onlineManager.isOnline() && !session?.demo) throw new Error('Reconnect to save this photo. It remains selected on this screen.');
    if (session?.demo) {
      const row: EvidencePhoto = { id: parseInt(photo.uploadId.replaceAll('-', '').slice(0, 10), 16), phase, category: photo.category, upload_id: photo.uploadId, mime: 'image/jpeg', size: 0 };
      setDemoPhotos(rows => [...rows, row]); setImages(current => ({ ...current, [row.id]: photo.uri })); setPendingPhoto(null); return;
    }
    const result = await api!.upload<{ evidence: EvidencePhoto }>(endpoint + '/evidence', await photoForm(photo.uri, photo.uploadId, phase, photo.category));
    setImages(current => ({ ...current, [result.evidence.id]: photo.uri })); setPendingPhoto(null); await evidence.refetch();
  }
  function choose(category: Category, camera: boolean) {
    void run('Saving photo…', async () => {
      if (!parked) throw new Error('Confirm you are parked before capturing evidence.');
      const uri = await capturePhoto(camera); if (!uri) return;
      const photo = { uri, category, uploadId: randomUUID() }; setPendingPhoto(photo); await upload(photo);
    });
  }
  async function confirmed() {
    pending.current = null; setUncertain(false); setDone(true);
    await queryClient.invalidateQueries({ queryKey: [session?.key, 'loads'] });
    await queryClient.invalidateQueries({ queryKey: [session?.key, 'load', id] });
  }
  async function sendCompletion(command: PendingCompletion) {
    try { await api!.mutate('PATCH', endpoint + '/status', command.body, command.version); await confirmed(); }
    catch (error) {
      if (error instanceof MutationOutcomeUnknown) { setUncertain(true); throw new Error('Confirmation is uncertain. Check the saved server receipt before retrying.'); }
      pending.current = null; throw error;
    }
  }
  function submit() {
    void run('Confirming with server…', async () => {
      if (!parked || noDamage === null) throw new Error('Confirm you are parked and answer the damage question.');
      if (!load || load.status !== expected) throw new Error('Refresh this load before recording a stop.');
      if (phase === 'pickup' && !selected.some(photo => photo.category === 'dash')) throw new Error('Save a dashboard photo first.');
      if (!noDamage && !selected.some(photo => photo.category === 'damage')) throw new Error('Add at least one damage photo.');
      if (noDamage && selected.some(photo => photo.category === 'damage')) throw new Error('Exclude damage photos or change the damage answer.');
      if (phase === 'delivery' && (unavailable ? reason.trim().length < 5 : !signature || receiver.trim().length < 2)) throw new Error('Capture the receiver name/signature, or provide a receiver-unavailable reason.');
      const value = inspectionOdometer(odometer, unreadable, phase === 'pickup');
      if (session?.demo) { setDone(true); return; }
      if (!onlineManager.isOnline()) throw new Error('Reconnect before confirming. This report has not been sent.');
      const operationId = randomUUID();
      const body = { status: phase === 'pickup' ? 'in_transit' : 'delivered', operation_id: operationId, parked: true, photo_ids: selected.map(photo => photo.id),
        ...(phase === 'pickup' && load.live_tracking_enabled ? { tag_code: tag.trim() } : {}),
        [phase === 'pickup' ? 'pickup_report' : 'delivery_report']: { no_damage: noDamage, odometer: value, odometer_unit: unit, odometer_unreadable: unreadable,
          ...(phase === 'delivery' ? { received_by: unavailable ? null : receiver.trim(), signature: unavailable ? null : signature, receiver_unavailable: unavailable, unavailable_reason: unavailable ? reason.trim() : null } : {}) },
      };
      const command = { operationId, body, version: load.updated_at }; pending.current = command; await sendCompletion(command);
    });
  }
  if (done) return <ScrollView testID={'inspection-' + phase + '-complete'} contentContainerStyle={styles.page}><Card><AppText tone="heading">{session?.demo ? 'Demo report checked' : phase === 'pickup' ? 'Pickup confirmed' : 'Delivery confirmed'}</AppText><Notice message={session?.demo ? 'No load or database record was changed.' : 'The server recorded this stop. Return to the load to see its current status.'} /><Button title="Return to load" onPress={() => router.back()} /></Card></ScrollView>;
  if (detail.isError || !load) return <View style={styles.page}><Notice error message={detail.isPending ? 'Loading stop details…' : 'This load could not be refreshed. It may have been reassigned.'} /><Button title="Refresh load" secondary onPress={() => void detail.refetch()} /></View>;
  if (load.status !== expected && !uncertain) return <View style={styles.page}><Notice message="This stop is no longer awaiting confirmation. Return to the load and review its current status." /><Button title="Return to load" onPress={() => router.back()} /></View>;
  return <ScrollView testID={'inspection-' + phase + '-form'} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <AppText tone="label">{id} / {phase.toUpperCase()}</AppText><AppText tone="title">{phase === 'pickup' ? 'Record pickup' : 'Record delivery'}</AppText>
    {session?.demo && <Notice message="Demo · Reports and photos stay in this preview." />}
    <Notice message="Photos already saved on the server can be reused. Unsaved form entries and signatures are not yet restored after closing the app." />
    <Check title="I am parked and ready to record this stop" checked={parked} disabled={frozen} onPress={() => setParked(!parked)} />
    <Card><AppText tone="heading">{phase === 'pickup' ? 'Dashboard and condition' : 'Delivery condition'}</AppText>
      {phase === 'pickup' && <><Button title="Take dashboard photo" secondary disabled={frozen || !parked || Boolean(pendingPhoto)} onPress={() => choose('dash', true)} /><Button title="Choose dashboard photo" secondary disabled={frozen || !parked || Boolean(pendingPhoto)} onPress={() => choose('dash', false)} /></>}
      <AppText tone="muted">Odometer{phase === 'delivery' ? ' (optional)' : ''}</AppText><TextInput accessibilityLabel="Stop odometer" style={styles.input} value={odometer} onChangeText={setOdometer} keyboardType="number-pad" maxLength={9} editable={!frozen && !unreadable} />
      <View style={styles.row}>{(['km', 'mi'] as const).map(value => <Button key={value} title={unit === value ? '✓ ' + value : value} secondary disabled={frozen} onPress={() => setUnit(value)} />)}</View>
      <Check title="Odometer cannot be read" checked={unreadable} disabled={frozen} onPress={() => setUnreadable(!unreadable)} />
      <AppText tone="muted">Damage answer: {noDamage === null ? 'Not answered' : noDamage ? 'No damage' : 'Damage reported'}</AppText>
      <Button title="No damage" secondary disabled={frozen} onPress={() => setNoDamage(true)} /><Button title="Damage present" secondary disabled={frozen} onPress={() => setNoDamage(false)} />
      {noDamage === false && <><Button title="Take damage photo" secondary disabled={frozen || !parked || Boolean(pendingPhoto)} onPress={() => choose('damage', true)} /><Button title="Choose damage photo" secondary disabled={frozen || !parked || Boolean(pendingPhoto)} onPress={() => choose('damage', false)} /></>}
      <Button title="Choose other photo" secondary disabled={frozen || !parked || Boolean(pendingPhoto)} onPress={() => choose('other', false)} />
    </Card>
    <Card><AppText tone="heading">Saved photos: {photos.length}</AppText>
      {evidence.isError && <Notice error message="Saved photos could not be refreshed. Check the connection before confirming." />}
      {photos.map(photo => <View key={photo.id} style={{ gap: 8 }}><AppText>{photo.category} photo #{photo.id}</AppText>{images[photo.id] && <Image source={{ uri: images[photo.id] }} style={{ height: 150, borderRadius: 8 }} resizeMode="contain" />}
        <Check title="Include in this report" checked={!excluded.includes(photo.id)} disabled={frozen} onPress={() => setExcluded(ids => ids.includes(photo.id) ? ids.filter(value => value !== photo.id) : [...ids, photo.id])} />
        {!images[photo.id] && <Button title={'View photo ' + photo.id} secondary disabled={frozen} onPress={() => void run('Loading photo…', async () => { const image = await api!.get<{ image: string }>(endpoint + `/evidence/${photo.id}?thumbnail=1`); setImages(current => ({ ...current, [photo.id]: image.image })); })} />}
      </View>)}
      {pendingPhoto && <><Notice message="A selected photo is not yet confirmed saved. Check the evidence list before retrying." /><Button title="Check saved photo" secondary disabled={Boolean(busy)} onPress={() => void run('Checking photo…', async () => { const result = await evidence.refetch(); if (result.data?.evidence.some(photo => photo.upload_id === pendingPhoto.uploadId)) setPendingPhoto(null); else throw new Error('This photo is not in the saved list. You may retry the same upload.'); })} /><Button title="Retry same photo upload" secondary disabled={frozen} onPress={() => void run('Retrying photo…', () => upload(pendingPhoto))} /></>}
    </Card>
    {phase === 'pickup' && load.live_tracking_enabled && <Card><AppText tone="heading">Required tracking tag</AppText><AppText tone="muted">The server must verify the tag before pickup. This workflow cannot disable required tracking.</AppText><TextInput accessibilityLabel="Tracking tag code" style={styles.input} value={tag} onChangeText={setTag} editable={!frozen} autoCapitalize="characters" maxLength={40} /></Card>}
    {phase === 'delivery' && <Card><AppText tone="heading">Delivery receipt</AppText><Check title="Receiver unavailable to sign" checked={unavailable} disabled={frozen} onPress={() => { setUnavailable(!unavailable); setSignature(null); setReceiver(''); }} />
      {unavailable ? <TextInput accessibilityLabel="Receiver unavailable reason" style={styles.input} value={reason} onChangeText={setReason} editable={!frozen} placeholder="Explain why the receiver is unavailable" multiline maxLength={500} /> : <>
        <AppText tone="muted">Receiver name</AppText><TextInput accessibilityLabel="Receiver name" style={styles.input} value={receiver} onChangeText={setReceiver} editable={!frozen} maxLength={150} />
        <SignaturePad onChange={setSignature} disabled={frozen || !parked} />{signature && <Notice message="Signature ready to submit" />}
      </>}
    </Card>}
    {error && <Notice error message={error} />}
    {needsRefresh && <Button title="Refresh stop before retrying" secondary busy={Boolean(busy)} onPress={() => void run('Refreshing stop…', async () => { const result = await detail.refetch(); await evidence.refetch(); if (result.isSuccess) { setNeedsRefresh(false); pending.current = null; } })} />}
    {uncertain && <><Button title="Check confirmation receipt" secondary disabled={Boolean(busy)} onPress={() => void run('Checking confirmation…', async () => {
      const command = pending.current; if (!command) throw new Error('Return to the load and check its current status.');
      try { const receipt = await api!.get<{ confirmed: boolean }>(endpoint + '/completions/' + command.operationId); if (receipt.confirmed) await confirmed(); }
      catch (error) { if (error instanceof ApiError && error.status === 404) throw new Error('No confirmation receipt was found. Retry the same confirmation or review the load.'); throw error; }
    })} /><Button title="Retry same confirmation" secondary disabled={Boolean(busy)} onPress={() => void run('Retrying confirmation…', async () => { if (pending.current) await sendCompletion(pending.current); })} /></>}
    <Button title={phase === 'pickup' ? 'Confirm pickup' : 'Confirm delivery'} busy={Boolean(busy)} disabled={frozen || !parked || Boolean(pendingPhoto) || detail.isFetching || (!session?.demo && evidence.isError)} onPress={submit} />
  </ScrollView>;
}
