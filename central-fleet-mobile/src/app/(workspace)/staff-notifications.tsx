import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, Pill, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { FilterChips } from '../../features/customer/components';
import { useStaffNotifications, useStaffWrite } from '../../features/staff/queries';
import { WriteOutcome } from '../../features/staff/order-actions';
import { openWebAdmin } from '../../features/staff/hub';
import {
  isUnread, NOTIFICATION_CATEGORIES, NOTIFICATIONS_WRITE, notificationTarget, priorityTone, readAllBody, readOneBody,
  type NotificationCategory, type StaffNotification,
} from '../../api/staff-inbox';
import { timeAgo } from '../../lib/format';

import { t } from '../../i18n';
/**
 * Notification centre (web /admin/notifications): the last 30 days of new quotes, orders, carrier answers, deliveries,
 * new customers, exceptions and payments, unread first in each category. Tapping one marks it read and opens it in the
 * app (orders, quotes, customers, carriers) or on the web admin.
 */
export default function StaffNotifications() {
  const feed = useStaffNotifications(60_000);
  const [category, setCategory] = useState<NotificationCategory | 'all'>('all'); const [problem, setProblem] = useState<string | null>(null);
  const readOne = useStaffWrite<StaffNotification>({ run: (api, item) => api.write('POST', NOTIFICATIONS_WRITE, readOneBody(item)), success: () => null });
  const readAll = useStaffWrite<void>({ run: api => api.write('POST', NOTIFICATIONS_WRITE, readAllBody()), success: t('Everything is marked as read.') });
  const unread = feed.data?.unread_by_category; const items = (feed.data?.items ?? []).filter(item => category === 'all' || item.category === category);
  const options = NOTIFICATION_CATEGORIES.map(c => {
    const count = c.value === 'all' ? feed.data?.unread_total ?? 0 : unread?.[c.value] ?? 0;
    return { value: c.value, label: count ? `${t(c.label)} ${count}` : t(c.label) };
  });

  function open(item: StaffNotification) {
    setProblem(null); readAll.reset();
    if (isUnread(item)) void readOne.submit(item);
    const target = notificationTarget(item.href);
    if (target) router.push(target);
    else if (item.href.startsWith('/admin')) openWebAdmin(item.href, setProblem);
  }

  return <FlatList testID="staff-notifications" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[styles.page, { gap: 12 }]} data={items} keyExtractor={item => item.id}
    refreshing={feed.isRefetching} onRefresh={() => void feed.refetch()} renderItem={({ item }) => <NotificationCard item={item} onOpen={() => open(item)} />}
    ListHeaderComponent={<View style={{ gap: 12 }}>
      <Stack.Screen options={{ title: t('Notifications') }} />
      <FilterChips<NotificationCategory | 'all'> options={options} value={category} onChange={setCategory} />
      {(feed.data?.unread_total ?? 0) > 0 && <Button compact secondary title={t('Mark all as read')} icon="checkmark-done" busy={readAll.pending} disabled={readAll.pending}
        onPress={() => { setProblem(null); void readAll.submit(); }} />}
      <WriteOutcome write={readAll} onRefresh={() => void feed.refetch()} />
      {readOne.error && <Notice error message={readOne.error} />}
      {problem && <Notice error message={problem} />}
      {feed.isError && <><Notice error message={t('Could not load notifications. Check your connection and try again.')} />
        <Button title={t('Retry')} secondary icon="refresh" onPress={() => void feed.refetch()} /></>}
      {feed.data && <AppText tone="caption">{t('The last {0} days', [feed.data.window_days])}</AppText>}
    </View>}
    ListEmptyComponent={feed.isPending ? <View style={{ gap: 12 }}><CardSkeleton /><CardSkeleton /></View>
      : !feed.isError ? <EmptyState icon="notifications-outline" title={t('Nothing here')} message={t('Pull down to refresh.')} /> : undefined}
  />;
}

function NotificationCard({ item, onOpen }: { item: StaffNotification; onOpen(): void }) {
  const unread = isUnread(item);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${unread ? t('Unread') + ': ' : ''}${item.title}`} onPress={onOpen} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={[{ gap: 6 }, unread && { borderLeftWidth: 4, borderLeftColor: colors.brand }]}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText style={{ flex: 1, fontWeight: unread ? '700' : '500' }} numberOfLines={2}>{item.title}</AppText>
        {item.resolved ? <Pill label={t('Done')} tone="neutral" /> : <Pill label={unread ? t('New') : t('Read')} tone={unread ? priorityTone(item.priority) : 'neutral'} />}
      </View>
      {item.subtitle && <AppText tone="muted" numberOfLines={1}>{item.subtitle}</AppText>}
      {item.detail && <AppText tone="caption" numberOfLines={2}>{item.detail}</AppText>}
      <AppText tone="caption">{timeAgo(item.occurred_at)}</AppText>
    </Card>
  </Pressable>;
}

