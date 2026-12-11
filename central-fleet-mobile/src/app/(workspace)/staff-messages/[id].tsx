import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, CardSkeleton, EmptyState, Notice, TextField, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { openFile } from '../../../features/loads/documents';
import { useChat, useStaffWrite } from '../../../features/staff/queries';
import { WriteOutcome } from '../../../features/staff/order-actions';
import {
  chatPath, chatReplyPath, chatTitle, isChatMediaPath, kindLabel, lastMessageId, replyBody, replyProblem, SMS_MAX, type ChatMessage,
} from '../../../api/staff-inbox';
import { formatDateTime } from '../../../lib/format';

import { t } from '../../../i18n';
const SHOWN = 100;

/**
 * One text conversation (web /admin/messages): the messages, marked read when opened, and a reply from our same line.
 * The server checks for texts that came in after the newest one shown here and refuses the reply until they are read.
 */
export default function StaffChat() {
  const { id: raw = '' } = useLocalSearchParams<{ id: string }>();
  const id = Number(raw);
  const { session, api } = useAuth();
  const thread = useChat(id);
  const [text, setText] = useState(''); const [problem, setProblem] = useState<string | null>(null); const [opening, setOpening] = useState<string | null>(null);
  const markRead = useStaffWrite<void>({ run: api => api.write('PATCH', chatPath(id), { read: true }), success: () => null });
  const reply = useStaffWrite<{ text: string; last: number | null }>({ run: (api, input) => api.write('POST', chatReplyPath(id), replyBody(input.text, input.last)), success: t('Text sent.') });
  const marked = useRef(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const data = thread.data;
  useEffect(() => {
    if (!data || marked.current || session?.demo) return;
    marked.current = true;
    void markRead.submit();
  }, [data, session?.demo, markRead]);

  if (!Number.isInteger(id) || id <= 0) return <ScrollView contentContainerStyle={styles.page}><EmptyState icon="alert-circle-outline" title={t('Conversation not available')} message={t('This conversation cannot be opened.')} /></ScrollView>;
  if (thread.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Conversation') }} /><CardSkeleton /><CardSkeleton /></ScrollView>;
  if (thread.isError || !data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Conversation') }} />
    <EmptyState icon="alert-circle-outline" title={t('Conversation not available')} message={thread.error ? errorMessage(thread.error) : t('This conversation cannot be opened.')}
      action={<Button compact variant="ghost" title={t('Try again')} onPress={() => void thread.refetch()} />} /></ScrollView>;

  const c = data.conversation; const messages = data.messages.slice(-SHOWN);
  const blocked = c.optedOut || c.neverContact || c.undeliverable;
  async function send() {
    setProblem(null); reply.reset();
    const issue = replyProblem(text); if (issue) { setProblem(issue); return; }
    const out = await reply.submit({ text, last: lastMessageId(data!.messages) });
    if (out !== undefined) setText(''); else void thread.refetch();
  }
  async function openMedia(url: string, key: string) {
    if (session?.demo || !api) { setProblem(t('Opening files is available with a real account.')); return; }
    setOpening(key); setProblem(null);
    try { await openFile(api, url, { filename: url.split('/').pop() ?? 'photo', label: t('Photo') }); } catch (e) { setProblem(errorMessage(e)); } finally { setOpening(null); }
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: chatTitle(c) }} />
    <ScrollView ref={scroller} contentContainerStyle={[styles.page, { gap: 10 }]} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
      refreshControl={<RefreshControl refreshing={thread.isRefetching} onRefresh={() => void thread.refetch()} tintColor={colors.brand} />} testID="staff-chat">
      <AppText tone="caption" selectable>{[kindLabel(c.customerId ? 'customer' : c.carrierId ? 'carrier' : 'lead'), c.company, c.isGroup ? c.participants.join(', ') : c.phone].filter(Boolean).join(' · ')}</AppText>
      <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
        {c.customerId && <Button compact variant="ghost" title={t('Customer')} icon="business-outline" onPress={() => router.push({ pathname: '/(workspace)/staff-customers/[id]', params: { id: c.customerId! } })} />}
        {c.carrierId && <Button compact variant="ghost" title={t('Carrier')} icon="bus-outline" onPress={() => router.push({ pathname: '/(workspace)/staff-carriers/[id]', params: { id: c.carrierId! } })} />}
      </View>
      {data.messages.length > SHOWN && <AppText tone="caption">{t('Older texts are on the web admin.')}</AppText>}
      {messages.map(m => <Bubble key={m.id} message={m} opening={opening} onOpen={openMedia} />)}
    </ScrollView>
    <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
      {c.optedOut && <Notice tone="warning" message={t('They asked us to stop texting. No more texts to this number.')} />}
      {!c.optedOut && c.neverContact && <Notice tone="warning" message={t('This number is on the do-not-contact list.')} />}
      {!c.optedOut && c.undeliverable && <Notice tone="warning" message={t('Texts to this number cannot be delivered.')} />}
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={reply} onRefresh={() => { reply.reset(); void thread.refetch(); }} />
      {!blocked && <>
        <TextField label={t('Reply')} value={text} onChangeText={setText} multiline maxLength={SMS_MAX} editable={!reply.pending} style={{ minHeight: 48 }} />
        <Button title={t('Send text')} icon="send" busy={reply.pending} disabled={reply.pending || !text.trim()} onPress={() => void send()} />
      </>}
    </View>
  </KeyboardAvoidingView>;
}

function Bubble({ message: m, opening, onOpen }: { message: ChatMessage; opening: string | null; onOpen(url: string, key: string): void }) {
  const ours = m.direction === 'outbound';
  return <View style={{ alignItems: ours ? 'flex-end' : 'flex-start' }}>
    <View style={{ maxWidth: '85%', padding: 10, borderRadius: 14, gap: 4, backgroundColor: ours ? colors.pale : colors.surface, borderWidth: ours ? 0 : 1, borderColor: colors.border }}>
      {m.body ? <AppText selectable>{m.body}</AppText> : null}
      {m.media.map((item, index) => isChatMediaPath(item.url)
        ? <Button key={index} compact variant="ghost" icon="image-outline" title={t('Open photo')} busy={opening === `${m.id}-${index}`} disabled={opening != null}
          onPress={() => onOpen(item.url!, `${m.id}-${index}`)} />
        : <AppText key={index} tone="caption">{t('Photo not saved')}</AppText>)}
      <AppText tone="caption">{[ours ? m.sentBy : null, formatDateTime(m.sentAt), ours && m.status ? m.status : null].filter(Boolean).join(' · ')}</AppText>
    </View>
  </View>;
}
