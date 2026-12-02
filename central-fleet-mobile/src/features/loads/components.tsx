import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { statusLabel, type LoadSummary } from '../../api/contracts';

export function LoadCard({ load }: { load: LoadSummary }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open load ${load.id}, ${load.pickup_city} to ${load.delivery_city}`}
    onPress={() => router.push({ pathname: '/(workspace)/loads/[id]', params: { id: load.id } })}>
    <Card><View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><AppText tone="label">{load.id}</AppText>
      <View style={{ borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: load.status === 'in_transit' ? colors.pale : colors.amberPale }}>
        <AppText style={{ fontSize: 12, fontWeight: '700', color: load.status === 'in_transit' ? colors.deep : colors.amber }}>{statusLabel(load.status)}</AppText></View></View>
      <AppText tone="heading">{[load.year, load.make, load.model].filter(Boolean).join(' ') || 'Vehicle details pending'}</AppText>
      <View style={styles.row}><Ionicons name="radio-button-on" color={colors.brand} size={16} /><AppText style={{ flex: 1 }}>{load.pickup_city}, {load.pickup_province}</AppText></View>
      <View style={styles.row}><Ionicons name="location-outline" color={colors.muted} size={18} /><AppText style={{ flex: 1 }}>{load.delivery_city}, {load.delivery_province}</AppText><Ionicons name="arrow-forward" color={colors.brand} size={20} /></View>
    </Card></Pressable>;
}
