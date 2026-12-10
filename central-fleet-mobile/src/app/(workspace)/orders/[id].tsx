import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, ListRow, Notice, Pill, SectionHeader, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useCustomerOrder, useOrderActivity } from '../../../features/customer/queries';
import { ActivitySection, OrderDocumentsSection, OrderPricingCard } from '../../../features/customer/order-extras-section';
import { OrderSteps } from '../../../features/customer/components';
import {
  canRequestChange, orderBanner, orderStatusLabel, orderStatusTone, type CustomerOrder,
} from '../../../api/customer';
import { formatDay, place, vehicleTitle } from '../../../lib/format';

import { t } from '../../../i18n';
const words = (value: string | null) => value ? value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(/\bSuv\b/g, 'SUV') : null;

/** One order as the customer sees it on the web portal: status, vehicle, both stops, price and documents. */
export default function OrderDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useCustomerOrder(id);
  const [error, setError] = useState<string | null>(null); const [showActivity, setShowActivity] = useState(false);
  const activity = useOrderActivity(id, showActivity);
  function call(phone: string) { setError(null); void Linking.openURL('tel:' + phone.replace(/[^+\d]/g, '')).catch(e => setError(errorMessage(e))); }
  function refresh() { void detail.refetch(); if (showActivity) void activity.refetch(); }

  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Order') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (detail.isError || !detail.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Order') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : t('This order could not be found.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void detail.refetch()} />} /></ScrollView>;

  const { order } = detail.data;
  const banner = orderBanner(order, formatDay);
  const specs = [words(order.vehicle_type), words(order.condition), order.transport_type ? `${words(order.transport_type)} transport` : null].filter(Boolean).join(' · ');
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={refresh} tintColor={colors.brand} />}>
    <Stack.Screen options={{ title: order.id }} />
    <Notice tone={banner.tone} title={banner.title} message={banner.message} />
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{order.id}</AppText><Pill label={orderStatusLabel(order.status)} tone={orderStatusTone(order.status)} /></View>
      <AppText tone="heading">{vehicleTitle(order)}</AppText>
      {order.vin && <AppText selectable>{t('VIN {0}', [order.vin])}</AppText>}
      {specs.length > 0 && <AppText tone="muted">{specs}</AppText>}
      {order.condition === 'non_running' && <View style={styles.row}><Pill label={t('Non-running')} tone="danger" /></View>}
      <OrderSteps status={order.status} />
    </Card>

    {order.live_tracking_enabled && ['dispatched', 'in_transit', 'delivered'].includes(order.status) && <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="navigate-outline" title={order.status === 'delivered' ? t('Route taken') : t('Where is my vehicle')} subtitle={t('Live position on a map')}
        onPress={() => router.push({ pathname: '/(workspace)/orders/[id]/tracking', params: { id: order.id } })} />
    </Card>}
    <Stop title={t('Pickup')} order={order} kind="pickup" onCall={call} />
    <Stop title={t('Delivery')} order={order} kind="delivery" onCall={call} />

    {error && <Notice error message={error} />}
    <OrderPricingCard order={order} />
    <OrderDocumentsSection order={order} />

    <SectionHeader title={t('Questions and changes')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      <ListRow icon="chatbubbles-outline" title={t('Messages')} subtitle={t('Write to our team or ask for an update')}
        onPress={() => router.push({ pathname: '/(workspace)/orders/[id]/messages', params: { id: order.id } })} />
      {canRequestChange(order.status) && <ListRow icon="create-outline" title={t('Change or cancel')} subtitle={t('Ask us to change dates or details, or to cancel')}
        onPress={() => router.push({ pathname: '/(workspace)/orders/[id]/change', params: { id: order.id } })} />}
    </Card>
    <ActivitySection query={activity} open={showActivity} onOpen={() => setShowActivity(true)} />
    <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Ordered {0} · Or email orders@centralfleet.ca with the order number.', [formatDay(order.created_at)])}</AppText>
  </ScrollView>;
}

function Stop({ title, order, kind, onCall }: { title: string; order: CustomerOrder; kind: 'pickup' | 'delivery'; onCall(phone: string): void }) {
  const p = kind === 'pickup'
    ? { address: order.pickup_address, city: order.pickup_city, province: order.pickup_province, name: order.pickup_contact_name, phone: order.pickup_contact_phone,
      planned: order.estimated_pickup_date, actual: order.actual_pickup_date }
    : { address: order.delivery_address, city: order.delivery_city, province: order.delivery_province, name: order.delivery_contact_name, phone: order.delivery_contact_phone,
      planned: order.estimated_delivery_date, actual: order.actual_delivery_date };
  const when = p.actual ? `${kind === 'pickup' ? t('Picked up') : t('Delivered')} ${formatDay(p.actual)}` : p.planned ? t('Planned {0}', [formatDay(p.planned)]) : t('Date to be confirmed');
  return <Card style={{ gap: 8 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{title}</AppText><AppText tone="caption">{when}</AppText></View>
    <AppText tone="subheading">{place(p.city, p.province)}</AppText>
    {p.address && <AppText tone="muted" selectable>{p.address}</AppText>}
    {(p.name || p.phone) && <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText style={{ flex: 1 }}>{[p.name, p.phone].filter(Boolean).join(' · ')}</AppText>
      {p.phone && <Button compact title={t('Call')} icon="call-outline" variant="ghost" onPress={() => onCall(p.phone!)} />}
    </View>}
  </Card>;
}
