import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text, TextInput } from '@/components/Text';
import { Button, ErrorText, Icon, icons, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { createGroupChat, openDirectChat } from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { atMySchool } from '@/lib/school';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type Person = Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle' | 'class_year'>;
const PERSON = 'id, display_name, avatar_path, handle, class_year';
const MAX_GROUP = 49; // plus you = 50

// Start a chat: pick one person for a direct message, or several for a group chat.
// Friends are listed first; anyone else at your school can be found by search
// (their first message from you lands in their Message requests).
export default function NewMessage() {
  const { profile } = useSession();
  const [friends, setFriends] = useState<Person[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: ids } = await supabase.rpc('my_friend_ids');
      const list = ((ids ?? []) as unknown as string[]).map(String);
      if (!list.length) return;
      const { data } = await supabase.from('profiles').select(PERSON).in('id', list).order('display_name');
      setFriends((data ?? []) as Person[]);
    })();
  }, []);

  useEffect(() => {
    const s = query.trim().replace(/^@/, '').replace(/[%,()]/g, '');
    if (s.length < 2) return setFound([]);
    const t = setTimeout(async () => {
      const { data } = await atMySchool(supabase.from('profiles').select(PERSON))
        .or(`display_name.ilike.%${s}%,handle.ilike.%${s}%`)
        .eq('onboarded', true)
        .neq('id', profile!.id)
        .order('display_name')
        .limit(30);
      setFound((data ?? []) as Person[]);
    }, 250);
    return () => clearTimeout(t);
  }, [query, profile]);

  const isPicked = (id: string) => picked.some((p) => p.id === id);
  function toggle(p: Person) {
    setError(null);
    setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur.filter((x) => x.id !== p.id) : cur.length >= MAX_GROUP ? cur : [...cur, p]));
  }

  async function start() {
    if (!picked.length) return;
    setBusy(true);
    setError(null);
    try {
      const id = picked.length === 1 ? await openDirectChat(picked[0].id) : await createGroupChat(title.trim(), picked.map((p) => p.id));
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const searching = query.trim().length >= 2;
  const list = searching ? found : friends;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'New message' }} />
      <View style={{ paddingHorizontal: space(4), paddingTop: space(3) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), borderRadius: radius, backgroundColor: colors.surface, minHeight: 44 }}>
          <Icon name={icons.search} size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name or @handle…"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search people at your school"
            style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: space(2), outlineWidth: 0 }}
          />
        </View>
        {picked.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) }}>
            {picked.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => toggle(p)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${p.display_name}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space(1), paddingLeft: space(1), paddingRight: space(2), paddingVertical: space(1), borderRadius: 999, backgroundColor: colors.primarySoft }}
              >
                <Avatar path={p.avatar_path} name={p.display_name} size={24} />
                <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '600' }}>{p.display_name.split(' ')[0]}</Text>
                <Icon name={icons.close} size={14} color={colors.primary} />
              </Pressable>
            ))}
          </View>
        ) : null}
        {picked.length > 1 ? (
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={60}
            placeholder="Group name (optional)"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Group name"
            style={[styles.input, { marginTop: space(3) }]}
          />
        ) : null}
        <ErrorText>{error}</ErrorText>
      </View>
      <Text style={{ fontSize: 15, fontWeight: '600', color: colors.muted, paddingHorizontal: space(4), paddingTop: space(4), paddingBottom: space(2) }} accessibilityRole="header">
        {searching ? 'People at your school' : 'Your friends'}
      </Text>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={{ color: colors.muted, paddingHorizontal: space(4), fontSize: 15 }}>
            {searching ? 'No one found.' : 'Search for anyone at your school. People who aren\'t your friends get your message as a request.'}
          </Text>
        }
        renderItem={({ item }) => {
          const on = isPicked(item.id);
          return (
            <Pressable
              onPress={() => toggle(item)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={item.display_name}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2), minHeight: 56, backgroundColor: pressed ? colors.surface : 'transparent' })}
            >
              <Avatar path={item.avatar_path} name={item.display_name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{item.display_name}</Text>
                <Text style={{ fontSize: 14, color: colors.muted }}>@{item.handle}{item.class_year ? ` · '${String(item.class_year).slice(2)}` : ''}</Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name={icons.check} size={14} color={colors.primaryText} /> : null}
              </View>
            </Pressable>
          );
        }}
      />
      <View style={{ padding: space(4), borderTopWidth: 1, borderTopColor: colors.line }}>
        <Button
          title={picked.length > 1 ? `Start group chat (${picked.length + 1})` : 'Chat'}
          onPress={start}
          loading={busy}
          disabled={!picked.length}
        />
      </View>
    </View>
  );
}
