import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { EvidencePhoto } from '../../api/contracts';
import { ApiError, MutationOutcomeUnknown } from '../../api/client';
import { AppText, Button, Card, CardSkeleton, Checkbox, EmptyState, Notice, Pill, Segmented, StepTitle, TextField, styles } from '../../components/ui';
import { colors, radius } from '../../design/theme';
import { formatDateTime, photoCategoryLabel, place, vehicleTitle } from '../../lib/format';
import { draftStorage } from '../../storage/drafts';
import { errorMessage, useAuth } from '../auth/provider';
import { useCarrier, useIsOnline, useLoadDetail } from './queries';
import { useFeatures } from '../carrier/queries';
import SignaturePad from './signature-pad';
import { capturePhoto, photoForm } from './capture-photo';
import { inspectionOdometer, reportRequirements } from './inspection-validation';
import { isEmptyDraft, type DraftCompletion, type DraftPhoto, type InspectionDraft, type Phase } from './draft-model';

import { locale, t } from '../../i18n';
type Category = EvidencePhoto['category'];
/** The cards of the form, so a checklist line can scroll to the step that completes it and errors show where they happened. */
type Section = 'arrival' | 'odometer' | 'dash' | 'condition' | 'photos' | 'tag' | 'receipt' | 'review';
const sectionFor: Record<string, Section> = { parked: 'arrival', odometer: 'odometer', dash: 'dash', condition: 'condition', damage: 'condition', 'damage-excluded': 'photos', tag: 'tag', receipt: 'receipt' };

export default function Inspection({ id, phase }: { id: string; phase: Phase }) {
  const { session, api } = useAuth(); const detail = useLoadDetail(id); const carrier = useCarrier(); const features = useFeatures(); const queryClient = useQueryClient();
  const online = useIsOnline();
  const [parked, setParked] = useState(false); const [noDamage, setNoDamage] = useState<boolean | null>(null);
  const [odometer, setOdometer] = useState(''); const [unitChoice, setUnit] = useState<'km' | 'mi' | null>(null); const [unreadable, setUnreadable] = useState(false);
  const [receiver, setReceiver] = useState(''); const [signature, setSignature] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false); const [reason, setReason] = useState(''); const [tag, setTag] = useState('');
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [needsRefresh, setNeedsRefresh] = useState(false);
  const [done, setDone] = useState(false); const [pendingPhoto, setPendingPhoto] = useState<DraftPhoto | null>(null); const [uncertain, setUncertain] = useState(false);
  const [pendingCompletion, setPendingCompletion] = useState<DraftCompletion | null>(null);
  const [demoPhotos, setDemoPhotos] = useState<EvidencePhoto[]>([]); const [excluded, setExcluded] = useState<number[]>([]); const [images, setImages] = useState<Record<number, string>>({});
  const [draftState, setDraftState] = useState<'loading' | 'ready'>('loading'); const [restoredAt, setRestoredAt] = useState<string | null>(null); const [draftFailed, setDraftFailed] = useState(false);
  const latch = useRef(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // Where each card sits in the form (filled by onLayout, read only when a checklist line is tapped).
  const [positions] = useState(() => new Map<Section, number>());
  const [busyAt, setBusyAt] = useState<Section>('review'); const [errorAt, setErrorAt] = useState<Section>('review');
  const place_ = (section: Section) => ({ onLayout: (event: { nativeEvent: { layout: { y: number } } }) => { positions.set(section, event.nativeEvent.layout.y); } });
  const goTo = (section: Section) => scroller.current?.scrollTo({ y: Math.max(0, (positions.get(section) ?? 0) - 12), animated: true });
  const endpoint = '/api/mobile/v1/loads/' + encodeURIComponent(id);
  // Drafts are scoped to the carrier account (stable across sign-ins), never to the demo.
  const scope = session && !session.demo ? carrier.data?.id ?? null : null;
  const drafts = Boolean(scope);
  const evidence = useQuery({ queryKey: [session?.key, 'evidence', id], enabled: Boolean(session && !session.demo), queryFn: ({ signal }) => api!.get<{ evidence: EvidencePhoto[] }>(endpoint + '/evidence', signal) });
  const photos = (session?.demo ? demoPhotos : evidence.data?.evidence ?? []).filter(photo => photo.phase === phase);
  const load = detail.data?.order;
  const expected = phase === 'pickup' ? 'dispatched' : 'in_transit';
  const unit = unitChoice ?? load?.odometer_unit ?? 'km';
  const frozen = Boolean(busy) || needsRefresh || uncertain;
  const selected = photos.filter(photo => !excluded.includes(photo.id));
  // Tags at pickup follow Central Fleet's tracking switch (off today, as on the web portal).
  const trackingOn = features.live_tracking;
  const trackingRequired = phase === 'pickup' && trackingOn && Boolean(load?.live_tracking_enabled);
  const requirements = reportRequirements({ phase, parked, noDamage, categories: selected.map(photo => photo.category), odometer, unreadable, trackingRequired, tag, receiver, signature: Boolean(signature), unavailable, reason });
  const ready = requirements.every(item => item.met);
  const pickupReading = phase === 'delivery' && load?.pickup_odometer != null && unit === (load.odometer_unit ?? 'km') ? load.pickup_odometer : null;

  function snapshot(overrides: Partial<InspectionDraft> = {}): InspectionDraft | null {
    if (!scope) return null;
    return { v: 1, scope, loadId: id, phase, savedAt: new Date().toISOString(), parked, noDamage, odometer, unit: unitChoice, unreadable, receiver, signature,
      unavailable, reason, tag, excluded, pendingPhoto, pendingCompletion, ...overrides };
  }
  /** Writes immediately; used before network calls whose outcome must be recoverable after a crash. */
  async function saveNow(overrides: Partial<InspectionDraft>) {
    const draft = snapshot(overrides);
    if (draft) await draftStorage.write(draft).then(() => setDraftFailed(false), () => setDraftFailed(true));
  }

  async function run(label: string, job: () => Promise<void>, at: Section = 'review') {
    if (latch.current) return; latch.current = true; setBusy(label); setBusyAt(at); setErrorAt(at); setError(null);
    try { await job(); } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) setNeedsRefresh(true);
    } finally { latch.current = false; setBusy(null); }
  }
  async function upload(photo: DraftPhoto) {
    if (!onlineManager.isOnline() && !session?.demo) throw new Error(t('You are offline. The photo is kept on this phone; retry the upload when you reconnect.'));
    if (session?.demo) {
      const row: EvidencePhoto = { id: parseInt(photo.uploadId.replaceAll('-', '').slice(0, 10), 16), phase, category: photo.category, upload_id: photo.uploadId, mime: 'image/jpeg', size: 0 };
      setDemoPhotos(rows => [...rows, row]); setImages(current => ({ ...current, [row.id]: photo.uri })); setPendingPhoto(null); return;
    }
    const result = await api!.upload<{ evidence: EvidencePhoto }>(endpoint + '/evidence', await photoForm(photo.uri, photo.uploadId, phase, photo.category));
    setImages(current => ({ ...current, [result.evidence.id]: photo.uri })); setPendingPhoto(null); await evidence.refetch();
  }
  function choose(category: Category, camera: boolean) {
    void run(t('Saving photo…'), async () => {
      if (!parked) throw new Error(t('Confirm you are parked before capturing evidence.'));
      const uri = await capturePhoto(camera); if (!uri) return;
      const photo = { uri, category, uploadId: randomUUID() };
      setPendingPhoto(photo); await saveNow({ pendingPhoto: photo }); await upload(photo);
    }, category === 'dash' ? 'dash' : 'condition');
  }
  async function confirmed() {
    setPendingCompletion(null); setUncertain(false); setDone(true);
    if (scope) await draftStorage.remove({ scope, loadId: id, phase }).catch(() => {});
    await queryClient.invalidateQueries({ queryKey: [session?.key, 'loads'] });
    await queryClient.invalidateQueries({ queryKey: [session?.key, 'load', id] });
  }
  async function sendCompletion(command: DraftCompletion) {
    try { await api!.mutate('PATCH', endpoint + '/status', command.body, command.version); await confirmed(); }
    catch (error) {
      if (error instanceof MutationOutcomeUnknown) { setUncertain(true); throw new Error(t('Confirmation is uncertain. Check the saved server receipt before retrying.')); }
      setPendingCompletion(null); await saveNow({ pendingCompletion: null }); throw error;
    }
  }
  function checkReceipt(command: DraftCompletion | null) {
    return run(t('Checking confirmation…'), async () => {
      if (!command) throw new Error(t('Return to the load and check its current status.'));
      try {
        const receipt = await api!.get<{ confirmed: boolean }>(endpoint + '/completions/' + command.operationId);
        if (receipt.confirmed) await confirmed(); else throw new Error(t('The server has not confirmed this stop yet. Retry the same confirmation.'));
      } catch (error) { if (error instanceof ApiError && error.status === 404) throw new Error(t('No confirmation receipt was found. Retry the same confirmation or review the load.')); throw error; }
    });
  }
  function submit() {
    void run(t('Confirming with server…'), async () => {
      const missing = requirements.find(item => !item.met);
      if (missing) throw new Error(t('Before confirming: {0}.', [missing.label.toLowerCase()]));
      if (!load || load.status !== expected) throw new Error(t('Refresh this load before recording a stop.'));
      const value = inspectionOdometer(odometer, unreadable, phase === 'pickup', pickupReading);
      if (session?.demo) { setDone(true); return; }
      if (!onlineManager.isOnline()) throw new Error(t('You are offline. This report is saved on this phone and has not been sent. Confirm again when you reconnect.'));
      const operationId = randomUUID();
      const body = { status: phase === 'pickup' ? 'in_transit' : 'delivered', operation_id: operationId, parked: true, photo_ids: selected.map(photo => photo.id),
        ...(trackingRequired ? { tag_code: tag.trim() } : phase === 'pickup' && !trackingOn ? { live_tracking_enabled: false } : {}),
        [phase === 'pickup' ? 'pickup_report' : 'delivery_report']: { no_damage: noDamage, odometer: value, odometer_unit: unit, odometer_unreadable: unreadable,
          ...(phase === 'delivery' ? { received_by: unavailable ? null : receiver.trim(), signature: unavailable ? null : signature, receiver_unavailable: unavailable, unavailable_reason: unavailable ? reason.trim() : null } : {}) },
      };
      const command = { operationId, body, version: load.updated_at };
      // Persist before sending: if the app dies mid-request, the receipt can still be checked on reopen.
      setPendingCompletion(command); await saveNow({ pendingCompletion: command }); await sendCompletion(command);
    });
  }
  async function discardDraft() {
    if (scope) await draftStorage.remove({ scope, loadId: id, phase }).catch(() => {});
    setParked(false); setNoDamage(null); setOdometer(''); setUnit(null); setUnreadable(false); setReceiver(''); setSignature(null);
    setUnavailable(false); setReason(''); setTag(''); setExcluded([]); setRestoredAt(null); setError(null);
  }

  // Restore once the account scope is known.
  useEffect(() => {
    if (!scope) return;
    let active = true;
    draftStorage.read({ scope, loadId: id, phase }).then(draft => {
      if (!active) return;
      if (draft) {
        setParked(draft.parked); setNoDamage(draft.noDamage); setOdometer(draft.odometer); setUnit(draft.unit); setUnreadable(draft.unreadable);
        setReceiver(draft.receiver); setSignature(draft.signature); setUnavailable(draft.unavailable); setReason(draft.reason); setTag(draft.tag);
        setExcluded(draft.excluded); setPendingPhoto(draft.pendingPhoto); setRestoredAt(draft.savedAt);
        if (draft.pendingCompletion) {
          setPendingCompletion(draft.pendingCompletion); setUncertain(true);
          // Read-only and safe: see whether the server already recorded the confirmation sent before the restart.
          if (onlineManager.isOnline()) void checkReceipt(draft.pendingCompletion);
        }
      }
      setDraftState('ready');
    }, () => { if (active) { setDraftFailed(true); setDraftState('ready'); } });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore only when the account scope becomes available.
  }, [scope, id, phase]);

  // Back online (or reopened with signal): send the photo kept on this phone, once per reconnection. Safe to
  // repeat: the server recognises the same upload id and keeps one photo. An uncertain confirmation is only
  // looked up (read-only); sending it again stays the driver's tap.
  const autoTried = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!online) { autoTried.current.clear(); return; }
    if (session?.demo || draftState !== 'ready' || done || busy || needsRefresh) return;
    if (pendingPhoto && !autoTried.current.has('photo:' + pendingPhoto.uploadId)) {
      autoTried.current.add('photo:' + pendingPhoto.uploadId);
      void run(t('Sending the saved photo…'), () => upload(pendingPhoto), 'photos');
    } else if (uncertain && pendingCompletion && !autoTried.current.has('receipt:' + pendingCompletion.operationId)) {
      autoTried.current.add('receipt:' + pendingCompletion.operationId);
      void checkReceipt(pendingCompletion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to connectivity and to what is waiting, not to handlers.
  }, [online, draftState, done, busy, needsRefresh, pendingPhoto, uncertain, pendingCompletion]);

  // Autosave (debounced) after restore has finished, so an empty form never overwrites a saved draft.
  useEffect(() => {
    if (!scope || draftState !== 'ready' || done) return;
    const draft = snapshot();
    if (!draft) return;
    const timer = setTimeout(() => {
      (isEmptyDraft(draft) ? draftStorage.remove(draft) : draftStorage.write(draft)).then(() => setDraftFailed(false), () => setDraftFailed(true));
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot reads exactly these fields.
  }, [scope, draftState, done, parked, noDamage, odometer, unitChoice, unreadable, receiver, signature, unavailable, reason, tag, excluded, pendingPhoto, pendingCompletion]);

  // A stop that already moved on (and has no unresolved confirmation) makes its draft obsolete.
  useEffect(() => {
    if (scope && draftState === 'ready' && load && load.status !== expected && !pendingCompletion && !detail.isFetching) void draftStorage.remove({ scope, loadId: id, phase });
  }, [scope, draftState, load, expected, pendingCompletion, detail.isFetching, id, phase]);

  const title = phase === 'pickup' ? t('Record pickup') : t('Record delivery');
  if (done) return <ScrollView testID={'inspection-' + phase + '-complete'} contentContainerStyle={[styles.page, { justifyContent: 'center' }]}>
    <Card><EmptyState icon="checkmark-done-circle" title={session?.demo ? t('Demo report checked') : phase === 'pickup' ? t('Pickup confirmed') : t('Delivery confirmed')}
      message={session?.demo ? t('Everything required was filled in. No load or database record was changed.') : phase === 'pickup' ? t('The server recorded this pickup. The load is now in transit.') : t('The server recorded this delivery. Thank you for a safe trip.')}
      action={<Button title={t('Return to load')} icon="arrow-back" onPress={() => router.back()} style={{ alignSelf: 'stretch', marginTop: 8 }} />} /></Card>
  </ScrollView>;
  if (!load) return <View style={styles.page}>{detail.isError
    ? <><Notice error message={t('This load could not be refreshed. It may have been reassigned, or you may be offline.')} /><Button title={t('Refresh load')} secondary icon="refresh" onPress={() => void detail.refetch()} /></>
    : <><CardSkeleton /><CardSkeleton /></>}</View>;
  if (load.status !== expected && !uncertain) return <View style={styles.page}><Card><EmptyState icon="flag-outline" title={t('This stop is already recorded')}
    message={t('This stop is no longer awaiting confirmation. Return to the load to review its current status.')} action={<Button title={t('Return to load')} icon="arrow-back" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />} /></Card></View>;

  const photoLocked = frozen || !parked || Boolean(pendingPhoto);
  const photoButtons = (category: Category, label: string) => <View style={[styles.row, { flexWrap: 'wrap' }]}>
    <Button compact icon="camera-outline" title={t('Take {0} photo', [label])} secondary disabled={photoLocked} onPress={() => choose(category, true)} style={{ flexGrow: 1 }} />
    <Button compact icon="images-outline" title={t('Choose {0} photo', [label])} variant="ghost" disabled={photoLocked} onPress={() => choose(category, false)} style={{ flexGrow: 1 }} />
  </View>;
  /** Progress and problems of an action, shown in the card where it was started. */
  const status = (at: Section) => <>
    {busy && busyAt === at && <AppText tone="caption" accessibilityLiveRegion="polite">{busy}</AppText>}
    {error && errorAt === at && <Notice error message={error} />}
  </>;
  const parkFirst = !parked && <Notice tone="info" message={t('Photos unlock after you tick “I am parked” in step 1.')}>
    <Button compact variant="ghost" title={t('Go to step 1')} onPress={() => goTo('arrival')} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
  </Notice>;
  let step = 0;
  return <ScrollView ref={scroller} testID={'inspection-' + phase + '-form'} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <View style={{ gap: 4 }}>
      <AppText tone="label">{id} · {phase}</AppText>
      <AppText tone="title" accessibilityRole="header">{title}</AppText>
      <AppText tone="muted">{vehicleTitle(load)} · {phase === 'pickup' ? place(load.pickup_city, load.pickup_province) : place(load.delivery_city, load.delivery_province)}</AppText>
    </View>
    {session?.demo && <Notice tone="info" message={t('Demo · Reports and photos stay in this preview. Nothing is sent.')} />}
    {!online && !session?.demo && <Notice tone="warning" title={t('You are offline')} message={t('Keep filling in the report: it is saved on this phone. Photos and the confirmation are sent when you reconnect and tap again.')} />}
    {restoredAt && !uncertain && <Notice tone="info" title={t('Draft restored')} message={t('Continuing the report saved {0}.', [formatDateTime(restoredAt)])}>
      <Button compact variant="ghost" title={t('Discard draft')} disabled={frozen} onPress={() => void discardDraft()} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
    </Notice>}
    {drafts && draftFailed && <Notice tone="warning" message={t('This report could not be saved on the phone. Keep the screen open until it is confirmed.')} />}
    {!session?.demo && !drafts && <Notice tone="neutral" message={t('Draft saving starts once your carrier profile has loaded.')} />}

    <Card {...place_('arrival')}><StepTitle number={++step} title={t('Arrival')} done={parked} />
      <Checkbox label={t('I am parked and ready to record this stop')} checked={parked} disabled={frozen} onPress={() => setParked(!parked)} description={t('Photos unlock once you confirm you are safely parked.')} />
    </Card>

    <Card {...place_('odometer')}><StepTitle number={++step} title={t('Odometer')} done={unreadable || Boolean(odometer.trim())} />
      <TextField label={phase === 'pickup' ? t('Odometer reading') : t('Odometer reading (optional)')} accessibilityLabel={t('Stop odometer')} value={odometer} onChangeText={setOdometer}
        keyboardType="number-pad" maxLength={9} editable={!frozen && !unreadable} placeholder={t('e.g. 48250')}
        hint={pickupReading != null ? t('Pickup reading: {0} {1}', [pickupReading.toLocaleString(locale()), unit]) : undefined} />
      <Segmented<'km' | 'mi'> label={t('Odometer unit')} value={unit} disabled={frozen} onChange={setUnit} options={[{ value: 'km', label: t('Kilometres') }, { value: 'mi', label: t('Miles') }]} />
      <Checkbox label={t('Odometer cannot be read')} checked={unreadable} disabled={frozen} onPress={() => setUnreadable(!unreadable)} />
    </Card>

    {phase === 'pickup' && <Card {...place_('dash')}><StepTitle number={++step} title={t('Dashboard photo')} done={selected.some(photo => photo.category === 'dash')} />
      <AppText tone="muted">{t('Show the odometer and warning lights clearly. The photo is saved to Central Fleet straight away.')}</AppText>
      {parkFirst}
      {photoButtons('dash', 'dashboard')}
      {status('dash')}
    </Card>}

    <Card {...place_('condition')}><StepTitle number={++step} title={t('Vehicle condition')} done={requirements.filter(item => ['condition', 'damage', 'damage-excluded'].includes(item.key)).every(item => item.met)} />
      <Segmented<'none' | 'damage'> label={t('Vehicle condition')} value={noDamage === null ? null : noDamage ? 'none' : 'damage'} disabled={frozen} onChange={value => setNoDamage(value === 'none')}
        options={[{ value: 'none', label: t('No damage'), icon: 'shield-checkmark-outline' }, { value: 'damage', label: t('Damage present'), icon: 'alert-circle-outline' }]} />
      {noDamage === false && <><AppText tone="muted">{t('Add a photo of each damaged area.')}</AppText>{photoButtons('damage', 'damage')}</>}
      <AppText tone="caption">{t('Additional photos (optional)')}</AppText>
      {phase === 'delivery' && parkFirst}
      {photoButtons('other', 'other')}
      {status('condition')}
    </Card>

    <Card {...place_('photos')}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="subheading">{t('Saved photos: {0}', [photos.length])}</AppText>{photos.length > 0 && <AppText tone="caption">{t('{0} included', [selected.length])}</AppText>}</View>
      {evidence.isError && <Notice error message={t('Saved photos could not be refreshed. Check the connection before confirming.')} />}
      {!photos.length && !pendingPhoto && <AppText tone="caption">{t('Photos you save appear here. Saved photos stay on the server if you leave this screen.')}</AppText>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {photos.map(photo => <View key={photo.id} style={{ width: '47%', flexGrow: 1, gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 8 }}>
          {images[photo.id] ? <Image source={{ uri: images[photo.id] }} style={{ height: 120, borderRadius: radius.sm, backgroundColor: colors.divider }} resizeMode="cover" accessibilityLabel={t('{0} photo {1}', [photoCategoryLabel(photo.category), photo.id])} />
            : <View style={{ height: 120, borderRadius: radius.sm, backgroundColor: colors.divider, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Ionicons name="image-outline" size={26} color={colors.subtle} accessible={false} />
              <Button compact variant="ghost" title={t('View photo ') + photo.id} disabled={frozen} onPress={() => void run(t('Loading photo…'), async () => { const image = await api!.get<{ image: string }>(endpoint + `/evidence/${photo.id}?thumbnail=1`); setImages(current => ({ ...current, [photo.id]: image.image })); }, 'photos')} />
            </View>}
          <Pill label={photoCategoryLabel(photo.category)} tone={photo.category === 'damage' ? 'warning' : photo.category === 'dash' ? 'info' : 'neutral'} />
          <Checkbox label={t('Include')} a11yLabel={t('Include {0} photo {1} in this report', [photoCategoryLabel(photo.category), photo.id])} checked={!excluded.includes(photo.id)} disabled={frozen}
            onPress={() => setExcluded(ids => ids.includes(photo.id) ? ids.filter(value => value !== photo.id) : [...ids, photo.id])} />
        </View>)}
      </View>
      {status('photos')}
      {pendingPhoto && <Notice tone="warning" title={t('Photo not yet confirmed saved')} message={t('It is kept on this phone. Check the saved list first, then retry the same upload if it is missing.')}>
        <Image source={{ uri: pendingPhoto.uri }} style={{ height: 90, width: 120, borderRadius: radius.sm, marginTop: 6 }} accessibilityLabel={t('Unsaved photo')} />
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button compact title={t('Check saved photo')} secondary disabled={Boolean(busy)} onPress={() => void run(t('Checking photo…'), async () => { const result = await evidence.refetch(); if (result.data?.evidence.some(photo => photo.upload_id === pendingPhoto.uploadId)) setPendingPhoto(null); else throw new Error(t('This photo is not in the saved list. You may retry the same upload.')); }, 'photos')} />
          <Button compact title={t('Retry same photo upload')} secondary disabled={frozen} onPress={() => void run(t('Retrying photo…'), () => upload(pendingPhoto), 'photos')} />
          <Button compact title={t('Remove this photo')} variant="ghost" disabled={frozen} onPress={() => setPendingPhoto(null)} />
        </View>
      </Notice>}
    </Card>

    {trackingRequired && <Card {...place_('tag')}><StepTitle number={++step} title={t('Tracking tag')} done={Boolean(tag.trim())} />
      <AppText tone="muted">{t('This load requires live tracking. The server verifies the tag before pickup; it cannot be skipped here.')}</AppText>
      <TextField label={t('Tracking tag code')} value={tag} onChangeText={setTag} editable={!frozen} autoCapitalize="characters" maxLength={40} />
    </Card>}

    {phase === 'delivery' && <Card {...place_('receipt')}><StepTitle number={++step} title={t('Delivery receipt')} done={requirements.find(item => item.key === 'receipt')?.met} />
      <Checkbox label={t('Receiver unavailable to sign')} checked={unavailable} disabled={frozen} onPress={() => { setUnavailable(!unavailable); setSignature(null); setReceiver(''); }} />
      {unavailable ? <TextField label={t('Why is the receiver unavailable?')} accessibilityLabel={t('Receiver unavailable reason')} value={reason} onChangeText={setReason} editable={!frozen}
        placeholder={t('e.g. Dealership closed; keys left in lockbox per dispatch')} multiline maxLength={500} hint={t('{0}/500 · at least 5 characters', [reason.trim().length])} /> : <>
        <TextField label={t('Receiver name')} value={receiver} onChangeText={setReceiver} editable={!frozen} maxLength={150} autoCapitalize="words" autoComplete="name" />
        {signature ? <View style={{ gap: 10 }}>
          <Image source={{ uri: signature }} style={{ height: 120, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: '#fff' }} resizeMode="contain" accessibilityLabel={t('Captured receiver signature')} />
          <Notice message={t('Signature ready to submit')} />
          <Button compact title={t('Clear and sign again')} variant="ghost" icon="refresh" disabled={frozen} onPress={() => setSignature(null)} />
        </View> : <SignaturePad onChange={setSignature} disabled={frozen || !parked} />}
        {!parked && !signature && <AppText tone="caption">{t('Confirm you are parked before collecting the signature.')}</AppText>}
      </>}
    </Card>}

    <Card {...place_('review')}><StepTitle number={++step} title={t('Review and confirm')} done={ready} />
      <View style={{ gap: 2 }} accessibilityLabel={t('Report checklist')}>
        {requirements.map(item => {
          const target = sectionFor[item.key];
          const line = <>
            <Ionicons name={item.met ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={item.met ? colors.success : colors.subtle} accessible={false} />
            <AppText style={{ flex: 1, color: item.met ? colors.ink : colors.muted }}>{item.label}</AppText>
            {!item.met && target && <AppText style={{ color: colors.brand, fontWeight: '600' }}>{t('Go to step')}</AppText>}
          </>;
          // An unfinished line is a button that scrolls to the step that completes it.
          return !item.met && target ? <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={t('{0}: not done. Go to this step', [item.label])} onPress={() => goTo(target)}
            style={({ pressed }) => [styles.row, { minHeight: 44 }, pressed && { opacity: 0.6 }]}>{line}</Pressable>
            : <View key={item.key} style={[styles.row, { minHeight: 32 }]}>{line}</View>;
        })}
      </View>
      {status('review')}
      {error && errorAt !== 'review' && <Notice error message={t('There is a problem in a step above. Scroll up to see it.')} />}
      {needsRefresh && <Button title={t('Refresh stop before retrying')} secondary icon="refresh" busy={Boolean(busy)} onPress={() => void run(t('Refreshing stop…'), async () => { const result = await detail.refetch(); await evidence.refetch(); if (result.isSuccess) { setNeedsRefresh(false); setPendingCompletion(null); } })} />}
      {uncertain && <Notice tone="warning" title={t('Waiting for server confirmation')} message={t('A confirmation was sent but its result is unknown. Check the receipt first; retrying sends the identical report, so it cannot be recorded twice.')}>
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button compact title={t('Check confirmation receipt')} secondary disabled={Boolean(busy)} onPress={() => void checkReceipt(pendingCompletion)} />
          <Button compact title={t('Retry same confirmation')} secondary disabled={Boolean(busy) || !pendingCompletion} onPress={() => void run(t('Retrying confirmation…'), async () => { if (pendingCompletion) await sendCompletion(pendingCompletion); })} />
        </View>
      </Notice>}
      <Button title={phase === 'pickup' ? t('Confirm pickup') : t('Confirm delivery')} icon="checkmark-done" busy={Boolean(busy) && busy !== 'Loading photo…'}
        disabled={frozen || !parked || Boolean(pendingPhoto) || detail.isFetching || (!session?.demo && evidence.isError)} onPress={submit} />
      {!ready && <AppText tone="caption">{t('Tap an unfinished line above to go to that step.')}</AppText>}
    </Card>
  </ScrollView>;
}
