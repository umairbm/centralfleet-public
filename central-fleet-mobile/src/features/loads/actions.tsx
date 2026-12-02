import { useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { Load } from '../../api/contracts';
import { ApiError, MutationOutcomeUnknown } from '../../api/client';
import { AppText, Button, Card, Notice, styles } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import { validateLoadDates } from './action-validation';

type Command = 'accept' | 'decline' | 'eta';
export function LoadActions({ load, refreshing, refresh }: { load: Load; refreshing: boolean; refresh(): Promise<boolean> }) {
  const { session, api } = useAuth(); const queryClient = useQueryClient();
  const [pickup, setPickup] = useState(load.estimated_pickup_date?.slice(0, 10) ?? '');
  const [delivery, setDelivery] = useState(load.estimated_delivery_date?.slice(0, 10) ?? '');
  const [note, setNote] = useState(''); const [confirmDecline, setConfirmDecline] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false); const [message, setMessage] = useState<string | null>(null);
  const latch = useRef(false);
  const mutation = useMutation({ retry: false, networkMode: 'always',
    mutationFn: async (command: Command) => {
      if (!onlineManager.isOnline()) throw new Error('Reconnect before submitting this action.');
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
  return <Card><AppText tone="heading">{accepting ? 'Respond to this load' : 'Update delivery date'}</AppText>
    <AppText tone="muted">Use dates in YYYY-MM-DD format. Changes require an online server confirmation.</AppText>
    {session?.demo && <Notice message="Preview these controls with sample data. Demo submissions do not change loads." />}
    {accepting && <><AppText tone="muted">Estimated pickup date</AppText><TextInput style={styles.input} accessibilityLabel="Estimated pickup date" value={pickup} onChangeText={setPickup} placeholder="YYYY-MM-DD" editable={!disabled} autoCorrect={false} maxLength={10} /></>}
    <AppText tone="muted">Estimated delivery date</AppText>
    <TextInput style={styles.input} accessibilityLabel="Estimated delivery date" value={delivery} onChangeText={setDelivery} placeholder="YYYY-MM-DD" editable={!disabled} autoCorrect={false} maxLength={10} />
    {accepting && <><AppText tone="muted">Note (optional)</AppText><TextInput style={styles.input} accessibilityLabel="Carrier response note" value={note} onChangeText={setNote} editable={!disabled} maxLength={1000} multiline /></>}
    {message && <Notice message={message} />}
    {mutation.isError && <Notice error message={errorMessage(mutation.error)} />}
    {needsRefresh ? <Button title="Refresh load before retrying" secondary busy={refreshing} onPress={() => { void refresh().then(ok => { if (ok) { setNeedsRefresh(false); mutation.reset(); } }); }} /> : <>
      <Button title={accepting ? 'Accept load' : 'Save delivery date'} busy={mutation.isPending} disabled={disabled} onPress={() => void submit(accepting ? 'accept' : 'eta')} />
      {accepting && (!confirmDecline ? <Button title="Decline load…" secondary disabled={disabled} onPress={() => setConfirmDecline(true)} /> : <View style={{ gap: 10 }}>
        <Notice message="Declining may return this load to dispatch or offer it to another carrier. Confirm to continue." />
        <Button title="Confirm decline" secondary disabled={disabled} onPress={() => void submit('decline')} />
        <Button title="Keep this load" secondary disabled={disabled} onPress={() => setConfirmDecline(false)} />
      </View>)}
    </>}
  </Card>;
}
