import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { colors, radius } from '../../../../design/theme';
import { errorMessage } from '../../../../features/auth/provider';
import { useStaffMe, useStaffMessages, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { can, MANAGE, type StaffOrderMessage } from '../../../../api/staff';
import { formatDateTime } from '../../../../lib/format';

import { t, tn } from '../../../../i18n';
const MAX_LENGTH = 2000;
const SHOWN = 30;

/**
 * The customer conversation on one order (web admin: order messages). Replies need orders.manage;
 * the customer sees them in their portal and app. Each reply is sent once.
 */
export default function StaffOrderMessages() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const messages = useStaffMessages(id); const me = useStaffMe(); const [text, setText] = useState('');
  const write = useStaffWrite<string, { message: StaffOrderMessage }>({
    run: (api, content) => api.write('POST', `/api/admin/orders/${encodeURIComponent(id)}/messages`, { content }),
    success: t('Reply sent. The customer sees it in their portal.'),
  });
  const manage = can(me.data, MANAGE);
  const list = messages.data?.messages ?? []; const shown = list.slice(-SHOWN);
  const waiting = messages.data?.pending_update_requests ?? 0;
  async function send() {
    const content = text.trim().slice(0, MAX_LENGTH);
    if (!content) return;
    if (await write.submit(content) !== undefined) setText('');
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Messages · {0}', [id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={messages.isRefetching} onRefresh={() => void messages.refetch()} tintColor={colors.brand} />}>
      {waiting > 0 && <Notice tone="warning" title={t('Customer is waiting')} message={tn(waiting, '{0} update request without a reply yet.', '{0} update requests without a reply yet.')} />}
      {messages.isPending ? <><CardSkeleton /><CardSkeleton /></>
        : messages.isError ? <><Notice error message={errorMessage(messages.error)} /><Button title={t('Try again')} secondary icon="refresh" onPress={() => void messages.refetch()} /></>
        : list.length === 0 ? <Card><EmptyState icon="chatbubbles-outline" title={t('No messages yet')} message={t('When the customer writes about this order, it appears here.')} /></Card>
        : <>
          {list.length > SHOWN && <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Showing the latest {0} of {1}. Older messages are on the web admin.', [SHOWN, list.length])}</AppText>}
          {shown.map(message => <Bubble key={message.id} message={message} />)}
        </>}

      {manage ? <Card style={{ gap: 10 }}>
        <TextField label={t('Reply to the customer')} value={text} onChangeText={setText} maxLength={MAX_LENGTH} multiline editable={!write.pending}
          placeholder={t('The customer sees this in their portal')} style={{ minHeight: 90 }} />
        <WriteOutcome write={write} onRefresh={() => void messages.refetch()} />
        <Button title={t('Send reply')} icon="send-outline" busy={write.pending} disabled={write.pending || !text.trim()} onPress={() => void send()} />
      </Card> : me.data && <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Replying needs the “Manage orders” permission.')}</AppText>}
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Bubble({ message }: { message: StaffOrderMessage }) {
  const staff = message.author_type === 'admin';
  return <View style={{ alignItems: staff ? 'flex-end' : 'flex-start' }}>
    <View accessibilityLabel={`${message.author_name}: ${message.content}`}
      style={{ maxWidth: '88%', gap: 4, padding: 12, borderRadius: radius.md, backgroundColor: staff ? colors.brand : colors.surface, borderWidth: staff ? 0 : 1, borderColor: colors.border }}>
      <AppText tone="caption" style={{ color: staff ? 'rgba(255,255,255,0.78)' : colors.muted }}>
        {message.author_name} · {formatDateTime(message.created_at)}{message.is_update_request ? t(' · Update request') : ''}
      </AppText>
      <AppText selectable style={{ color: staff ? '#fff' : colors.ink }}>{message.content}</AppText>
    </View>
  </View>;
}
