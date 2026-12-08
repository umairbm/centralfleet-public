import { useRef, useState } from 'react';
import { View } from 'react-native';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import type { Load } from '../../api/contracts';
import { ApiError, MutationOutcomeUnknown } from '../../api/client';
import { AppText, Button, Card, Notice, TextField } from '../../components/ui';
import { formatDay } from '../../lib/format';
import { errorMessage, useAuth } from '../auth/provider';
import { validateLoadDates } from './action-validation';
import { DateField } from '../../components/date-field';

import { t } from '../../i18n';
type Command = 'accept' | 'decline' | 'eta';
/** Exactly what went to the server, kept so a reply lost on a weak signal can be sent again unchanged (the server recognises it). */
type Sent = { command: Command; body: Record<string, string | null>; version: string };
export function LoadActions({ load, refreshing, refresh }: { load: Load; refreshing: boolean; refresh(): Promise<boolean> }) {
  const { session, api } = useAuth(); const queryClient = useQueryClient();
  const [pickup, setPickup] = useState(load.estimated_pickup_date?.slice(0, 10) ?? '');
  const [delivery, setDelivery] = useState(load.estimated_delivery_date?.slice(0, 10) ?? '');
  const [note, setNote] = useState(''); const [confirmDecline, setConfirmDecline] = useState(false); const [editing, setEditing] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false); const [message, setMessage] = useState<string | null>(null);
  const [unsure, setUnsure] = useState<Sent | null>(null);
  const latch = useRef(false);
  const mutation = useMutation({ retry: false, networkMode: 'always',
    mutationFn: async ({ command, body, version }: Sent) => {
      if (!onlineManager.isOnline()) throw new Error(t('You are offline. Reconnect before submitting this action.'));
      if (command !== 'decline') validateLoadDates(command === 'accept' ? body.estimated_pickup_date ?? '' : load.estimated_pickup_date?.slice(0, 10) ?? '', body.estimated_delivery_date ?? '', command === 'accept');
      if (session?.demo) return { demo: true };
      if (!api || session?.accountType !== 'carrier') throw new Error(t('Sign in with a carrier account.'));
      const path = '/api/carriers/loads/' + encodeURIComponent(load.id);
      if (command === 'eta') return api.mutate<{ replayed?: boolean }>('PATCH', path + '/eta', body, version);
      return api.mutate<{ replayed?: boolean }>('POST', path + '/respond', body, version);
    },
    onSuccess: (result, { command }) => {
      setConfirmDecline(false); setUnsure(null); setNeedsRefresh(false);
      if (session?.demo) { setMessage(t('Demo preview only. No load or database record was changed.')); return; }
      const already = Boolean(result && typeof result === 'object' && 'replayed' in result && result.replayed);
      setMessage((command === 'eta' ? t('Delivery date confirmed by the server.') : command === 'accept' ? t('Load accepted by the server.') : t('Load declined by the server.')) + (already ? t(' Your first send had already reached it.') : ''));
      void queryClient.invalidateQueries({ queryKey: [session?.key, 'loads'] });
      if (command === 'decline') router.replace('/(workspace)/(tabs)/loads');
      else void queryClient.invalidateQueries({ queryKey: [session?.key, 'load', load.id] });
    },
    onError: (error, sent) => {
      if (error instanceof MutationOutcomeUnknown) setUnsure(sent);
      if (error instanceof MutationOutcomeUnknown || (error instanceof ApiError && [401, 404, 409].includes(error.status))) setNeedsRefresh(true);
    },
  });
  async function send(sent: Sent, again = false) {
    if (latch.current || refreshing || (needsRefresh && !again)) return;
    latch.current = true; setMessage(null);
    try { await mutation.mutateAsync(sent); } catch { /* Render the mutation error below. */ }
    finally { latch.current = false; }
  }
  function submit(command: Command) {
    const body: Record<string, string | null> = command === 'eta' ? { estimated_delivery_date: delivery }
      : { decision: command, note, estimated_pickup_date: pickup, estimated_delivery_date: delivery, operation_id: randomUUID() };
    void send({ command, body, version: load.updated_at });
  }
  const accepting = load.status === 'carrier_pending_acceptance';
  if (!accepting && !['dispatched', 'in_transit', 'on_hold'].includes(load.status)) return null;
  const disabled = refreshing || needsRefresh || mutation.isPending;
  const feedback = <>
    {message && <Notice tone={session?.demo ? 'info' : 'success'} message={message} />}
    {mutation.isError && <Notice error message={errorMessage(mutation.error)} />}
    {needsRefresh && unsure && <AppText tone="caption">{t('No answer came back, so it is not known whether the server got it. Sending the same response again is safe: the server recognises one it already has.')}</AppText>}
    {needsRefresh && unsure && <Button title={t('Send the same response again')} icon="repeat-outline" busy={mutation.isPending} disabled={refreshing || mutation.isPending} onPress={() => void send(unsure, true)} />}
    {needsRefresh && <Button title={t('Refresh load before retrying')} secondary icon="refresh" busy={refreshing} disabled={mutation.isPending} onPress={() => { void refresh().then(ok => { if (ok) { setNeedsRefresh(false); setUnsure(null); mutation.reset(); } }); }} />}
  </>;

  if (!accepting) {
    const promised = formatDay(load.estimated_delivery_date);
    if (!editing) return <View style={{ gap: 10 }}>
      {feedback}
      <Button title={t('Change delivery date')} variant="ghost" icon="calendar-outline" disabled={disabled} onPress={() => { setEditing(true); setMessage(null); }} />
    </View>;
    return <Card><AppText tone="subheading">{t('Update delivery date')}</AppText>
      <AppText tone="muted">{promised ? t('Currently promised for {0}. The customer sees the new date once the server confirms it.', [promised]) : t('The customer sees the new date once the server confirms it.')}</AppText>
      {session?.demo && <Notice tone="info" message={t('Demo submissions do not change loads.')} />}
      <DateField label={t('Estimated delivery date')} value={delivery} onChange={setDelivery} disabled={disabled} minimumDate={load.estimated_pickup_date?.slice(0, 10)} />
      {feedback}
      {!needsRefresh && <><Button title={t('Save delivery date')} busy={mutation.isPending} disabled={disabled} onPress={() => submit('eta')} />
        <Button title={t('Close')} variant="ghost" disabled={mutation.isPending} onPress={() => { setEditing(false); mutation.reset(); setDelivery(load.estimated_delivery_date?.slice(0, 10) ?? ''); }} /></>}
    </Card>;
  }

  return <Card style={{ borderColor: '#f2d6a6' }}><AppText tone="subheading">{t('Respond to this load')}</AppText>
    <AppText tone="muted">{t('Confirm the dates you can commit to. Nothing changes until the server confirms.')}</AppText>
    {session?.demo && <Notice tone="info" message={t('Preview these controls with sample data. Demo submissions do not change loads.')} />}
    <DateField label={t('Estimated pickup date')} value={pickup} onChange={setPickup} disabled={disabled} />
    <DateField label={t('Estimated delivery date')} value={delivery} onChange={setDelivery} disabled={disabled} minimumDate={pickup || undefined} />
    <TextField label={t('Note for dispatch (optional)')} accessibilityLabel={t('Carrier response note')} value={note} onChangeText={setNote} editable={!disabled} maxLength={1000} multiline />
    {feedback}
    {!needsRefresh && <>
      <Button title={t('Accept load')} icon="checkmark-circle-outline" busy={mutation.isPending && mutation.variables?.command === 'accept'} disabled={disabled} onPress={() => submit('accept')} />
      {!confirmDecline ? <Button title={t('Decline load…')} variant="ghost" disabled={disabled} onPress={() => setConfirmDecline(true)} /> : <View style={{ gap: 10 }}>
        <Notice tone="warning" message={t('Declining returns this load to dispatch and it may be offered to another carrier. This cannot be undone from the app.')} />
        <Button title={t('Confirm decline')} variant="danger" busy={mutation.isPending && mutation.variables?.command === 'decline'} disabled={disabled} onPress={() => submit('decline')} />
        <Button title={t('Keep this load')} variant="ghost" disabled={disabled} onPress={() => setConfirmDecline(false)} />
      </View>}
    </>}
  </Card>;
}
