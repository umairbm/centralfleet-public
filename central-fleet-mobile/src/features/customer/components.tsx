import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, Pill, styles } from '../../components/ui';
import { colors, radius } from '../../design/theme';
import {
  addressShort, moneyCad, orderStatusLabel, orderStatusTone, orderStep, orderSteps, quoteStatusLabel, quoteStatusTone, quoteTotal,
  type CustomerOrder, type CustomerQuote,
} from '../../api/customer';
import { RouteLine } from '../loads/components';
import { formatDay, place, relativeDay, vehicleTitle } from '../../lib/format';

import { t, tn } from '../../i18n';
/** One order in a list: vehicle, VIN ending, lane and the dates that matter now. */
export function OrderCard({ order, company }: { order: CustomerOrder; company?: string | null }) {
  const from = place(order.pickup_city, order.pickup_province); const to = place(order.delivery_city, order.delivery_province);
  const delivered = order.status === 'delivered';
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open order {0}, {1}, {2}', [order.id, vehicleTitle(order), orderStatusLabel(order.status)])}
    onPress={() => router.push({ pathname: '/(workspace)/orders/[id]', params: { id: order.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <AppText tone="label" numberOfLines={1} style={{ flex: 1 }}>{order.id}{company ? ` · ${company}` : ''}</AppText>
        <Pill label={orderStatusLabel(order.status)} tone={orderStatusTone(order.status)} />
      </View>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText tone="subheading">{vehicleTitle(order)}</AppText>
          {order.vin && <AppText tone="caption">{t('VIN …{0}', [order.vin.slice(-8)])}</AppText>}
        </View>
        <Ionicons name="chevron-forward" color={colors.subtle} size={20} accessible={false} style={{ marginTop: 2 }} />
      </View>
      <RouteLine from={from} to={to}
        fromDate={relativeDay(order.actual_pickup_date ?? order.estimated_pickup_date)}
        toDate={delivered ? formatDay(order.actual_delivery_date) : relativeDay(order.estimated_delivery_date)} />
    </Card>
  </Pressable>;
}

/** Order placed → Pickup scheduled → In transit → Delivered (the web portal's steps). */
export function OrderSteps({ status }: { status: string }) {
  const step = orderStep(status);
  if (step === null) return null;
  return <View accessibilityLabel={t('Progress: {0}', [orderSteps[step]])} style={styles.tracker}>
    {orderSteps.map((label, index) => {
      const done = index <= step;
      return <View key={label} style={{ flex: 1, gap: 6 }}>
        <View style={[styles.trackerBar, { backgroundColor: done ? colors.brand : colors.border }]} />
        <AppText tone="caption" style={{ color: done ? colors.brandInk : colors.muted, fontWeight: index === step ? '700' : '400' }}>{label}</AppText>
      </View>;
    })}
  </View>;
}

export function QuoteCard({ quote }: { quote: CustomerQuote }) {
  const total = quoteTotal(quote); const count = quote.vehicles.length;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open quote {0}, {1}', [quote.id, quoteStatusLabel(quote.status)])}
    onPress={() => router.push({ pathname: '/(workspace)/quotes/[id]', params: { id: quote.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <AppText tone="label">{quote.id}</AppText>
        <Pill label={quoteStatusLabel(quote.status)} tone={quoteStatusTone(quote.status)} />
      </View>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText tone="subheading">{count === 1 ? vehicleTitle(quote.vehicles[0]) : (count ? tn(count, '{0} vehicle', '{0} vehicles') : t('No vehicles'))}</AppText>
          {total != null && <AppText style={{ fontWeight: '700' }}>{moneyCad(total)}</AppText>}
          {quote.status === 'sent_to_customer' && quote.valid_until && <AppText tone="caption">{t('Valid until {0}', [formatDay(quote.valid_until)])}</AppText>}
        </View>
        <Ionicons name="chevron-forward" color={colors.subtle} size={20} accessible={false} style={{ marginTop: 2 }} />
      </View>
      <RouteLine from={addressShort(quote.pickup_address)} to={addressShort(quote.delivery_address)} />
    </Card>
  </Pressable>;
}

/** Filter chips (one selected), the same control as the carrier Loads tab. */
export function FilterChips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange(value: T): void }) {
  // flexGrow 0: on a short page a horizontal ScrollView would otherwise grow into the free height and stretch the chips.
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }} accessibilityRole="tablist">
    {options.map(item => { const selected = value === item.value;
      return <Pressable key={item.value} accessibilityRole="tab" accessibilityLabel={t(item.label)} aria-selected={selected} onPress={() => onChange(item.value)}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: selected ? colors.deep : colors.border, backgroundColor: selected ? colors.deep : '#fff' }}>
        <AppText style={{ color: selected ? '#fff' : colors.neutral, fontWeight: '600', fontSize: 15 }}>{t(item.label)}</AppText>
      </Pressable>; })}
  </ScrollView>;
}
