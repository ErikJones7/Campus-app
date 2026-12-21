import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { Text } from '@/components/Text';
import { Button, Empty, ErrorText, Icon, icons, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { formatTime, weekdayLabel } from '@/lib/groups';
import { loadNotifications, markAllRead } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { AppNotification } from '@/lib/types';

// The bell: friend requests, replies, likes, mentions, reminders, page posts and scores.
export default function Notifications() {
  const { profile } = useSession();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [answered, setAnswered] = useState<Record<string, 'accepted' | 'declined'>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await loadNotifications());
      setError(null);
      markAllRead();
    } catch (e) {
      setError(friendlyError(e));
      setItems((c) => c ?? []);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (!profile) return;
    const ch = supabase
      .channel(`bell-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [profile, load]);

  async function respond(n: AppNotification, accept: boolean) {
    const { error: e } = await supabase.rpc('respond_friend_request', { p_from: n.actor_id, p_accept: accept });
    if (e) return setError(friendlyError(e));
    setAnswered((a) => ({ ...a, [n.id]: accept ? 'accepted' : 'declined' }));
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Notifications',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Notification settings" onPress={() => router.push('/settings/notifications')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.gear} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={items ?? []}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={<ErrorText>{error}</ErrorText>}
        ListEmptyComponent={items === null ? undefined : <Empty title="You're all caught up" body="Friend requests, replies and reminders show up here." />}
        renderItem={({ item }) => <Row n={item} answered={answered[item.id]} onRespond={(a) => respond(item, a)} />}
      />
    </View>
  );
}

function describe(n: AppNotification): { text: string; bold: string; target: () => void } {
  const who = n.actor?.display_name ?? 'Someone';
  const others = n.count > 1 ? ` and ${n.count - 1} ${n.count - 1 === 1 ? 'other' : 'others'}` : '';
  const toPost = () => n.post_id && router.push({ pathname: '/post/[id]', params: { id: n.post_id } });
  const toUser = () => n.actor_id && router.push({ pathname: '/user/[id]', params: { id: n.actor_id } });
  switch (n.kind) {
    case 'friend_request': return { bold: who, text: ' sent you a friend request', target: toUser };
    case 'friend_accept': return { bold: who, text: ' accepted your friend request', target: toUser };
    case 'reply': return { bold: who + others, text: ' replied to your post', target: toPost };
    case 'like': return { bold: who + others, text: n.count > 1 ? ' liked your post' : ' liked your post', target: toPost };
    case 'mention': return { bold: who, text: ' mentioned you', target: toPost };
    case 'page_post': return { bold: n.group?.name ?? 'A page', text: ' posted an announcement', target: toPost };
    case 'event_reminder':
      return {
        bold: n.event?.title ?? 'An event',
        text: n.event ? ` starts ${weekdayLabel(n.event.starts_at).toLowerCase() === 'today' ? 'at' : weekdayLabel(n.event.starts_at) + ' at'} ${formatTime(n.event.starts_at)}${n.event.location ? ` at ${n.event.location}` : ''}` : ' is coming up',
        target: () => n.event_id && router.push({ pathname: '/event/[id]', params: { id: n.event_id } }),
      };
    case 'score': {
      const g = n.game;
      const score = g ? `${g.our_score ?? 0} to ${g.their_score ?? 0}` : '';
      return {
        bold: n.group?.name ?? 'Your team',
        text: g ? (g.status === 'final' ? ` final vs ${g.opponent}: ${score}` : ` vs ${g.opponent}: ${score}, live`) : ' has a score update',
        target: () => n.group_id && router.push({ pathname: '/group/[id]', params: { id: n.group_id } }),
      };
    }
    default: return { bold: who, text: '', target: () => {} };
  }
}

function Row({ n, answered, onRespond }: { n: AppNotification; answered?: 'accepted' | 'declined'; onRespond: (accept: boolean) => void }) {
  const d = describe(n);
  const unread = !n.read_at;
  const useGroup = (n.kind === 'page_post' || n.kind === 'score') && n.group;
  return (
    <Pressable
      onPress={d.target}
      accessibilityRole="button"
      accessibilityLabel={`${d.bold}${d.text}, ${timeAgo(n.created_at)}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: pressed ? colors.surface : unread ? colors.primarySoft : 'transparent', borderBottomWidth: 1, borderBottomColor: colors.line })}
    >
      {useGroup ? (
        <GroupAvatar group={{ ...n.group!, code: null }} size={44} round />
      ) : n.kind === 'event_reminder' ? (
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icons.calendar} color={colors.accentInk} />
        </View>
      ) : (
        <Avatar path={n.actor?.avatar_path} name={n.actor?.display_name} size={44} />
      )}
      <View style={{ flex: 1, gap: space(1) }}>
        <Text style={{ fontSize: 15, lineHeight: 21, color: colors.text }}>
          <Text style={{ fontWeight: '700' }}>{d.bold}</Text>{d.text}
        </Text>
        <Text style={{ fontSize: 13, color: colors.muted }}>{timeAgo(n.created_at)}</Text>
        {n.kind === 'friend_request' ? (
          answered ? (
            <Text style={{ fontSize: 14, color: colors.muted }}>{answered === 'accepted' ? 'You are now friends' : 'Request declined'}</Text>
          ) : (
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(1) }}>
              <Button title="Accept" onPress={() => onRespond(true)} style={{ minHeight: 36, paddingHorizontal: space(4) }} />
              <Button title="Decline" kind="secondary" onPress={() => onRespond(false)} style={{ minHeight: 36, paddingHorizontal: space(3) }} />
            </View>
          )
        ) : null}
      </View>
    </Pressable>
  );
}
