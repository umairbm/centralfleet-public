import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useStaffMe, useStaffOrder } from '../../../features/staff/queries';
import { AddNote, OrderActions, RequestUpdate } from '../../../features/staff/order-actions';
import { ExceptionsSection } from '../../../features/staff/exceptions';
import { moneyCad } from '../../../api/customer';
import { can, exceptionTypeLabel, isClosed, MANAGE, staffStatusLabel, staffStatusTone, telHref, words, type Party, type StaffOrder } from '../../../api/staff';
import { FINANCE_VIEW, orderTools } from '../../../api/staff-order';
import { formatDateTime, formatDay, place, timeAgo, vehicleTitle } from '../../../lib/format';

import { t, tn } from '../../../i18n';
/**
 * One order for staff: status, both parties with one-tap call/email, both stops, money, exceptions, notes and activity.
 * Exceptions can be reported and resolved here (web playbooks).
 * With orders.manage: the web's status buttons, assign/change carrier, accept for the carrier, request update, prices,
 * addresses and VIN, dates and carrier notes, documents and BOL, customer messages and internal notes.
 * The server re-checks every change.
 */
export default function StaffOrderDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe(); const [error, setError] = useState<string | null>(null);
  const manage = can(me.data, MANAGE); const refresh = () => void detail.refetch();
  const open = (url: string) => { setError(null); void Linking.openURL(url).catch(e => setError(errorMessage(e))); };

  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Order') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (detail.isError || !detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Order') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void detail.refetch()} />} /></ScrollView>;

  const { order, customer, carrier, exceptions, notes, activity_events: activity } = detail.data;
  const openExceptions = exceptions.filter(item => item.status === 'open');
  const margin = order.customer_price != null && order.carrier_cost != null ? order.customer_price - order.carrier_cost : null;
  const specs = [words(order.vehicle_type), order.transport_type ? `${words(order.transport_type)} transport` : null].filter(Boolean).join(' · ');
  const sortedNotes = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 5);
  const tools = orderTools(order, me.data?.permissions ?? []);
  const go = (screen: 'prices' | 'lane' | 'accept' | 'documents' | 'tracking') => router.push({ pathname: `/(workspace)/board/[id]/${screen}`, params: { id: order.id } });
  const files = detail.data.attachments?.length ?? 0;

  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: order.id }} />
    {openExceptions.length > 0 && <Notice tone="warning" title={tn(openExceptions.length, '{0} open exception', '{0} open exceptions')}
      message={openExceptions.map(item => `${exceptionTypeLabel(item.type)}${item.description ? ': ' + item.description : ''}`).join('\n')} />}

    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label" selectable>{order.id}</AppText><Pill label={staffStatusLabel(order)} tone={staffStatusTone(order.status)} /></View>
      <AppText tone="heading">{vehicleTitle(order)}</AppText>
      {order.vin && <AppText selectable>{t('VIN {0}', [order.vin])}</AppText>}
      {specs.length > 0 && <AppText tone="muted">{specs}</AppText>}
      <AppText tone="caption">{t('Created {0}', [formatDay(order.created_at)])}</AppText>
    </Card>

    <PartyCard title={t('Customer')} party={customer} empty={t('No customer on this order')} onOpen={open} />
    {tools.includes('accept_for_carrier') && <Notice tone="info" title={t('Waiting for {0} to accept', [order.carrier_name ?? t('the carrier')])}
      message={t('If the carrier agreed by phone or email, you can accept for them.')}>
      <Button compact title={t('Accept for the carrier')} icon="checkmark-done" onPress={() => go('accept')} />
    </Notice>}
    {me.data && <OrderActions detail={detail.data} permissions={me.data.permissions} onRefresh={refresh} />}
    {me.data && <ExceptionsSection detail={detail.data} permissions={me.data.permissions} />}

    <PartyCard title={t('Carrier')} party={carrier} empty={t('No carrier assigned yet')} onOpen={open}
      extra={carrier ? <>
        <Button compact variant="ghost" title={t('Carrier\'s orders')} icon="list-outline"
          onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: carrier.id, name: carrier.company_name } })} />
        {manage && <RequestUpdate detail={detail.data} onRefresh={refresh} />}
      </> : undefined} />

    <Stop title={t('Pickup')} order={order} kind="pickup" onOpen={open} />
    <Stop title={t('Delivery')} order={order} kind="delivery" onOpen={open} />

    {(order.customer_price != null || order.carrier_cost != null) && <Card style={{ gap: 8 }}>
      <AppText tone="label">{t('Money')}</AppText>
      <Row label={t('Customer price')} value={moneyCad(order.customer_price)} />
      <Row label={t('Carrier cost')} value={order.carrier_cost != null ? moneyCad(order.carrier_cost) : t('Not set')} />
      {margin != null && <Row label={t('Margin')} value={moneyCad(margin)} strong />}
    </Card>}

    {(order.pickup_instructions || order.delivery_instructions) && <Card style={{ gap: 8 }}>
      <AppText tone="label">{t('Notes for the carrier')}</AppText>
      {order.pickup_instructions && <AppText selectable><AppText style={{ fontWeight: '700' }}>{t('Pickup: ')}</AppText>{order.pickup_instructions}</AppText>}
      {order.delivery_instructions && <AppText selectable><AppText style={{ fontWeight: '700' }}>{t('Delivery: ')}</AppText>{order.delivery_instructions}</AppText>}
    </Card>}

    <Card style={{ gap: 4, paddingVertical: 6 }} testID="order-tools">
      {tools.includes('prices') && <ListRow icon="cash-outline" title={t('Prices')} subtitle={t('Customer price and carrier cost')} onPress={() => go('prices')} />}
      {tools.includes('lane') && <ListRow icon="location-outline" title={t('Addresses and VIN')} subtitle={t('Pickup and delivery address, VIN')} onPress={() => go('lane')} />}
      <ListRow icon="document-text-outline" title={t('Documents')}
        subtitle={[files ? tn(files, '{0} file', '{0} files') : t('No files yet'), t('bill of lading'), can(me.data, FINANCE_VIEW) ? t('invoice and PO') : null].filter(Boolean).join(' · ')}
        onPress={() => go('documents')} />
      <ListRow icon="navigate-circle-outline" title={t('Live tracking')} subtitle={order.live_tracking_enabled ? t('Tracker position and trail') : t('Map of the trip')} onPress={() => go('tracking')} />
      {manage && !isClosed(order.status) && <ListRow icon="calendar-outline" title={t('Dates and carrier notes')} subtitle={t('Change planned pickup/delivery dates or the notes the carrier gets')}
        onPress={() => router.push({ pathname: '/(workspace)/board/[id]/edit', params: { id: order.id } })} />}
      <ListRow icon="chatbubbles-outline" title={t('Customer messages')} subtitle={manage ? t('Read and reply to the customer') : t('Read the conversation with the customer')}
        onPress={() => router.push({ pathname: '/(workspace)/board/[id]/messages', params: { id: order.id } })} />
    </Card>

    {(sortedNotes.length > 0 || manage) && <><SectionHeader title={t('Internal notes')} />
      <Card style={{ gap: 12 }}>{sortedNotes.map(note => <View key={note.id} style={{ gap: 2 }}>
        <AppText>{note.pinned ? '📌 ' : ''}{note.content}</AppText>
        <AppText tone="caption">{[note.author, timeAgo(note.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
      {notes.length > sortedNotes.length && <AppText tone="caption">{t('{0} older notes are on the web admin.', [notes.length - sortedNotes.length])}</AppText>}
      {manage && <AddNote orderId={order.id} onRefresh={refresh} />}</Card></>}

    {activity.length > 0 && <><SectionHeader title={t('Activity')} />
      <Card style={{ gap: 12 }}>{activity.slice(0, 10).map(event => <View key={event.id} style={{ gap: 2 }}>
        <AppText>{event.description || words(event.event_type)}</AppText>
        <AppText tone="caption">{[event.actor_name, formatDateTime(event.created_at)].filter(Boolean).join(' · ')}</AppText>
      </View>)}
      {activity.length > 10 && <AppText tone="caption">{t('{0} older events are on the web admin.', [activity.length - 10])}</AppText>}</Card></>}

    {error && <Notice error message={error} />}
    <AppText tone="caption" style={{ textAlign: 'center' }}>{manage ? t('Odometer corrections and the carrier BOL review are on the web admin.') : t('You can view this order. Changes need the "Manage orders" permission.')}</AppText>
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
        {party.contact_phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => onOpen(telHref(party.contact_phone!))} />}
        {party.contact_email && <Button compact variant="ghost" title={t('Email')} icon="mail-outline" onPress={() => onOpen('mailto:' + party.contact_email)} />}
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
  const when = p.actual ? `${kind === 'pickup' ? t('Picked up') : t('Delivered')} ${formatDay(p.actual)}` : p.planned ? t('Planned {0}', [formatDay(p.planned)]) : t('No date yet');
  const where = p.address ?? place(p.city, p.province);
  return <Card style={{ gap: 8 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{title}</AppText><AppText tone="caption">{when}</AppText></View>
    <AppText tone="subheading">{place(p.city, p.province)}</AppText>
    {p.address && <AppText tone="muted" selectable>{p.address}</AppText>}
    {(p.name || p.phone) && <AppText>{[p.name, p.phone].filter(Boolean).join(' · ')}</AppText>}
    <View style={[styles.row, { flexWrap: 'wrap', gap: 4 }]}>
      {p.phone && <Button compact variant="ghost" title={t('Call')} icon="call-outline" onPress={() => onOpen(telHref(p.phone!))} />}
      {(p.address || p.city) && <Button compact variant="ghost" title={t('Map')} icon="navigate-outline" onPress={() => onOpen('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(where))} />}
    </View>
  </Card>;
}
