import { useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, ProgressTracker, SectionHeader, StatusPill, styles } from '../../../components/ui';
import type { Load } from '../../../api/contracts';
import { useIsOnline, useLoadDetail } from '../../../features/loads/queries';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { colors } from '../../../design/theme';
import { LoadActions } from '../../../features/loads/actions';
import { openDocument } from '../../../features/loads/documents';
import { LoadExtras } from '../../../features/carrier/load-extras';
import { formatDay, relativeDay, timeAgo, vehicleTitle } from '../../../lib/format';

type Stop = 'pickup' | 'delivery';

export default function LoadDetail() {
  const params = useLocalSearchParams<{ id: string }>(); const id = typeof params.id === 'string' ? params.id : '';
  const detail = useLoadDetail(id); const { session, api } = useAuth(); const online = useIsOnline();
  const [error, setError] = useState<string | null>(null); const [opening, setOpening] = useState<number | null>(null);
  const load = detail.data?.order;
  function open(url: string) { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); }
  async function openDoc(doc: { id: number; url: string; filename: string; label: string }) {
    if (!api || opening) return;
    setOpening(doc.id); setError(null);
    try { await openDocument(api, id, doc); } catch (e) { setError(errorMessage(e)); } finally { setOpening(null); }
  }
  const refresh = async () => { const result = await detail.refetch(); return result.isSuccess; };

  return <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
    <Stack.Screen options={{ title: load ? load.id : 'Load details' }} />
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} tintColor={colors.brand} />}>
      {detail.isPending && <><CardSkeleton /><CardSkeleton /></>}
      {!online && load && <Notice tone="warning" message="You are offline. Showing the last loaded details; actions need a connection." />}
      {detail.isError && <><Notice error message={load ? 'Could not refresh this load. Details below may be out of date.' : 'Could not load this load. It may have been reassigned, or your connection may be unavailable.'} />
        <Button title="Retry" secondary icon="refresh" onPress={() => void detail.refetch()} /></>}
      {load && <>
        <Card style={{ gap: 14 }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{load.id}</AppText><StatusPill status={load.status} /></View>
          <View style={{ gap: 2 }}>
            <AppText tone="heading" accessibilityRole="header">{vehicleTitle(load)}</AppText>
            <AppText tone="caption" selectable>VIN {load.vin ?? 'not provided'}</AppText>
          </View>
          <ProgressTracker status={load.status} />
        </Card>
        {session?.demo && <Notice tone="info" message="Sample load · Addresses and dates are illustrative." />}
        <NextStep load={load} />
        <LoadActions key={load.id} load={load} refreshing={detail.isFetching} refresh={refresh} />

        <SectionHeader title="Route" />
        <Card style={{ gap: 0, paddingVertical: 8 }}>
          {(['pickup', 'delivery'] as const).map((stop, index) => <StopRow key={stop} load={load} stop={stop} last={index === 1} demo={Boolean(session?.demo)} onOpen={open} />)}
        </Card>

        <LoadExtras load={load} />

        {Boolean(detail.data?.documents?.length) && <><SectionHeader title="Documents" />
          <Card style={{ gap: 0, paddingVertical: 6 }}>
            {detail.data!.documents.map(doc => <ListRow key={doc.id} icon="document-text-outline" title={doc.label} subtitle={doc.filename} disabled={Boolean(opening) || session?.demo || !online}
              onPress={() => void openDoc(doc)} right={opening === doc.id ? <AppText tone="caption">Opening…</AppText> : undefined} />)}
          </Card></>}

        <SectionHeader title="Recent activity" />
        <Card style={{ gap: 14 }}>
          {detail.data?.activity?.slice(0, 10).map((item, index, items) => <View key={item.id} style={[styles.row, { alignItems: 'flex-start' }]}>
            <View style={{ alignItems: 'center', width: 14, alignSelf: 'stretch' }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: index === 0 ? colors.brand : colors.border }} />
              {index < items.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: colors.divider, marginTop: 4, marginBottom: -14 }} />}
            </View>
            <View style={{ flex: 1 }}><AppText>{item.description || 'Load updated'}</AppText><AppText tone="caption">{timeAgo(item.created_at)}</AppText></View>
          </View>)}
          {!detail.data?.activity?.length && <AppText tone="muted">No recent activity.</AppText>}
        </Card>
        {error && <Notice error message={error} />}
      </>}
      {!detail.isPending && !load && !detail.isError && <EmptyState icon="search-outline" title="Load not found" message="This load is not assigned to your account." />}
    </ScrollView>
  </SafeAreaView>;
}

function NextStep({ load }: { load: Load }) {
  const stage = load.status === 'dispatched' ? 'pickup' : load.status === 'in_transit' ? 'delivery' : null;
  if (load.status === 'delivered') return <Notice tone="success" title="Delivered" message="This load is complete. Thank you." />;
  if (load.status === 'on_hold') return <Notice tone="warning" title="On hold" message="Dispatch has paused this load. Wait for instructions before moving the vehicle." />;
  if (load.status === 'cancelled') return <Notice error title="Cancelled" message="This load was cancelled. Do not pick up the vehicle." />;
  if (!stage) return null;
  const city = load[`${stage}_city`]; const when = relativeDay(stage === 'pickup' ? load.estimated_pickup_date : load.estimated_delivery_date);
  return <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}>
    <AppText tone="label" style={{ color: colors.onDeep }}>Next step</AppText>
    <AppText tone="subheading" style={{ color: '#fff' }}>{stage === 'pickup' ? 'Pick up' : 'Deliver'} in {city}{when ? ` · ${when}` : ''}</AppText>
    <AppText style={{ color: colors.onDeep, fontSize: 15 }}>{stage === 'pickup' ? 'Record the dashboard, odometer and condition when you arrive.' : 'Record condition and collect the receiver signature on arrival.'}</AppText>
    <Button title={stage === 'pickup' ? 'Start pickup report' : 'Start delivery report'} icon="clipboard-outline" secondary style={{ backgroundColor: '#fff', borderColor: '#fff' }}
      onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/inspection', params: { id: load.id, phase: stage } })} />
  </Card>;
}

function StopRow({ load, stop, last, demo, onOpen }: { load: Load; stop: Stop; last: boolean; demo: boolean; onOpen(url: string): void }) {
  const address = [load[`${stop}_address`], load[`${stop}_city`], load[`${stop}_province`]].filter(Boolean).join(', ');
  const phone = load[`${stop}_contact_phone`]; const contact = load[`${stop}_contact_name`];
  const date = stop === 'pickup' ? load.estimated_pickup_date : load.estimated_delivery_date;
  const instructions = load[`${stop}_instructions`];
  return <View style={[styles.row, { alignItems: 'flex-start', paddingVertical: 12 }]}>
    <View style={{ alignItems: 'center', alignSelf: 'stretch', width: 32 }}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={stop === 'pickup' ? 'arrow-up-circle-outline' : 'flag-outline'} size={18} color={colors.deep} accessible={false} />
      </View>
      {!last && <View style={{ flex: 1, width: 2, backgroundColor: colors.divider, marginTop: 4, marginBottom: -12 }} />}
    </View>
    <View style={{ flex: 1, gap: 6 }}>
      <AppText tone="label">{stop === 'pickup' ? 'Pickup' : 'Delivery'}</AppText>
      <AppText tone="subheading">{load[`${stop}_city`]}, {load[`${stop}_province`]}</AppText>
      <AppText selectable>{load[`${stop}_address`] ?? 'Address not provided'}</AppText>
      {date && <View style={styles.row}><Ionicons name="calendar-outline" size={16} color={colors.muted} accessible={false} /><AppText tone="muted">Estimated {formatDay(date)}</AppText></View>}
      <View style={styles.row}><Ionicons name="person-outline" size={16} color={colors.muted} accessible={false} /><AppText tone="muted">{contact ?? 'Contact not provided'}</AppText></View>
      {instructions && <Notice tone="neutral" title="Instructions" message={instructions} />}
      {!demo && <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
        <Button compact title="Directions" icon="navigate-outline" secondary onPress={() => onOpen('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address))} style={{ flexGrow: 1 }} />
        {phone && <Button compact title="Call" icon="call-outline" variant="ghost" onPress={() => onOpen('tel:' + phone.replace(/[^+\d]/g, ''))} style={{ flexGrow: 1 }} />}
      </View>}
    </View>
  </View>;
}
