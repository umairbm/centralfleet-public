// Exceptions on one staff order: the list on the order screen and the pieces the report/resolve
// screens share. Rules and wording come from api/staff.ts (the web order page's playbooks).
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, Pill, SectionHeader, styles } from '../../components/ui';
import { colors, radius } from '../../design/theme';
import {
  canReportException, exceptionTypeLabel, isBlockingException, SEVERITY_LABEL, severityTone, words,
  type OrderException, type StaffOrderDetail,
} from '../../api/staff';
import { formatDateTime, timeAgo } from '../../lib/format';

import { labels, t } from '../../i18n';

const REPORTED_BY: Record<string, string> = labels({ admin: 'Staff', carrier: 'Carrier', customer: 'Customer', system: 'System' });
const RESOLUTION_LABEL: Record<string, string> = labels({
  replace_carrier: 'Carrier replaced', reassigned_carrier: 'Carrier reassigned', rate_adjustment: 'Rate adjusted', rate_adjusted: 'Rate adjusted',
  rate_waived: 'Rate waived', damage_claim: 'Damage claim', damage_documented: 'Damage documented', accepted_with_damage: 'Accepted with damage',
  dispute_settled: 'Dispute settled', vehicle_recovered: 'Vehicle recovered', vehicle_returned: 'Vehicle returned', customer_notified: 'Customer notified',
  order_cancelled: 'Order cancelled', no_action: 'No action needed', other: 'Other resolution',
});
export const resolutionLabel = (action: string | null | undefined) => action ? RESOLUTION_LABEL[action] ?? words(action) : '';

/** The order screen's exception list: open ones first with Resolve, then the last few resolved ones. */
export function ExceptionsSection({ detail, permissions }: { detail: StaffOrderDetail; permissions: string[] }) {
  const { order, exceptions } = detail;
  const manage = permissions.includes('orders.manage');
  const open = exceptions.filter(item => item.status === 'open');
  const resolved = exceptions.filter(item => item.status !== 'open')
    .sort((a, b) => String(b.resolved_at ?? b.reported_at).localeCompare(String(a.resolved_at ?? a.reported_at))).slice(0, 3);
  const canReport = canReportException(order, permissions);
  if (open.length === 0 && resolved.length === 0 && !canReport) return null;

  return <View style={{ gap: 8 }} testID="order-exceptions">
    <SectionHeader title={t('Exceptions')} />
    {open.map(item => <ExceptionCard key={item.id} item={item}
      action={manage ? <Button compact title={t('Resolve')} icon="checkmark-done-outline"
        onPress={() => router.push({ pathname: '/(workspace)/board/[id]/resolve', params: { id: order.id, exception: String(item.id) } })} /> : null} />)}
    {resolved.map(item => <ExceptionCard key={item.id} item={item} />)}
    {exceptions.length > open.length + resolved.length && <AppText tone="caption">{t('{0} older resolved exceptions are on the web admin.', [exceptions.length - open.length - resolved.length])}</AppText>}
    {open.length === 0 && resolved.length === 0 && <AppText tone="muted">{t('No exceptions on this order.')}</AppText>}
    {canReport && <Button variant="secondary" title={t('Report a problem')} icon="warning-outline"
      onPress={() => router.push({ pathname: '/(workspace)/board/[id]/exception', params: { id: order.id } })} />}
    {manage && !canReport && <AppText tone="caption">{t('Problems on delivered or cancelled orders are reported on the web admin.')}</AppText>}
  </View>;
}

export function ExceptionCard({ item, action }: { item: OrderException; action?: React.ReactNode }) {
  const isOpen = item.status === 'open';
  const by = item.reported_by ? REPORTED_BY[item.reported_by] : null;
  return <Card style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: isOpen ? (item.severity === 'critical' ? colors.danger : colors.amber) : colors.border }}
    testID={isOpen ? 'exception-open' : 'exception-resolved'}>
    <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
      <AppText style={{ fontWeight: '700', flex: 1 }}>{exceptionTypeLabel(item.type)}</AppText>
      {isOpen ? <Pill label={SEVERITY_LABEL[item.severity ?? 'medium'] ?? t('Medium')} tone={severityTone(item.severity)} /> : <Pill label={t('Resolved')} tone="success" icon="checkmark" />}
    </View>
    {item.description ? <AppText selectable>{item.description}</AppText> : null}
    <AppText tone="caption">{[by ? t('Reported by {0}', [by]) : t('Reported'), timeAgo(item.reported_at)].join(' · ')}
      {isOpen && isBlockingException(item) ? ' · ' + t('Blocks this order') : ''}</AppText>
    {!isOpen && <AppText tone="caption">{[resolutionLabel(item.resolution_action), item.resolved_at ? formatDateTime(item.resolved_at) : null].filter(Boolean).join(' · ')}
      {item.resolution_note ? '\n' + item.resolution_note : ''}</AppText>}
    {action}
  </Card>;
}

/** One choice in a list (radio): exception type or resolution. */
export function ChoiceRow({ title, subtitle, selected, disabled, onPress }: { title: string; subtitle?: string | null; selected: boolean; disabled?: boolean; onPress(): void }) {
  return <Pressable accessibilityRole="radio" aria-checked={selected} aria-disabled={disabled} disabled={disabled} accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => [{ padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: selected ? colors.brand : colors.border, gap: 2, flexDirection: 'row', alignItems: 'center' },
      selected && { backgroundColor: colors.pale }, pressed && { opacity: 0.7 }, disabled && { opacity: 0.5 }]}>
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: selected ? colors.brand : colors.muted, marginRight: 10, alignItems: 'center', justifyContent: 'center' }}>
      {selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }} />}
    </View>
    <View style={{ flex: 1 }}>
      <AppText style={{ fontWeight: '600' }}>{title}</AppText>
      {subtitle ? <AppText tone="caption">{subtitle}</AppText> : null}
    </View>
  </Pressable>;
}
