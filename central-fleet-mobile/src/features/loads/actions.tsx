import { useRef, useState } from 'react';
import { View } from 'react-native';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { Load } from '../../api/contracts';
import { ApiError, MutationOutcomeUnknown } from '../../api/client';
import { AppText, Button, Card, Notice, TextField } from '../../components/ui';
import { formatDay } from '../../lib/format';
import { errorMessage, useAuth } from '../auth/provider';
import { validateLoadDates } from './action-validation';
import { DateField } from '../../components/date-field';

type Command = 'accept' | 'decline' | 'eta';
export function LoadActions({ load, refreshing, refresh }: { load: Load; refreshing: boolean; refresh(): Promise<boolean> }) {
  const { session, api } = useAuth(); const queryClient = useQueryClient();
  const [pickup, setPickup] = useState(load.estimated_pickup_date?.slice(0, 10) ?? '');
  const [delivery, setDelivery] = useState(load.estimated_delivery_date?.slice(0, 10) ?? '');
  const [note, setNote] = useState(''); const [confirmDecline, setConfirmDecline] = useState(false); const [editing, setEditing] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false); const [message, setMessage] = useState<string | null>(null);
  const latch = useRef(false);
  const mutation = useMutation({ retry: false, networkMode: 'always',
    mutationFn: async (command: Command) => {
      if (!onlineManager.isOnline()) throw new Error('You are offline. Reconnect before submitting this action.');
      if (command !== 'decline') validateLoadDates(command === 'accept' ? pickup : load.estimated_pickup_date?.slice(0, 10) ?? '', delivery, command === 'accept');
      if (session?.demo) return { demo: true };
      if (!api || session?.accountType !== 'carrier') throw new Error('Sign in with a carrier account.');
      const path = '/api/carriers/loads/' + encodeURIComponent(load.id);
      if (command === 'eta') return api.mutate('PATCH', path + '/eta', { estimated_delivery_date: delivery }, load.updated_at);
      return api.mutate('POST', path + '/respond', { decision: command, note, estimated_pickup_date: pickup, estimated_delivery_date: delivery }, load.updated_at);
    },
    onSuccess: (_result, command) => {
      setConfirmDecline(false);
      if (session?.demo) { setMessage('Demo preview only. No load or database record was changed.'); return; }
      setMessage(command === 'eta' ? 'Delivery date confirmed by the server.' : command === 'accept' ? 'Load accepted by the server.' : 'Load declined by the server.');
      void queryClient.invalidateQueries({ queryKey: [session?.key, 'loads'] });
      if (command === 'decline') router.replace('/(workspace)/(tabs)/loads');
      else void queryClient.invalidateQueries({ queryKey: [session?.key, 'load', load.id] });
    },
    onError: error => {
      if (error instanceof MutationOutcomeUnknown || (error instanceof ApiError && [401, 404, 409].includes(error.status))) setNeedsRefresh(true);
    },
  });
  async function submit(command: Command) {
    if (latch.current || needsRefresh || refreshing) return;
    latch.current = true; setMessage(null);
    try { await mutation.mutateAsync(command); } catch { /* Render the mutation error below. */ }
    finally { latch.current = false; }
  }
  const accepting = load.status === 'carrier_pending_acceptance';
  if (!accepting && !['dispatched', 'in_transit', 'on_hold'].includes(load.status)) return null;
  const disabled = refreshing || needsRefresh || mutation.isPending;
  const feedback = <>
    {message && <Notice tone={session?.demo ? 'info' : 'success'} message={message} />}
    {mutation.isError && <Notice error message={errorMessage(mutation.error)} />}
    {needsRefresh && <Button title="Refresh load before retrying" secondary icon="refresh" busy={refreshing} onPress={() => { void refresh().then(ok => { if (ok) { setNeedsRefresh(false); mutation.reset(); } }); }} />}
  </>;

  if (!accepting) {
    const promised = formatDay(load.estimated_delivery_date);
    if (!editing) return <View style={{ gap: 10 }}>
      {feedback}
      <Button title="Change delivery date" variant="ghost" icon="calendar-outline" disabled={disabled} onPress={() => { setEditing(true); setMessage(null); }} />
    </View>;
    return <Card><AppText tone="subheading">Update delivery date</AppText>
      <AppText tone="muted">{promised ? `Currently promised for ${promised}. ` : ''}The customer sees the new date once the server confirms it.</AppText>
      {session?.demo && <Notice tone="info" message="Demo submissions do not change loads." />}
      <DateField label="Estimated delivery date" value={delivery} onChange={setDelivery} disabled={disabled} minimumDate={load.estimated_pickup_date?.slice(0, 10)} />
      {feedback}
      {!needsRefresh && <><Button title="Save delivery date" busy={mutation.isPending} disabled={disabled} onPress={() => void submit('eta')} />
        <Button title="Close" variant="ghost" disabled={mutation.isPending} onPress={() => { setEditing(false); mutation.reset(); setDelivery(load.estimated_delivery_date?.slice(0, 10) ?? ''); }} /></>}
    </Card>;
  }

  return <Card style={{ borderColor: '#f2d6a6' }}><AppText tone="subheading">Respond to this load</AppText>
    <AppText tone="muted">Confirm the dates you can commit to. Nothing changes until the server confirms.</AppText>
    {session?.demo && <Notice tone="info" message="Preview these controls with sample data. Demo submissions do not change loads." />}
    <DateField label="Estimated pickup date" value={pickup} onChange={setPickup} disabled={disabled} />
    <DateField label="Estimated delivery date" value={delivery} onChange={setDelivery} disabled={disabled} minimumDate={pickup || undefined} />
    <TextField label="Note for dispatch (optional)" accessibilityLabel="Carrier response note" value={note} onChangeText={setNote} editable={!disabled} maxLength={1000} multiline />
    {feedback}
    {!needsRefresh && <>
      <Button title="Accept load" icon="checkmark-circle-outline" busy={mutation.isPending && mutation.variables === 'accept'} disabled={disabled} onPress={() => void submit('accept')} />
      {!confirmDecline ? <Button title="Decline load…" variant="ghost" disabled={disabled} onPress={() => setConfirmDecline(true)} /> : <View style={{ gap: 10 }}>
        <Notice tone="warning" message="Declining returns this load to dispatch and it may be offered to another carrier. This cannot be undone from the app." />
        <Button title="Confirm decline" variant="danger" busy={mutation.isPending && mutation.variables === 'decline'} disabled={disabled} onPress={() => void submit('decline')} />
        <Button title="Keep this load" variant="ghost" disabled={disabled} onPress={() => setConfirmDecline(false)} />
      </View>}
    </>}
  </Card>;
}
