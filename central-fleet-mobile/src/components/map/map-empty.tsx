import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../ui';
import { colors, radius } from '../../design/theme';

import { t } from '../../i18n';
export function MapEmpty({ height, message = t('No saved locations to show yet.') }: { height: number; message?: string }) {
  return <View style={{ height, borderRadius: radius.lg, backgroundColor: colors.divider, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20 }}>
    <Ionicons name="map-outline" size={28} color={colors.subtle} accessible={false} />
    <AppText tone="muted" style={{ textAlign: 'center' }}>{message}</AppText>
  </View>;
}
