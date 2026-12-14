import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewProps, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, shadow, themed, tones, type Tone } from '../design/theme';
import { loadStage, loadStages, statusLabel, statusTone } from '../api/contracts';

import { t } from '../i18n';
export type IconName = ComponentProps<typeof Ionicons>['name'];

export function AppText({ tone = 'body', style, ...props }: TextProps & { tone?: 'title' | 'heading' | 'subheading' | 'body' | 'muted' | 'label' | 'caption' }) {
  return <Text {...props} style={[styles.text, styles[tone], style]} />;
}

export function Card({ style, ...props }: ViewProps) { return <View {...props} style={[styles.card, style]} />; }

/** Midnight brand card for a screen's headline numbers or next step. Decorative glow only; content sits above it. */
export function HeroCard({ style, children, ...props }: ViewProps) {
  return <View {...props} style={[styles.card, styles.hero, style]}>
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.heroGlow} />
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.heroGlowSmall} />
    {children}
  </View>;
}

/** A tappable number tile inside a HeroCard. */
export function HeroStat({ value, label, onPress, a11yLabel, alert, icon, style }: {
  value: ReactNode; label: string; onPress(): void; a11yLabel: string; alert?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={a11yLabel} onPress={onPress}
    style={({ pressed }) => [styles.heroStat, pressed && { backgroundColor: colors.deepPressed }, style]}>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 6 }]}>
      <Text style={[styles.heroValue, alert && { color: colors.dangerOnDeep }]}>{value}</Text>
      {icon && <Ionicons name={icon} size={18} color={alert ? colors.dangerOnDeep : colors.onDeep} accessible={false} />}
    </View>
    <Text style={styles.heroLabel} numberOfLines={2}>{label}</Text>
  </Pressable>;
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({ title, onPress, secondary = false, variant, busy = false, disabled = false, icon, compact = false, style, testID }: {
  title: string; onPress: () => void; secondary?: boolean; variant?: ButtonVariant; busy?: boolean; disabled?: boolean;
  icon?: IconName; compact?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const kind = variant ?? (secondary ? 'secondary' : 'primary');
  const palette = buttonPalette()[kind];
  const inactive = disabled || busy;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} aria-disabled={inactive} aria-busy={busy} onPress={onPress}
    disabled={inactive} style={({ pressed }) => [styles.button, compact && styles.buttonCompact, { backgroundColor: palette.bg, borderColor: palette.border },
      kind === 'primary' && !inactive && !compact && { boxShadow: shadow.button },
      pressed && { backgroundColor: palette.pressed, borderColor: palette.pressed }, disabled && !busy && { opacity: 0.45 }, style]}>
    {busy ? <ActivityIndicator color={palette.fg} accessibilityElementsHidden /> : icon ? <Ionicons name={icon} size={compact ? 18 : 20} color={palette.fg} accessible={false} /> : null}
    <Text numberOfLines={2} style={[styles.buttonText, compact && { fontSize: 15 }, { color: palette.fg }]}>{title}</Text>
  </Pressable>;
}
const buttonPalette = (): Record<ButtonVariant, { bg: string; fg: string; border: string; pressed: string }> => ({
  primary: { bg: colors.brand, fg: '#fff', border: colors.brand, pressed: colors.brandPressed },
  secondary: { bg: colors.pale, fg: colors.brandInk, border: colors.pale, pressed: colors.palePressed },
  danger: { bg: colors.dangerPale, fg: colors.danger, border: colors.dangerPale, pressed: '#fadada' },
  ghost: { bg: colors.surface, fg: colors.brandInk, border: colors.border, pressed: colors.divider },
});

export function IconButton({ icon, label, onPress, disabled, color = colors.muted }: { icon: IconName; label: string; onPress(): void; disabled?: boolean; color?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.divider }, disabled && { opacity: 0.4 }]}>
    <Ionicons name={icon} size={20} color={color} accessible={false} />
  </Pressable>;
}

const noticeIcons: Record<Tone, IconName> = { success: 'checkmark-circle', info: 'information-circle', warning: 'alert-circle', danger: 'warning', neutral: 'information-circle-outline' };
export function Notice({ message, error = false, tone, title, children }: { message: string; error?: boolean; tone?: Tone; title?: string; children?: ReactNode }) {
  const kind = tone ?? (error ? 'danger' : 'success');
  const palette = tones[kind];
  return <View accessibilityRole={kind === 'danger' ? 'alert' : undefined} style={[styles.notice, { backgroundColor: palette.bg }]}>
    <Ionicons name={noticeIcons[kind]} size={20} color={palette.fg} accessible={false} style={{ marginTop: 2 }} />
    <View style={{ flex: 1, gap: 2 }}>
      {title && <AppText style={{ color: palette.fg, fontWeight: '700' }}>{title}</AppText>}
      <AppText style={{ color: palette.fg, fontSize: 15, lineHeight: 22 }}>{message}</AppText>
      {children}
    </View>
  </View>;
}

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const palette = tones[tone];
  return <View style={[styles.pill, { backgroundColor: palette.bg }]}>
    {icon && <Ionicons name={icon} size={13} color={palette.fg} accessible={false} />}
    <Text style={[styles.pillText, { color: palette.fg }]}>{t(label)}</Text>
  </View>;
}
export function StatusPill({ status }: { status: string }) {
  return <Pill label={statusLabel(status)} tone={statusTone(status)} icon={status === 'delivered' ? 'checkmark' : undefined} />;
}

export function Segmented<T extends string>({ options, value, onChange, disabled, label }: {
  options: { value: T; label: string; icon?: IconName }[]; value: T | null; onChange(value: T): void; disabled?: boolean; label: string;
}) {
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, disabled && { opacity: 0.5 }]}>
    {options.map(option => {
      const selected = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={t(option.label)} aria-checked={selected} aria-disabled={disabled} disabled={disabled}
        onPress={() => onChange(option.value)} style={[styles.segment, selected && styles.segmentSelected]}>
        {option.icon && <Ionicons name={option.icon} size={18} color={selected ? colors.brandInk : colors.muted} accessible={false} />}
        <Text style={[styles.segmentText, selected && { color: colors.ink }]}>{t(option.label)}</Text>
      </Pressable>;
    })}
  </View>;
}

export function Checkbox({ label, checked, onPress, disabled, description, a11yLabel }: { label: string; checked: boolean; onPress(): void; disabled?: boolean; description?: string; a11yLabel?: string }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={a11yLabel ?? label} aria-checked={checked} aria-disabled={disabled} onPress={onPress} disabled={disabled}
    style={[styles.checkRow, disabled && { opacity: 0.5 }]}>
    <View style={[styles.checkBox, checked && { backgroundColor: colors.brand, borderColor: colors.brand }]}>
      {checked && <Ionicons name="checkmark" size={18} color="#fff" accessible={false} />}
    </View>
    <View style={{ flex: 1 }}><AppText>{label}</AppText>{description && <AppText tone="caption">{description}</AppText>}</View>
  </Pressable>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return <View style={{ gap: 6 }}>
    <AppText style={styles.fieldLabel}>{label}</AppText>
    {children}
    {error ? <AppText tone="caption" style={{ color: colors.danger }}>{error}</AppText> : hint ? <AppText tone="caption">{hint}</AppText> : null}
  </View>;
}
export function TextField({ label, hint, error, style, onFocus, onBlur, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const [focused, setFocused] = useState(false);
  return <Field label={label} hint={hint} error={error}>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.subtle} {...props}
      onFocus={event => { setFocused(true); onFocus?.(event); }} onBlur={event => { setFocused(false); onBlur?.(event); }}
      style={[styles.input, focused && styles.inputFocused, props.multiline && { minHeight: 96, textAlignVertical: 'top' }, props.editable === false && { backgroundColor: colors.divider, color: colors.muted }, error ? { borderColor: colors.danger } : null, style]} />
  </Field>;
}

export function ScreenHeader({ eyebrow, title, subtitle, right }: { eyebrow?: string; title: string; subtitle?: string | null; right?: ReactNode }) {
  return <View style={[styles.row, { alignItems: 'flex-end' }]}>
    <View style={{ flex: 1, gap: 4 }}>
      {eyebrow && <AppText tone="label">{eyebrow}</AppText>}
      <AppText tone="title" accessibilityRole="header">{title}</AppText>
      {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
    </View>
    {right}
  </View>;
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return <View style={[styles.row, { justifyContent: 'space-between' }]}><AppText tone="subheading" accessibilityRole="header">{title}</AppText>{action}</View>;
}

export function EmptyState({ icon, title, message, action }: { icon: IconName; title: string; message: string; action?: ReactNode }) {
  return <View style={styles.empty}>
    <View style={styles.emptyIcon}><Ionicons name={icon} size={28} color={colors.brandInk} accessible={false} /></View>
    <AppText tone="subheading" style={{ textAlign: 'center' }}>{title}</AppText>
    <AppText tone="muted" style={{ textAlign: 'center' }}>{message}</AppText>
    {action}
  </View>;
}

export function Skeleton({ width = '100%', height = 16, style }: { width?: ViewStyle['width']; height?: number; style?: StyleProp<ViewStyle> }) {
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ width, height, borderRadius: radius.sm, backgroundColor: colors.border, opacity: pulse }, style]} />;
}
export function CardSkeleton() {
  return <Card accessibilityLabel={t('Loading')} style={{ gap: 14 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><Skeleton width={90} height={12} /><Skeleton width={96} height={22} /></View>
    <Skeleton width="70%" height={22} /><Skeleton width="55%" /><Skeleton width="60%" />
  </Card>;
}

/** Accepted → Picked up → Delivered. Hidden for loads off the normal path (on hold, cancelled). */
export function ProgressTracker({ status }: { status: string }) {
  const stage = loadStage(status);
  if (stage === null) return null;
  return <View accessibilityLabel={t('Progress: {0}', [stage < 0 ? t('awaiting acceptance') : t(loadStages[stage])])} style={styles.tracker}>
    {loadStages.map((label, index) => {
      const done = index <= stage; const current = index === stage + 1;
      return <View key={label} style={{ flex: 1, gap: 6 }}>
        <View style={[styles.trackerBar, { backgroundColor: done ? colors.brand : current ? colors.brandSoft : colors.border }]} />
        <AppText tone="caption" style={{ color: done ? colors.brandInk : colors.muted, fontWeight: done || current ? '700' : '400' }}>{t(label)}</AppText>
      </View>;
    })}
  </View>;
}

export function ListRow({ icon, title, subtitle, onPress, right, disabled }: { icon?: IconName; title: string; subtitle?: string; onPress?: () => void; right?: ReactNode; disabled?: boolean }) {
  const body = <>
    {icon && <View style={styles.rowIcon}><Ionicons name={icon} size={20} color={colors.brandInk} accessible={false} /></View>}
    <View style={{ flex: 1 }}><AppText style={{ fontWeight: '600' }} numberOfLines={2}>{title}</AppText>{subtitle && <AppText tone="caption" numberOfLines={2}>{subtitle}</AppText>}</View>
    {right ?? (onPress && <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />)}
  </>;
  if (!onPress) return <View style={styles.listRow}>{body}</View>;
  const label = subtitle ? `${title}, ${subtitle}` : title;
  if (!right) return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.divider }, disabled && { opacity: 0.5 }]}>{body}</Pressable>;
  // Whatever sits on the right (often its own button, e.g. Delete) stays outside the row's button:
  // a button inside a button is invalid and the inner one could not be pressed on its own.
  return <View style={[styles.listRow, { paddingVertical: 0 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.listRow, { flex: 1 }, pressed && { backgroundColor: colors.divider }, disabled && { opacity: 0.5 }]}>
      {icon && <View style={styles.rowIcon}><Ionicons name={icon} size={20} color={colors.brandInk} accessible={false} /></View>}
      <View style={{ flex: 1 }}><AppText style={{ fontWeight: '600' }} numberOfLines={2}>{title}</AppText>{subtitle && <AppText tone="caption" numberOfLines={2}>{subtitle}</AppText>}</View>
    </Pressable>
    {right}
  </View>;
}

export function ConfirmDialog({ visible, title, message, confirmLabel, destructive, busy, disabled, onConfirm, onCancel, children }: {
  visible: boolean; title: string; message: string; confirmLabel: string; destructive?: boolean; busy?: boolean; disabled?: boolean; onConfirm(): void; onCancel(): void;
  /** Extra fields between the message and the buttons (a reason, notify switches, an error). */
  children?: ReactNode;
}) {
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.backdrop}>
      <View accessibilityViewIsModal style={styles.dialog} testID="confirm-dialog">
        <AppText tone="heading" accessibilityRole="header">{title}</AppText>
        <AppText tone="muted">{message}</AppText>
        {children}
        <Button title={confirmLabel} variant={destructive ? 'danger' : 'primary'} busy={busy} disabled={disabled} onPress={onConfirm} />
        <Button title={t('Cancel')} variant="ghost" disabled={busy} onPress={onCancel} />
      </View>
    </View>
  </Modal>;
}

export function StepTitle({ number, title, done }: { number: number; title: string; done?: boolean }) {
  return <View style={styles.row}>
    <View style={[styles.stepBadge, done && { backgroundColor: colors.brand }]}>
      {done ? <Ionicons name="checkmark" size={16} color="#fff" accessible={false} /> : <Text style={{ color: colors.brandInk, fontWeight: '800' }}>{number}</Text>}
    </View>
    <AppText tone="subheading" accessibilityRole="header" style={{ flex: 1 }}>{title}</AppText>
  </View>;
}

// Built from the current theme; rebuilt in place (same object) when the theme changes.
const makeStyles = () => StyleSheet.create({
  text: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 },
  heading: { fontSize: 20, lineHeight: 27, fontWeight: '700', letterSpacing: -0.3 },
  subheading: { fontSize: 17, lineHeight: 23, fontWeight: '700', letterSpacing: -0.2 },
  body: {}, muted: { color: colors.muted },
  label: { fontSize: 12, lineHeight: 17, fontWeight: '700', letterSpacing: 0.7, color: colors.subtle, textTransform: 'uppercase' },
  caption: { fontSize: 13, lineHeight: 18, color: colors.muted },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.xl, padding: 18, gap: 12, boxShadow: shadow.card },
  hero: { backgroundColor: colors.deep, borderColor: colors.deep, overflow: 'hidden', boxShadow: shadow.hero },
  heroGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, right: -100, top: -120, backgroundColor: colors.glow, opacity: 0.22 },
  heroGlowSmall: { position: 'absolute', width: 120, height: 120, borderRadius: 60, left: -50, bottom: -70, backgroundColor: colors.glowAlt, opacity: 0.14 },
  heroStat: { padding: 12, gap: 2, borderRadius: radius.md, backgroundColor: colors.deepRaised, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  heroValue: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6, color: '#fff' },
  heroLabel: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: colors.onDeep },
  button: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  buttonCompact: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  secondary: { backgroundColor: colors.pale }, buttonText: { fontSize: 16, fontWeight: '700', color: '#fff', textAlign: 'center', flexShrink: 1, letterSpacing: 0.1 },
  iconButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.md },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  segmented: { flexDirection: 'row', backgroundColor: colors.neutralPale, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 46, flexDirection: 'row', gap: 6, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentSelected: { backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 20, 20, 0.12)' },
  segmentText: { fontSize: 15, fontWeight: '700', color: colors.muted },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
  checkBox: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.neutral },
  page: { flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 18 },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.ink, backgroundColor: colors.surface },
  inputFocused: { borderColor: colors.brand, boxShadow: `0 0 0 3px ${colors.focusRing}` },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32, paddingHorizontal: 16 },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  tracker: { flexDirection: 'row', gap: 8 },
  trackerBar: { height: 6, borderRadius: 3 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  rowIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 15, 15, 0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, backgroundColor: colors.surface, borderRadius: radius.xl, padding: 22, gap: 12, boxShadow: shadow.raised },
  stepBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
});
export const styles = makeStyles();
themed(() => { Object.assign(styles, makeStyles()); });
