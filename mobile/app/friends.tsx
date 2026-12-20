import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text, TextInput } from '@/components/Text';
import { Button, Empty, ErrorText, Icon, icons, Segmented, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type Person = Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle' | 'class_year'>;
const PERSON = 'id, display_name, avatar_path, handle, class_year';
type Tab = 'requests' | 'friends' | 'find';

export default function Friends() {
  const { profile } = useSession();
  const [tab, setTab] = useState<Tab>('requests');
  const [incoming, setIncoming] = useState<Person[]>([]);
  const [sent, setSent] = useState<Person[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    const [{ data: inc }, { data: out }, { data: ids }] = await Promise.all([
      supabase.from('friend_requests').select('from_id').eq('to_id', profile.id).order('created_at', { ascending: false }),
      supabase.from('friend_requests').select('to_id').eq('from_id', profile.id).order('created_at', { ascending: false }),
      supabase.rpc('my_friend_ids'),
    ]);
    const people = async (list: string[]) =>
      list.length ? (((await supabase.from('profiles').select(PERSON).in('id', list).order('display_name')).data ?? []) as Person[]) : [];
    const [a, b, c] = await Promise.all([
      people((inc ?? []).map((r) => r.from_id)),
      people((out ?? []).map((r) => r.to_id)),
      people(((ids ?? []) as unknown as string[]).map(String)),
    ]);
    setIncoming(a);
    setSent(b);
    setFriends(c);
    if (!a.length && tab === 'requests' && c.length) setTab('friends');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    const s = query.trim().replace(/^@/, '').replace(/[%,()]/g, '');
    if (s.length < 2) return setFound([]);
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select(PERSON)
        .or(`display_name.ilike.%${s}%,handle.ilike.%${s}%`)
        .eq('onboarded', true)
        .neq('id', profile!.id)
        .order('display_name')
        .limit(30);
      setFound((data ?? []) as Person[]);
    }, 250);
    return () => clearTimeout(t);
  }, [query, profile]);

  async function respond(id: string, accept: boolean) {
    const { error: e } = await supabase.rpc('respond_friend_request', { p_from: id, p_accept: accept });
    setError(e ? friendlyError(e) : null);
    load();
  }
  async function cancel(id: string) {
    await supabase.rpc('cancel_friend_request', { p_to: id });
    load();
  }

  const data: { key: string; person?: Person; title?: string; kind?: 'incoming' | 'sent' | 'friend' | 'found' }[] = [];
  if (tab === 'requests') {
    incoming.forEach((p) => data.push({ key: `i${p.id}`, person: p, kind: 'incoming' }));
    if (sent.length) data.push({ key: 'sent', title: 'Sent' });
    sent.forEach((p) => data.push({ key: `s${p.id}`, person: p, kind: 'sent' }));
  } else if (tab === 'friends') friends.forEach((p) => data.push({ key: `f${p.id}`, person: p, kind: 'friend' }));
  else found.forEach((p) => data.push({ key: `q${p.id}`, person: p, kind: 'found' }));

  return (
    <View style={styles.screen}>
      <FlatList
        data={data}
        keyExtractor={(d) => d.key}
        ListHeaderComponent={
          <View style={{ paddingTop: space(2) }}>
            <Segmented
              options={[
                { key: 'requests', label: incoming.length ? `Requests (${incoming.length})` : 'Requests' },
                { key: 'friends', label: `Friends${friends.length ? ` (${friends.length})` : ''}` },
                { key: 'find', label: 'Find people' },
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === 'find' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(4), marginVertical: space(2), paddingHorizontal: space(3), borderRadius: radius, backgroundColor: colors.surface, minHeight: 44 }}>
                <Icon name={icons.search} size={18} color={colors.muted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search by name or @handle…"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  accessibilityLabel="Search people at your school"
                  style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: space(2) , outlineWidth: 0 }}
                />
              </View>
            ) : null}
            <ErrorText>{error}</ErrorText>
          </View>
        }
        renderItem={({ item }) =>
          item.title ? (
            <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '600', color: colors.muted, paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(2) }}>{item.title}</Text>
          ) : (
            <PersonRow p={item.person!}>
              {item.kind === 'incoming' ? (
                <View style={{ flexDirection: 'row', gap: space(2) }}>
                  <Button title="Accept" onPress={() => respond(item.person!.id, true)} style={{ minHeight: 36, paddingHorizontal: space(4) }} />
                  <Button title="Decline" kind="secondary" onPress={() => respond(item.person!.id, false)} style={{ minHeight: 36, paddingHorizontal: space(3) }} />
                </View>
              ) : item.kind === 'sent' ? (
                <Button title="Cancel" kind="secondary" onPress={() => cancel(item.person!.id)} style={{ minHeight: 36, paddingHorizontal: space(3) }} />
              ) : null}
            </PersonRow>
          )
        }
        ListEmptyComponent={
          tab === 'requests' ? (
            <Empty title="No friend requests" body="When someone at your school adds you, it shows up here." />
          ) : tab === 'friends' ? (
            <Empty title="No friends yet" body="Find classmates and teammates under Find people, then tap Add friend on their profile." />
          ) : query.trim().length >= 2 ? (
            <Empty title="No one found" body="Only students at your school show up here." />
          ) : (
            <Empty title="Find people at your school" body="Search by name or @handle." />
          )
        }
        contentContainerStyle={{ paddingBottom: space(16) }}
      />
    </View>
  );
}

function PersonRow({ p, children }: { p: Person; children?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${p.display_name}, view profile`} onPress={() => router.push(`/user/${p.id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44 }}>
        <Avatar path={p.avatar_path} name={p.display_name} size={44} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{p.display_name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 14, color: colors.muted }}>
            {[p.handle ? `@${p.handle}` : null, p.class_year ? `Class of ${p.class_year}` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
      {children}
    </View>
  );
}
