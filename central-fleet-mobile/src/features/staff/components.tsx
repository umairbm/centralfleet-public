import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, Pill, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { carrierStatusTone, staffStatusLabel, staffStatusTone, telHref, words, type StaffCarrier, type StaffOrder } from '../../api/staff';
import { RouteLine } from '../loads/components';
import { formatDay, place, relativeDay, vehicleTitle } from '../../lib/format';

import { t, tn } from '../../i18n';
/** One order on the board: who, what, where and the date that matters now. */
export function StaffOrderCard({ order }: { order: StaffOrder }) {
  const delivered = order.status === 'delivered'; const label = staffStatusLabel(order);
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open order {0}, {1}, {2}', [order.id, vehicleTitle(order), label])}
    onPress={() => router.push({ pathname: '/(workspace)/board/[id]', params: { id: order.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <AppText tone="label" numberOfLines={1} style={{ flex: 1 }}>{order.id}</AppText>
        {(order.open_exceptions ?? 0) > 0 && <Pill label={t('Exception')} tone="danger" icon="alert-circle" />}
        <Pill label={label} tone={staffStatusTone(order.status)} />
      </View>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText tone="subheading">{vehicleTitle(order)}</AppText>
          <AppText tone="caption" numberOfLines={1}>{order.customer_name ?? t('No customer')} · {order.carrier_name ?? t('No carrier yet')}</AppText>
        </View>
        <Ionicons name="chevron-forward" color={colors.subtle} size={20} accessible={false} style={{ marginTop: 2 }} />
      </View>
      <RouteLine from={place(order.pickup_city, order.pickup_province)} to={place(order.delivery_city, order.delivery_province)}
        fromDate={relativeDay(order.actual_pickup_date ?? order.estimated_pickup_date)}
        toDate={delivered ? formatDay(order.actual_delivery_date) : relativeDay(order.estimated_delivery_date)} />
    </Card>
  </Pressable>;
}

/** A carrier in the directory: status, where they are, how busy, and one-tap call. */
export function CarrierCard({ carrier, onError }: { carrier: StaffCarrier; onError(message: string): void }) {
  const home = carrier.city || carrier.province ? place(carrier.city, carrier.province) : null;
  // The card opens the carrier; the Call button sits beside that button, not inside it (no nested buttons).
  return <Card style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Open carrier {0}', [carrier.company_name])} style={({ pressed }) => [{ gap: 8 }, pressed && { opacity: 0.85 }]}
      onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: carrier.id, name: carrier.company_name } })}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <AppText tone="subheading" numberOfLines={1} style={{ flex: 1 }}>{carrier.company_name}</AppText>
        <Pill label={words(carrier.status)} tone={carrierStatusTone(carrier.status)} />
      </View>
      <AppText tone="caption" numberOfLines={2}>
        {[home, tn(carrier.active_loads, '{0} active load', '{0} active loads'), carrier.star_rating != null ? `${carrier.star_rating.toFixed(1)} ★` : null,
          carrier.insurance_status === 'expired' ? t('Insurance expired') : null].filter(Boolean).join(' · ')}
      </AppText>
    </Pressable>
    {(carrier.contact_name || carrier.contact_phone) && <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText style={{ flex: 1 }} numberOfLines={1}>{[carrier.contact_name, carrier.contact_phone].filter(Boolean).join(' · ')}</AppText>
      {carrier.contact_phone && <Button compact title={t('Call')} icon="call-outline" variant="ghost"
        onPress={() => void Linking.openURL(telHref(carrier.contact_phone!)).catch(() => onError(t('This device cannot place calls.')))} />}
    </View>}
  </Card>;
}
