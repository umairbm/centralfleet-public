import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, styles } from './ui';
import { colors, themed } from '../design/theme';
import { calendarMonth } from './calendar-dates';
import { formatDay, localToday } from '../lib/format';

import { t } from '../i18n';
export function DateField({ label, value, onChange, disabled = false, minimumDate }: {
  label: string; value: string; onChange(value: string): void; disabled?: boolean; minimumDate?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return { year: today.getFullYear(), month: today.getMonth() };
  });
  const calendar = calendarMonth(month.year, month.month);
  const today = localToday();
  function open() {
    const now = new Date();
    const initial = value || minimumDate;
    setMonth(initial ? { year: Number(initial.slice(0, 4)), month: Number(initial.slice(5, 7)) - 1 }
      : { year: now.getFullYear(), month: now.getMonth() });
    setVisible(true);
  }
  function move(offset: number) {
    setMonth(current => {
      const next = current.month + offset;
      return { year: current.year + Math.floor(next / 12), month: ((next % 12) + 12) % 12 };
    });
  }
  return <View style={{ gap: 8 }}>
    <AppText tone="muted">{label}</AppText>
    <Pressable accessibilityRole="button" accessibilityLabel={t('{0}: {1}. Open calendar', [label, value || t('Choose date')])}
      aria-disabled={disabled} aria-expanded={visible && !disabled} disabled={disabled} onPress={open}
      style={[styles.input, fieldStyles.field, disabled && { opacity: 0.6 }]}>
      <AppText style={{ flex: 1, color: value ? colors.ink : colors.subtle }}>{value ? formatDay(value, '') : t('Choose date')}</AppText>
      <Ionicons name="calendar-outline" size={22} color={colors.muted} accessible={false} />
    </Pressable>
    <Modal visible={visible && !disabled} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={fieldStyles.backdrop}>
        <ScrollView style={fieldStyles.panel} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <View accessibilityViewIsModal style={{ gap: 12 }}>
            <AppText tone="heading">{label}</AppText>
            <View style={fieldStyles.navigation}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Previous month')} style={fieldStyles.arrow} onPress={() => move(-1)}><Ionicons name="chevron-back" size={22} color={colors.brandInk} accessible={false} /></Pressable>
              <AppText testID="calendar-month" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'center', fontWeight: '700' }}>{calendar.title}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Next month')} style={fieldStyles.arrow} onPress={() => move(1)}><Ionicons name="chevron-forward" size={22} color={colors.brandInk} accessible={false} /></Pressable>
            </View>
            <View style={fieldStyles.grid}>
              {[t('Sun'), t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat')].map(day => <View key={day} style={fieldStyles.cell}><AppText style={{ fontSize: 12 }} tone="muted">{day}</AppText></View>)}
              {calendar.days.map((date, index) => {
                const blocked = Boolean(date && minimumDate && date < minimumDate);
                const selected = date === value; const isToday = date === today;
                return date ? <Pressable key={date} accessibilityRole="button" accessibilityLabel={date}
                  aria-selected={selected} aria-disabled={blocked} disabled={blocked}
                  onPress={() => { onChange(date); setVisible(false); }}
                  style={[fieldStyles.cell, isToday && !selected && fieldStyles.today, selected && { backgroundColor: colors.brand }, blocked && { opacity: 0.3 }]}>
                  <AppText style={selected ? { color: '#fff', fontWeight: '700' } : isToday ? { color: colors.brand, fontWeight: '700' } : undefined}>{Number(date.slice(-2))}</AppText>
                </Pressable> : <View key={`empty-${index}`} style={fieldStyles.cell} />;
              })}
            </View>
            {minimumDate && <AppText tone="caption">{t('Earliest date: {0}', [formatDay(minimumDate, '')])}</AppText>}
            <Button title={t('Cancel')} secondary onPress={() => setVisible(false)} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  </View>;
}

const makeFieldStyles = () => StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 15, 15, 0.5)', justifyContent: 'center', alignItems: 'center', padding: 12 },
  panel: { width: '100%', maxWidth: 420, maxHeight: '90%', flexGrow: 0, backgroundColor: '#fff', borderRadius: 20 },
  navigation: { flexDirection: 'row', alignItems: 'center' },
  arrow: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale, borderRadius: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285714%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  today: { borderWidth: 1.5, borderColor: colors.brand },
});
const fieldStyles = makeFieldStyles();
themed(() => { Object.assign(fieldStyles, makeFieldStyles()); });
