import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text, TextInput } from '@/components/Text';
import { Button, Confirm, ErrorText, Icon, icons, styles, Toggle } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { leaveChat, loadChat, loadMembers, muteChat, renameChat } from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { loadPagePeople, type PagePerson } from '@/lib/groups';
import { useSession } from '@/lib/session';
import type { ChatMember } from '@/lib/types';

// Chat details: who's in it, rename a group, mute, leave, and report or block in direct chats.
export default function ChatInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const me = profile!.id;
  const [chat, setChat] = useState<Awaited<ReturnType<typeof loadChat>>>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [people, setPeople] = useState<PagePerson[] | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([loadChat(id), loadMembers(id)]);
      setChat(c);
      setMembers(m);
      setTitle(c?.title ?? '');
      // Everyone on a page can open its chat, so list them all, not only those who already have.
      if (c?.kind === 'page' && c.group_id) setPeople(await loadPagePeople(c.group_id));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const mine = members.find((m) => m.user_id === me);
  const active = members.filter((m) => m.status === 'active');

  async function toggleMute(v: boolean) {
    const { error: e } = await muteChat(id, v);
    if (e) return setError(friendlyError(e));
    load();
  }
  async function saveTitle() {
    const { error: e } = await renameChat(id, title.trim());
    setError(e ? friendlyError(e) : null);
  }
  async function leave() {
    setConfirmLeave(false);
    const { error: e } = await leaveChat(id);
    if (e) return setError(friendlyError(e));
    router.dismissTo('/messages');
  }

  const other = chat?.kind === 'direct' ? members.find((m) => m.user_id !== me) : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: space(10) }}>
      <Stack.Screen options={{ title: chat?.kind === 'direct' ? 'Chat details' : chat?.kind === 'page' ? 'Page chat' : 'Group details' }} />
      <ErrorText inset>{error}</ErrorText>
      {chat?.kind === 'group' ? (
        <View style={{ padding: space(4) }}>
          <Text style={styles.label}>Group name</Text>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <TextInput value={title} onChangeText={setTitle} maxLength={60} placeholder="Name this group" placeholderTextColor={colors.muted} accessibilityLabel="Group name" style={[styles.input, { flex: 1 }]} />
            <Button title="Save" kind="secondary" onPress={saveTitle} disabled={title.trim() === (chat.title ?? '')} />
          </View>
        </View>
      ) : null}

      <Row label="Mute notifications" icon={icons.bellOff}>
        <Toggle value={!!mine?.muted} onValueChange={toggleMute} label="Mute notifications" />
      </Row>

      <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '600', color: colors.muted, paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(2) }}>
        {chat?.kind === 'direct' ? 'In this chat' : chat?.kind === 'page' ? (people ? `${people.length} ${people.length === 1 ? 'person' : 'people'} can open this chat` : 'Loading…') : `${active.length} ${active.length === 1 ? 'member' : 'members'}`}
      </Text>
      {(chat?.kind === 'page' ? (people ?? []).map((p) => ({ user_id: p.id, profile: p, role: '', status: 'active' })) : members).map((m) => (
        <Pressable
          key={m.user_id}
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: m.user_id } })}
          accessibilityRole="button"
          accessibilityLabel={m.profile?.display_name ?? 'Student'}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2), minHeight: 56, backgroundColor: pressed ? colors.surface : 'transparent' })}
        >
          <Avatar path={m.profile?.avatar_path} name={m.profile?.display_name} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{m.profile?.display_name ?? 'Student'}{m.user_id === me ? ' (you)' : ''}</Text>
            <Text style={{ fontSize: 14, color: colors.muted }}>
              {m.profile?.handle ? `@${m.profile.handle}` : ''}{m.role === 'admin' && chat?.kind === 'group' ? ' · Started the group' : ''}{m.status === 'request' ? ' · Hasn\'t accepted yet' : ''}
            </Text>
          </View>
        </Pressable>
      ))}

      <View style={{ padding: space(4), gap: space(3), marginTop: space(4) }}>
        {other ? (
          <>
            <Button title={`Report ${other.profile?.display_name.split(' ')[0] ?? 'this person'}`} kind="secondary" onPress={() => router.push({ pathname: '/report', params: { type: 'profile', id: other.user_id } })} />
            <Text style={{ color: colors.muted, fontSize: 13 }}>To report one message, hold it in the chat and tap Report. To block, open their profile.</Text>
          </>
        ) : null}
        {chat?.kind === 'group' ? <Button title="Leave group" kind="danger" onPress={() => setConfirmLeave(true)} /> : null}
      </View>
      <Confirm
        visible={confirmLeave}
        title="Leave this chat?"
        body={chat?.kind === 'page' ? 'You can join again from the page.' : 'Someone in the group will need to add you back.'}
        confirmLabel="Leave"
        destructive
        onConfirm={leave}
        onCancel={() => setConfirmLeave(false)}
      />
    </ScrollView>
  );
}

function Row({ label, icon, children }: { label: string; icon: (typeof icons)[keyof typeof icons]; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), minHeight: 56 }}>
      <Icon name={icon} color={colors.muted} />
      <Text style={{ flex: 1, fontSize: 16, color: colors.text }}>{label}</Text>
      {children}
    </View>
  );
}
