import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, StatusPill, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import type { LoadSummary } from '../../api/contracts';
import { place, relativeDay, vehicleTitle } from '../../lib/format';

import { t } from '../../i18n';
export function RouteLine({ from, to, fromDate, toDate }: { from: string; to: string; fromDate?: string | null; toDate?: string | null }) {
  return <View style={{ gap: 0 }}>
    <View style={styles.row}>
      <View style={{ width: 18, alignItems: 'center' }}><View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: colors.success, backgroundColor: colors.surface }} /></View>
      <AppText style={{ flex: 1 }} numberOfLines={1}>{from}</AppText>
      {fromDate && <AppText tone="caption">{fromDate}</AppText>}
    </View>
    <View style={{ width: 18, alignItems: 'center' }}><View style={{ width: 2, height: 14, borderRadius: 1, backgroundColor: colors.border }} /></View>
    <View style={styles.row}>
      <View style={{ width: 18, alignItems: 'center' }}><Ionicons name="location" size={16} color={colors.deep} accessible={false} /></View>
      <AppText style={{ flex: 1 }} numberOfLines={1}>{to}</AppText>
      {toDate && <AppText tone="caption">{toDate}</AppText>}
    </View>
  </View>;
}

export function LoadCard({ load }: { load: LoadSummary }) {
  const from = place(load.pickup_city, load.pickup_province); const to = place(load.delivery_city, load.delivery_province);
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open load {0}, {1} to {2}', [load.id, load.pickup_city, load.delivery_city])}
    onPress={() => router.push({ pathname: '/(workspace)/loads/[id]', params: { id: load.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="label">{load.id}</AppText><StatusPill status={load.status} /></View>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <AppText tone="subheading" style={{ flex: 1 }}>{vehicleTitle(load)}</AppText>
        <Ionicons name="chevron-forward" color={colors.subtle} size={20} accessible={false} style={{ marginTop: 2 }} />
      </View>
      <RouteLine from={from} to={to} fromDate={relativeDay(load.estimated_pickup_date)} toDate={relativeDay(load.estimated_delivery_date)} />
    </Card>
  </Pressable>;
}
