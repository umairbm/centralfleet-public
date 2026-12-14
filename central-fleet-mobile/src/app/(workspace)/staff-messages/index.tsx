import { useEffect, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { router, Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, EmptyState, IconButton, Notice, Pill, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { FilterChips } from '../../../features/customer/components';
import { useIsOnline } from '../../../features/loads/queries';
import { useChats } from '../../../features/staff/queries';
import { CHAT_FILTERS, chatTitle, kindLabel, type ChatFilter, type ChatRow } from '../../../api/staff-inbox';
import { timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
/** Text messages (web /admin/messages): conversations newest first, the web's filters and search, 25 a page. */
export default function StaffMessages() {
  const online = useIsOnline();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [search, setSearch] = useState(''); const [debounced, setDebounced] = useState('');
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  const chats = useChats(filter, debounced);

  return <FlatList testID="staff-messages" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[styles.page, { gap: 12 }]} data={chats.data ?? []}
    keyExtractor={item => String(item.id)} refreshing={chats.isRefetching} onRefresh={() => void chats.refetch()} renderItem={({ item }) => <ChatCard chat={item} />}
    keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ gap: 12 }}>
      <Stack.Screen options={{ title: t('Text messages') }} />
      {!online && <Notice tone="warning" message={t('You are offline. The list may be out of date.')} />}
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingRight: 4 }]}>
        <Ionicons name="search" size={20} color={colors.subtle} accessible={false} />
        <TextInput style={{ flex: 1, minHeight: 50, fontSize: 16, color: colors.ink }} accessibilityLabel={t('Search texts by name, company, number or words')}
          placeholder={t('Name, company, number or words')} placeholderTextColor={colors.subtle} value={search} onChangeText={setSearch}
          autoCorrect={false} autoCapitalize="none" maxLength={100} returnKeyType="search" />
        {search.length > 0 && <IconButton icon="close-circle" label={t('Clear search')} onPress={() => setSearch('')} />}
      </View>
      <FilterChips<ChatFilter> options={CHAT_FILTERS.map(f => ({ value: f.value, label: t(f.label) }))} value={filter} onChange={setFilter} />
      {chats.total != null && <AppText tone="caption">{tn(chats.total, '{0} conversation', '{0} conversations')}</AppText>}
      {chats.isError && <><Notice error message={t('Could not load texts. Check your connection and try again.')} />
        <Button title={t('Retry')} secondary icon="refresh" onPress={() => void chats.refetch()} /></>}
    </View>}
    ListEmptyComponent={chats.isPending ? <View style={{ gap: 12 }}><CardSkeleton /><CardSkeleton /></View>
      : !chats.isError ? <EmptyState icon={debounced ? 'search-outline' : 'chatbubbles-outline'} title={debounced ? t('No matches') : t('No conversations here')}
        message={t('Pull down to refresh.')} action={debounced ? <Button compact variant="ghost" title={t('Clear search')} onPress={() => setSearch('')} /> : undefined} /> : undefined}
    ListFooterComponent={chats.hasNextPage ? <Button title={t('Load more')} secondary busy={chats.isFetchingNextPage} onPress={() => void chats.fetchNextPage()} /> : undefined}
  />;
}

function ChatCard({ chat }: { chat: ChatRow }) {
  const title = chatTitle(chat);
  const preview = chat.lastPreview || (chat.lastHasMedia ? t('Photo') : '');
  return <Pressable accessibilityRole="button" accessibilityLabel={chat.unread ? t('{0}, {1} unread', [title, chat.unread]) : title}
    onPress={() => router.push({ pathname: '/(workspace)/staff-messages/[id]', params: { id: String(chat.id) } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={[{ gap: 6 }, chat.unread > 0 && { borderLeftWidth: 4, borderLeftColor: colors.brand }]}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
        <AppText style={{ flex: 1, fontWeight: chat.unread ? '700' : '600' }} numberOfLines={1}>{title}</AppText>
        {chat.unread > 0 ? <Pill label={String(chat.unread)} tone="info" /> : <AppText tone="caption">{chat.lastMessageAt ? timeAgo(chat.lastMessageAt) : ''}</AppText>}
      </View>
      <AppText tone="caption" numberOfLines={1}>{[kindLabel(chat.kind), chat.company && chat.company !== title ? chat.company : null, chat.optedOut ? t('Asked us to stop') : null].filter(Boolean).join(' · ')}</AppText>
      {preview ? <AppText tone="muted" numberOfLines={2}>{chat.lastDirection === 'outbound' ? t('You: {0}', [preview]) : preview}</AppText> : null}
    </Card>
  </Pressable>;
}
