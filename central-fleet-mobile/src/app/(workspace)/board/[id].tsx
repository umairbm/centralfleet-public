import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useStaffOrder } from '../../../features/staff/queries';
import { moneyCad } from '../../../api/customer';
import { staffStatusLabel, staffStatusTone, telHref, words, type Party, type StaffOrder } from '../../../api/staff';
import { formatDateTime, formatDay, place, timeAgo, vehicleTitle } from '../../../lib/format';

/** One order for staff: status, both parties with one-tap call/email, both stops, money, exceptions, notes and activity. Read-only. */
export default function StaffOrderDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const [error, setError] = useState<string | null>(null);
  const open = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };

  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Order' }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (detail.isError || !detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: 'Order' }} />
    <EmptyState icon="alert-circle-outline" title="Order not available" message={detail.error ? errorMessage(detail.error) : 'This order could not be found.'}
      action={<Button compact variant="ghost" title="Try again" onPress={() => void detail.refetch()} />} /></ScrollView>;

  const { order, customer, carrier, exceptions, notes, activity_events: activity } = detail.data;
  const openExceptions = exceptions.filter(item => item.status === 'open');
  const margin = order.customer_price != null && order.carrier_cost != null ? order.customer_price - order.carrier_cost : null;
  const specs = [words(order.vehicle_type), order.transport_type ? `${words(order.transport_type)} transport` : null].filter(Boolean).join(' · ');
  const sortedNotes = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 5);

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: order.id }} />
    {openExceptions.length > 0 && <Notice tone="warning" title={`${openExceptions.length} open exception${openExceptions.length === 1 ? '' : 's'}`}
      message={openExceptions.map(item => `${words(item.type)}${item.description ? ': ' + item.description : ''}`).join('\n')} />}

    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label" selectable>{order.id}</AppText><Pill label={staffStatusLabel(order)} tone={staffStatusTone(order.status)} /></View>
      <AppText tone="heading">{vehicleTitle(order)}</AppText>
      {order.vin && <AppText selectable>VIN {order.vin}</AppText>}
      {specs.length > 0 && <AppText tone="muted">{specs}</AppText>}
      <AppText tone="caption">Created {formatDay(order.created_at)}</AppText>
    </Card>

    <PartyCard title="Customer" party={customer} empty="No customer on this order" onOpen={open} />
    <PartyCard title="Carrier" party={carrier} empty="No carrier assigned yet" onOpen={open}
      extra={carrier ? <Button compact variant="ghost" title="Carrier's orders" icon="list-outline"
        onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: carrier.id, name: carrier.company_name } })} /> : undefined} />

    <Stop title="Pickup" order={order} kind="pickup" onOpen={open} />
    <Stop title="Delivery" order={order} kind="delivery" onOpen={open} />

    {(order.customer_price != null || order.carrier_cost != null) && <Card style={{ gap: 8 }}>
      <AppText tone="label">Money</AppText>
      <Row label="Customer price" value={moneyCad(order.customer_price)} />
      <Row label="Carrier cost" value={order.carrier_cost != null ? moneyCad(order.carrier_cost) : 'Not set'} />
      {margin != null && <Row label="Margin" value={moneyCad(margin)} strong />}
    </Card>}

    {sortedNotes.length > 0 && <><SectionHeader title="Notes" />
      <Card style={{ gap: 12 }}>{sortedNotes.map(note => <View key={note.id} style={{ gap: 2 }}>
        <AppText>{note.pinned ? '📌 ' : ''}{note.content}</AppText>
        <AppText tone="caption">{[note.author, timeAgo(note.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}</Card></>}

    {activity.length > 0 && <><SectionHeader title="Activity" />
      <Card style={{ gap: 12 }}>{activity.slice(0, 10).map(event => <View key={event.id} style={{ gap: 2 }}>
        <AppText>{event.description || words(event.event_type)}</AppText>
        <AppText tone="caption">{[event.actor_name, formatDateTime(event.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
      {activity.length > 10 && <AppText tone="caption">{activity.length - 10} older events are on the web admin.</AppText>}</Card></>}

    {error && <Notice error message={error} />}
    <AppText tone="caption" style={{ textAlign: 'center' }}>Changes to this order (carrier, status, dates) are made on the web admin for now.</AppText>
  </ScrollView>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="muted">{label}</AppText><AppText style={strong ? { fontWeight: '700' } : undefined}>{value}</AppText></View>;
}

function PartyCard({ title, party, empty, onOpen, extra }: { title: string; party: Party | null; empty: string; onOpen(url: string): void; extra?: React.ReactNode }) {
  return <Card style={{ gap: 8 }}>
    <AppText tone="label">{title}</AppText>
    {!party ? <AppText tone="muted">{empty}</AppText> : <>
      <AppText tone="subheading" selectable>{party.company_name}</AppText>
      {(party.contact_name || party.contact_phone || party.contact_email) && <AppText tone="muted" selectable>{[party.contact_name, party.contact_phone, party.contact_email].filter(Boolean).join(' · ')}</AppText>}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
        {party.contact_phone && <Button compact variant="ghost" title="Call" icon="call-outline" onPress={() => onOpen(telHref(party.contact_phone!))} />}
        {party.contact_email && <Button compact variant="ghost" title="Email" icon="mail-outline" onPress={() => onOpen('mailto:' + party.contact_email)} />}
        {extra}
      </View>
    </>}
  </Card>;
}

function Stop({ title, order, kind, onOpen }: { title: string; order: StaffOrder; kind: 'pickup' | 'delivery'; onOpen(url: string): void }) {
  const p = kind === 'pickup'
    ? { address: order.pickup_address, city: order.pickup_city, province: order.pickup_province, name: order.pickup_contact_name, phone: order.pickup_contact_phone,
      planned: order.estimated_pickup_date, actual: order.actual_pickup_date }
    : { address: order.delivery_address, city: order.delivery_city, province: order.delivery_province, name: order.delivery_contact_name, phone: order.delivery_contact_phone,
      planned: order.estimated_delivery_date, actual: order.actual_delivery_date };
  const when = p.actual ? `${kind === 'pickup' ? 'Picked up' : 'Delivered'} ${formatDay(p.actual)}` : p.planned ? `Planned ${formatDay(p.planned)}` : 'No date yet';
  const where = p.address ?? place(p.city, p.province);
  return <Card style={{ gap: 8 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{title}</AppText><AppText tone="caption">{when}</AppText></View>
    <AppText tone="subheading">{place(p.city, p.province)}</AppText>
    {p.address && <AppText tone="muted" selectable>{p.address}</AppText>}
    {(p.name || p.phone) && <AppText>{[p.name, p.phone].filter(Boolean).join(' · ')}</AppText>}
    <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
      {p.phone && <Button compact variant="ghost" title="Call" icon="call-outline" onPress={() => onOpen(telHref(p.phone!))} />}
      {(p.address || p.city) && <Button compact variant="ghost" title="Map" icon="navigate-outline" onPress={() => onOpen('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(where))} />}
    </View>
  </Card>;
}
