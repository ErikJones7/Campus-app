import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { Avatar } from '@/components/Avatar';
import { POST_SELECT, PostCard } from '@/components/PostCard';
import { ActionSheet, Button, Empty, ErrorText, Icon, icons, styles, type SheetAction } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Comment, Post } from '@/lib/types';

export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [post, setPost] = useState<Post | null>(null);
  const [liked, setLiked] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<Comment | null>(null);
  const [missing, setMissing] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    const { data: p } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
    if (!p) return setMissing(true);
    setPost(p as unknown as Post);
    const { data: l } = await supabase.from('post_likes').select('post_id').eq('post_id', id);
    setLiked(!!l?.length);
    const { data: c } = await supabase
      .from('comments')
      .select('*, author:profiles!comments_author_id_fkey(id, display_name, avatar_path, role)')
      .eq('post_id', id)
      .order('created_at');
    setComments((c ?? []) as unknown as Comment[]);
    setVersion((v) => v + 1);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('comments').insert({ post_id: id, body: text.trim() });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setText('');
    load();
  }

  function commentActions(c: Comment): SheetAction[] {
    const mine = c.author_id === profile?.id;
    const mod = isModerator(profile);
    const a: SheetAction[] = [];
    if (!mine) a.push({ label: 'Report comment', onPress: () => router.push({ pathname: '/report', params: { type: 'comment', id: c.id } }) });
    if (mod && !mine)
      a.push({
        label: c.hidden ? 'Unhide comment (moderator)' : 'Hide comment (moderator)',
        onPress: async () => {
          const { error } = await supabase.rpc('mod_set_hidden', { p_target_type: 'comment', p_target_id: c.id, p_hidden: !c.hidden });
          if (error) alert(friendlyError(error));
          load();
        },
      });
    if (mine || mod)
      a.push({
        label: 'Delete comment',
        destructive: true,
        onPress: async () => {
          const { error } = await supabase.from('comments').delete().eq('id', c.id);
          if (error) alert(friendlyError(error));
          load();
        },
      });
    return a;
  }

  if (missing) return <Empty title="This post isn't available" body="It may have been deleted or removed by a moderator." />;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <FlatList
        data={comments}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={post ? <View style={{ paddingTop: space(3) }}><PostCard key={version} post={post} liked={liked} onChanged={() => router.back()} linkToDetail={false} /></View> : undefined}
        ListEmptyComponent={post ? <Text style={[styles.muted, { textAlign: 'center', marginTop: space(4) }]}>No comments yet.</Text> : undefined}
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3) }}>
            <Pressable accessibilityRole="link" onPress={() => router.push(`/user/${item.author_id}`)}>
              <Avatar path={item.author?.avatar_path} name={item.author?.display_name} size={32} />
            </Pressable>
            <View style={{ flex: 1, backgroundColor: colors.card, borderRadius: 12, padding: space(3) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>
                  {item.author?.display_name || 'Student'} <Text style={styles.muted}>· {timeAgo(item.created_at)}</Text>
                </Text>
                <Pressable accessibilityRole="button" hitSlop={10} accessibilityLabel="Comment options" onPress={() => setMenuFor(item)}>
                  <Icon name={icons.more} size={18} color={colors.muted} />
                </Pressable>
              </View>
              {item.hidden ? <Text style={{ color: colors.warning, fontSize: 13 }}>Hidden from students</Text> : null}
              <Text style={{ color: colors.text, marginTop: space(1), lineHeight: 20 }}>{item.body}</Text>
            </View>
          </View>
        )}
        contentContainerStyle={{ paddingBottom: space(6) }}
      />
      <View style={{ padding: space(3), borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
        <ErrorText>{error}</ErrorText>
        <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Write a comment…"
            placeholderTextColor={colors.muted}
            style={[styles.input, { flex: 1 }]}
            maxLength={2000}
            onSubmitEditing={send}
          />
          <Button title="Send" onPress={send} loading={busy} disabled={!text.trim()} />
        </View>
      </View>
      <ActionSheet visible={!!menuFor} onClose={() => setMenuFor(null)} actions={menuFor ? commentActions(menuFor) : []} />
    </KeyboardAvoidingView>
  );
}
