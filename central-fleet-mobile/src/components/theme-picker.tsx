import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { THEMES, colors, radius, useTheme } from '../design/theme';
import { chooseTheme } from '../design/theme-storage';
import { t } from '../i18n';

/** Graphite / Midnight / Copper. Saved on the phone; every screen uses the chosen colours. */
export function ThemePicker({ disabled }: { disabled?: boolean }) {
  const current = useTheme();
  return <View accessibilityRole="radiogroup" accessibilityLabel={t('App colours')} style={{ flexDirection: 'row', gap: 10, opacity: disabled ? 0.5 : 1 }}>
    {THEMES.map(item => {
      const selected = item.value === current; const [surface, action, page] = item.swatch;
      return <Pressable key={item.value} accessibilityRole="radio" accessibilityLabel={t(item.label)} aria-checked={selected} aria-disabled={disabled} disabled={disabled}
        onPress={() => void chooseTheme(item.value)}
        style={({ pressed }) => [{ flex: 1, padding: 8, gap: 8, borderRadius: radius.md, borderWidth: 2, backgroundColor: colors.surface,
          borderColor: selected ? colors.brand : colors.border }, pressed && { opacity: 0.8 }]}>
        <View style={{ height: 40, borderRadius: radius.sm, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flex: 3, backgroundColor: surface }} />
          <View style={{ flex: 1, backgroundColor: action }} />
          <View style={{ flex: 1, backgroundColor: page }} />
          {selected && <View style={{ position: 'absolute', top: 4, left: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark-circle" size={20} color={surface} accessible={false} />
          </View>}
        </View>
        <Text numberOfLines={1} style={{ fontSize: 14, minHeight: 20, textAlign: 'center', fontWeight: selected ? '700' : '600', color: selected ? colors.ink : colors.muted }}>{t(item.label)}</Text>
      </Pressable>;
    })}
  </View>;
}
