import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { Text } from '@/components/Text';
import { Empty, Icon, icons, LoadFailed, RetryBar, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { chatName, lastLine, loadChats } from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { ChatSummary } from '@/lib/types';

type Tab = 'active' | 'request';

// The inbox: chats with friends, groups and pages, plus Message requests from people who aren't friends yet.
export default function Inbox() {
  const { profile } = useSession();
  const [tab, setTab] = useState<Tab>('active');
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [requests, setRequests] = useState<ChatSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([loadChats('active'), loadChats('request')]);
      setChats(a);
      setRequests(r);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      setChats((c) => c ?? []);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // New messages anywhere refresh the list while it's open.
  useEffect(() => {
    if (!profile) return;
    const ch = supabase
      .channel(`inbox-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [profile, load]);

  const list = tab === 'active' ? chats : requests;
  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Messages',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="New message" onPress={() => router.push('/messages/new')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.compose} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <View style={{ paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(1) }}>
        <Segmented
          options={[
            { key: 'active', label: 'Chats' },
            { key: 'request', label: requests.length ? `Requests (${requests.length})` : 'Requests' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {list?.length ? <RetryBar message={error} onRetry={load} /> : null}
      <FlatList
        data={list ?? []}
        keyExtractor={(c) => c.chat_id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          tab === 'request' && requests.length ? (
            <Text style={{ color: colors.muted, fontSize: 14, paddingHorizontal: space(4), paddingVertical: space(2) }}>
              Messages from people at your school who aren't your friends yet. They won't know you've seen them until you reply.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          error ? <LoadFailed message={error} onRetry={load} /> : list === null ? undefined : tab === 'active' ? (
            <Empty title="No messages yet" body="Start a chat with a friend, or a group chat with a few people." action={{ label: 'New message', onPress: () => router.push('/messages/new') }} />
          ) : (
            <Empty title="No message requests" body="Messages from people who aren't your friends show up here first." />
          )
        }
        renderItem={({ item }) => <ChatRow chat={item} meId={profile?.id ?? ''} />}
      />
    </View>
  );
}

function ChatRow({ chat, meId }: { chat: ChatSummary; meId: string }) {
  const name = chatName(chat);
  const unread = chat.unread > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${unread ? `, ${chat.unread} unread` : ''}. ${lastLine(chat, meId)}`}
      onPress={() => router.push(`/chat/${chat.chat_id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3),
        backgroundColor: pressed ? colors.primarySoft : 'transparent', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line,
      })}>
      {chat.kind === 'direct' ? (
        <Avatar path={chat.other_avatar} name={chat.other_name} size={52} />
      ) : chat.kind === 'page' && chat.group_name ? (
        <GroupAvatar group={{ kind: 'club', name: chat.group_name, code: null, avatar_path: chat.group_avatar }} size={52} round />
      ) : (
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icons.friends} size={24} color={colors.primary} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <Text style={{ flex: 1, fontSize: 16, fontWeight: unread ? '700' : '600', color: colors.text }} numberOfLines={1}>
            {name}
          </Text>
          <Text style={{ fontSize: 13, color: unread ? colors.accentInk : colors.muted }}>{timeAgo(chat.last_message_at)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: 2 }}>
          <Text style={{ flex: 1, fontSize: 14, color: unread ? colors.text : colors.muted, fontWeight: unread ? '600' : '400' }} numberOfLines={1}>
            {chat.kind !== 'direct' ? `${chat.member_count} ${chat.member_count === 1 ? 'person' : 'people'} · ` : ''}
            {lastLine(chat, meId)}
          </Text>
          {chat.muted ? <Text style={{ fontSize: 12, color: colors.muted }}>Muted</Text> : null}
          {unread ? (
            <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: '700' }}>{chat.unread > 9 ? '9+' : chat.unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
