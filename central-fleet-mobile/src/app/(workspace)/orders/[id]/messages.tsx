import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { colors, radius } from '../../../../design/theme';
import { errorMessage } from '../../../../features/auth/provider';
import { useOrderMessages, useCustomerWrite } from '../../../../features/customer/queries';
import type { OrderMessage } from '../../../../api/customer';
import { formatDateTime } from '../../../../lib/format';

import { t } from '../../../../i18n';
const MAX_LENGTH = 2000;
/** The phone shows the latest messages; the full history stays on the web portal. */
const SHOWN = 30;

/**
 * Messages on one order (the web portal's order conversation). Loaded only when this screen opens.
 * Each message is sent once; "Ask for an update" sends the portal's update request.
 */
export default function OrderMessages() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const messages = useOrderMessages(id); const [text, setText] = useState('');
  const send = useCustomerWrite<{ content: string; is_update_request: boolean }, { message: OrderMessage }>({
    run: (api, body) => api.write('POST', `/api/portal/orders/${encodeURIComponent(id)}/messages`, body),
    invalidate: [['messages', id], ['order', id]],
    success: (_, input) => input.is_update_request ? t('Update requested. Our team will reply here.') : t('Message sent.'),
  });
  async function submit(updateRequest: boolean) {
    const content = text.trim().slice(0, MAX_LENGTH);
    if (!updateRequest && !content) return;
    const done = await send.submit({ content, is_update_request: updateRequest });
    if (done !== undefined) setText('');
  }
  const list = messages.data ?? []; const shown = list.slice(-SHOWN);

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Messages · {0}', [id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={messages.isRefetching} onRefresh={() => void messages.refetch()} tintColor={colors.brand} />}>
      {messages.isPending ? <><CardSkeleton /><CardSkeleton /></>
        : messages.isError ? <><Notice error message={errorMessage(messages.error)} /><Button title={t('Try again')} secondary icon="refresh" onPress={() => void messages.refetch()} /></>
        : list.length === 0 ? <Card><EmptyState icon="chatbubbles-outline" title={t('No messages yet')} message={t('Questions about this order? Write to our team below. Replies appear here.')} /></Card>
        : <>
          {list.length > SHOWN && <AppText tone="caption" style={{ textAlign: 'center' }}>{t('Showing the latest {0} of {1}. Older messages are on the web portal.', [SHOWN, list.length])}</AppText>}
          {shown.map(message => <Bubble key={message.id} message={message} />)}
        </>}

      <Card style={{ gap: 10 }}>
        <TextField label={t('Your message')} value={text} onChangeText={setText} maxLength={MAX_LENGTH} multiline
          placeholder={t('For example: can the driver call the lot before arriving?')} style={{ minHeight: 90, textAlignVertical: 'top' }} editable={!send.pending} />
        {send.message && <Notice tone={send.demo ? 'info' : 'success'} message={send.message} />}
        {send.error && <Notice error message={send.error} />}
        <Button title={t('Send message')} icon="send-outline" busy={send.pending} disabled={send.pending || !text.trim()} onPress={() => void submit(false)} />
        <Button title={t('Ask for an update')} secondary icon="time-outline" disabled={send.pending} onPress={() => void submit(true)} />
      </Card>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Bubble({ message }: { message: OrderMessage }) {
  const mine = message.author_type === 'customer';
  return <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
    <View accessibilityLabel={`${mine ? t('You') : message.author_name}: ${message.content}`}
      style={{ maxWidth: '88%', gap: 4, padding: 12, borderRadius: radius.md, backgroundColor: mine ? colors.brand : colors.surface, borderWidth: mine ? 0 : 1, borderColor: colors.border }}>
      <AppText tone="caption" style={{ color: mine ? 'rgba(255,255,255,0.78)' : colors.muted }}>
        {mine ? t('You') : message.author_name} · {formatDateTime(message.created_at)}{message.is_update_request ? t(' · Update request') : ''}
      </AppText>
      <AppText selectable style={{ color: mine ? '#fff' : colors.ink }}>{message.content}</AppText>
    </View>
  </View>;
}
