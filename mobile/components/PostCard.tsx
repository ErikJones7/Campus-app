import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, radius, space, T } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSignedUrls } from '@/lib/images';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Post } from '@/lib/types';
import { Avatar } from './Avatar';
import { ActionSheet, Confirm, Icon, icons, type SheetAction } from './ui';

const KIND_BADGE = {
  question: { label: 'Question', icon: icons.question },
  note: { label: 'Notes', icon: icons.note },
  announcement: { label: 'Announcement', icon: icons.megaphone },
} as const;

export function PostCard({ post, liked, onChanged, linkToDetail = true, canManage, showGroup }: {
  post: Post; liked: boolean; onChanged: () => void; linkToDetail?: boolean; canManage?: boolean; showGroup?: boolean;
}) {
  const { profile, refreshProfile } = useSession();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<null | 'delete' | 'block'>(null);
  const [isLiked, setLiked] = useState(liked);
  const [likes, setLikes] = useState(post.like_count);
  const urls = useSignedUrls('post-images', post.image_paths);
  const mine = post.author_id === profile?.id;
  const mod = isModerator(profile);

  async function toggleLike() {
    const next = !isLiked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    const { error } = next
      ? await supabase.from('post_likes').insert({ post_id: post.id, user_id: profile!.id })
      : await supabase.from('post_likes').delete().eq('post_id', post.id).eq('user_id', profile!.id);
    if (error) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    }
  }

  async function doDelete() {
    setConfirm(null);
    const { error } = await supabase.from('posts').delete().eq('id', post.id);
    if (error) alert(friendlyError(error));
    onChanged();
  }

  async function doBlock() {
    setConfirm(null);
    const { error } = await supabase.from('blocks').insert({ blocker_id: profile!.id, blocked_id: post.author_id });
    if (error && !error.message.includes('duplicate')) alert(friendlyError(error));
    onChanged();
  }

  async function setHidden(hidden: boolean) {
    const { error } = mod
      ? await supabase.rpc('mod_set_hidden', { p_target_type: 'post', p_target_id: post.id, p_hidden: hidden })
      : await supabase.rpc('leader_hide_post', { p_post: post.id, p_hidden: hidden });
    if (error) alert(friendlyError(error));
    onChanged();
  }

  async function togglePin() {
    const pinned = profile?.pinned_post_id === post.id;
    const { error } = await supabase.from('profiles').update({ pinned_post_id: pinned ? null : post.id }).eq('id', profile!.id);
    if (error) alert(friendlyError(error));
    await refreshProfile();
    onChanged();
  }

  const actions: SheetAction[] = [];
  if (mine && !post.group_id) actions.push({ label: profile?.pinned_post_id === post.id ? 'Unpin from profile' : 'Pin to profile', onPress: togglePin });
  if (!mine) actions.push({ label: 'Report post', onPress: () => router.push({ pathname: '/report', params: { type: 'post', id: post.id } }) });
  if (!mine) actions.push({ label: `Block ${post.author?.display_name ?? 'this person'}`, destructive: true, onPress: () => setConfirm('block') });
  if (mod && !mine) actions.push({ label: post.hidden ? 'Unhide post (moderator)' : 'Hide post (moderator)', onPress: () => setHidden(!post.hidden) });
  else if (canManage && !mine && post.group_id) actions.push({ label: post.hidden ? 'Unhide post (page leader)' : 'Hide post (page leader)', onPress: () => setHidden(!post.hidden) });
  if (mine || mod || (canManage && post.group_id)) actions.push({ label: 'Delete post', destructive: true, onPress: () => setConfirm('delete') });

  return (
    <View style={{ paddingHorizontal: space(4), paddingVertical: space(4), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      {post.hidden ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginBottom: space(2) }}>
          <Icon name={icons.eyeOff} size={16} color={colors.warning} />
          <Text style={{ color: colors.warning, fontSize: 13 }}>Hidden from students{post.report_count ? ` · ${post.report_count} reports` : ''}</Text>
        </View>
      ) : null}
      {post.kind !== 'post' || (showGroup && post.group) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginBottom: space(2), flexWrap: 'wrap' }}>
          {post.kind !== 'post' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
              <Icon name={KIND_BADGE[post.kind].icon} size={14} color={colors.accentInk} />
              <Text style={{ color: colors.accentInk, fontSize: 13, fontWeight: '600' }}>{KIND_BADGE[post.kind].label}</Text>
            </View>
          ) : null}
          {showGroup && post.group ? (
            <Pressable accessibilityRole="link" onPress={() => router.push(`/group/${post.group!.id}`)} hitSlop={10}>
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '500' }}>in {post.group.name}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {post.flagged && mod ? <Text style={{ color: colors.warning, fontSize: 13, marginBottom: space(2) }}>Flagged by the keyword filter</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${post.author?.display_name || 'Student'}, view profile`} onPress={() => router.push(`/user/${post.author_id}`)} style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: space(3) }}>
          <Avatar path={post.author?.avatar_path} name={post.author?.display_name} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
              <Text style={{ fontWeight: '600', fontSize: 15, color: colors.text }}>{post.author?.display_name || 'Student'}</Text>
              {post.author?.role === 'ambassador' ? <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '500' }}>Ambassador</Text> : null}
            </View>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {post.author?.class_year ? `Class of ${post.author.class_year} · ` : ''}
              {timeAgo(post.created_at)}
            </Text>
          </View>
        </Pressable>
        {actions.length ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Post options" onPress={() => setMenu(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -space(2) }}>
            <Icon name={icons.more} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <Pressable accessibilityRole={linkToDetail ? 'link' : undefined} accessibilityHint={linkToDetail ? 'Opens the post and its comments' : undefined} disabled={!linkToDetail} onPress={() => router.push(`/post/${post.id}`)}>
        {post.body ? <Text style={[T.body, { marginTop: space(2) }]}>{post.body}</Text> : null}
        {urls.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1), marginTop: space(3) }}>
            {urls.map((u, i) =>
              u ? (
                <Image
                  key={i}
                  source={{ uri: u }}
                  style={{ width: urls.length === 1 ? '100%' : '49%', aspectRatio: urls.length === 1 ? 4 / 3 : 1, borderRadius: radius, backgroundColor: colors.line }}
                  contentFit="cover"
                />
              ) : null,
            )}
          </View>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: space(4), marginTop: space(1), marginLeft: -space(2), marginBottom: -space(2) }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: isLiked }}
          accessibilityLabel={`${isLiked ? 'Unlike' : 'Like'}, ${likes} like${likes === 1 ? '' : 's'}`}
          onPress={toggleLike}
          style={styles2.action}>
          <Icon name={isLiked ? icons.heartFill : icons.heart} size={20} color={isLiked ? colors.danger : colors.muted} />
          <Text style={styles2.count}>{likes}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Comments, ${post.comment_count}`} onPress={() => router.push(`/post/${post.id}`)} style={styles2.action}>
          <Icon name={icons.comment} size={20} color={colors.muted} />
          <Text style={styles2.count}>{post.comment_count}</Text>
        </Pressable>
      </View>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm
        visible={confirm === 'delete'}
        title="Delete this post?"
        body="This can't be undone."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={doDelete}
      />
      <Confirm
        visible={confirm === 'block'}
        title={`Block ${post.author?.display_name ?? 'this person'}?`}
        body="You won't see each other's posts, comments, suggestions or profiles. They aren't told. You can unblock in Settings."
        confirmLabel="Block"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={doBlock}
      />
    </View>
  );
}

const styles2 = StyleSheet.create({
  action: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), minHeight: 44, minWidth: 44, paddingHorizontal: space(2) },
  count: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
});

export const POST_SELECT = '*, author:profiles!posts_author_id_fkey(id, display_name, avatar_path, role, class_year), group:groups!posts_group_id_fkey(id, name, kind)';
