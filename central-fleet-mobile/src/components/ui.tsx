import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextProps, type ViewProps } from 'react-native';
import { colors } from '../design/theme';

export function AppText({ tone = 'body', style, ...props }: TextProps & { tone?: 'title' | 'heading' | 'body' | 'muted' | 'label' }) {
  return <Text {...props} style={[styles.text, styles[tone], style]} />;
}
export function Card({ style, ...props }: ViewProps) { return <View {...props} style={[styles.card, style]} />; }
export function Button({ title, onPress, secondary = false, busy = false, disabled = false }: {
  title: string; onPress: () => void; secondary?: boolean; busy?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} onPress={onPress}
    disabled={disabled || busy} style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || disabled || busy) && { opacity: 0.6 }]}>
    {busy ? <ActivityIndicator color={secondary ? colors.brand : '#fff'} /> : <Text style={[styles.buttonText, secondary && { color: colors.deep }]}>{title}</Text>}
  </Pressable>;
}
export function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return <View accessibilityRole={error ? 'alert' : undefined} style={[styles.notice, error && { backgroundColor: '#fff0ed' }]}>
    <AppText style={{ color: error ? colors.danger : colors.deep }}>{message}</AppText>
  </View>;
}
export const styles = StyleSheet.create({
  text: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  title: { fontSize: 32, lineHeight: 39, fontWeight: '800', letterSpacing: -1 },
  heading: { fontSize: 21, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  body: {}, muted: { color: colors.muted }, label: { fontSize: 12, lineHeight: 18, fontWeight: '700', letterSpacing: 1.4, color: colors.muted },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 20, gap: 12 },
  button: { minHeight: 56, borderRadius: 14, paddingHorizontal: 20, paddingVertical: 14, backgroundColor: colors.brand, justifyContent: 'center', alignItems: 'center' },
  secondary: { backgroundColor: colors.pale }, buttonText: { fontSize: 16, fontWeight: '700', color: '#fff', textAlign: 'center' },
  notice: { padding: 16, borderRadius: 14, backgroundColor: colors.pale },
  page: { flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center', padding: 22, gap: 22 },
  input: { minHeight: 56, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: colors.ink, backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
