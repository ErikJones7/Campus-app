import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { Avatar } from '@/components/Avatar';
import { POST_SELECT, PostCard } from '@/components/PostCard';
import { ActionSheet, Button, Empty, ErrorText, Icon, icons, LoadFailed, RetryBar, styles, type SheetAction } from '@/components/ui';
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
  const [reposted, setReposted] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<Comment | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    const { data: p, error: e } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
    if (e) return setLoadError(friendlyError(e));
    setLoadError(null);
    if (!p) return setMissing(true);
    setPost(p as unknown as Post);
    const [{ data: l }, { data: r }] = await Promise.all([
      supabase.from('post_likes').select('post_id').eq('post_id', id).eq('user_id', profile!.id),
      supabase.from('post_reposts').select('post_id').eq('post_id', id).eq('user_id', profile!.id),
    ]);
    setLiked(!!l?.length);
    setReposted(!!r?.length);
    const { data: c } = await supabase
      .from('comments')
      .select('*, author:profiles!comments_author_id_fkey(id, display_name, avatar_path, role, handle)')
      .eq('post_id', id)
      .order('created_at');
    setComments((c ?? []) as unknown as Comment[]);
    setVersion((v) => v + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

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
    if (!mine) a.push({ label: 'Report reply', onPress: () => router.push({ pathname: '/report', params: { type: 'comment', id: c.id } }) });
    if (mod && !mine)
      a.push({
        label: c.hidden ? 'Unhide reply (moderator)' : 'Hide reply (moderator)',
        onPress: async () => {
          const { error } = await supabase.rpc('mod_set_hidden', { p_target_type: 'comment', p_target_id: c.id, p_hidden: !c.hidden });
          if (error) alert(friendlyError(error));
          load();
        },
      });
    if (mine || mod)
      a.push({
        label: 'Delete reply',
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
  if (!post) return loadError ? <LoadFailed message={loadError} onRetry={load} /> : <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator accessibilityLabel="Loading post" color={colors.primary} /></View>;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <FlatList
        data={comments}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={<><RetryBar message={loadError} onRetry={load} /><PostCard key={version} post={post} liked={liked} reposted={reposted} onChanged={load} onDeleted={() => (router.canGoBack() ? router.back() : router.replace('/'))} linkToDetail={false} large /></>}
        ListEmptyComponent={<Text style={[styles.muted, { textAlign: 'center', marginTop: space(6) }]}>No replies yet. Start the conversation.</Text>}
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', gap: space(3), paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
            <Pressable accessibilityRole="link" accessibilityLabel={`${item.author?.display_name || 'Student'}, view profile`} onPress={() => router.push(`/user/${item.author_id}`)}>
              <Avatar path={item.author?.avatar_path} name={item.author?.display_name} size={40} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: colors.muted }}>
                  <Text style={{ fontWeight: '700', color: colors.text, fontSize: 15 }}>{item.author?.display_name || 'Student'}</Text>
                  {item.author?.handle ? ` @${item.author.handle}` : ''} · {timeAgo(item.created_at)}
                </Text>
                <Pressable accessibilityRole="button" hitSlop={10} accessibilityLabel="Reply options" onPress={() => setMenuFor(item)} style={{ width: 32, alignItems: 'flex-end' }}>
                  <Icon name={icons.more} size={18} color={colors.muted} />
                </Pressable>
              </View>
              {post?.author?.handle ? <Text style={{ color: colors.muted, fontSize: 13 }}>Replying to <Text style={{ color: colors.primary, fontSize: 13 }}>@{post.author.handle}</Text></Text> : null}
              {item.hidden ? <Text style={{ color: colors.warning, fontSize: 13 }}>Hidden from students</Text> : null}
              <Text style={{ color: colors.text, fontSize: 16, marginTop: 2, lineHeight: 22 }}>{item.body}</Text>
            </View>
          </View>
        )}
        contentContainerStyle={{ paddingBottom: space(6) }}
      />
      <View style={{ paddingHorizontal: space(3), paddingVertical: space(2), borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.bg }}>
        <ErrorText>{error}</ErrorText>
        <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Post your reply…"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Your reply"
            style={[styles.input, { flex: 1, borderRadius: 999, backgroundColor: colors.surface, borderColor: colors.surface }]}
            maxLength={2000}
            onSubmitEditing={send}
          />
          <Button title="Reply" onPress={send} loading={busy} disabled={!text.trim()} style={{ borderRadius: 999, minHeight: 44 }} />
        </View>
      </View>
      <ActionSheet visible={!!menuFor} onClose={() => setMenuFor(null)} actions={menuFor ? commentActions(menuFor) : []} />
    </KeyboardAvoidingView>
  );
}
