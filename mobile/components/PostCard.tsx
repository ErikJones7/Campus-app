import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { APP_NAME } from '@/constants/config';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { POST_SELECT } from '@/lib/feed';
import { useSignedUrls } from '@/lib/images';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Post } from '@/lib/types';
import { Avatar } from './Avatar';
import { GroupAvatar, VerifiedMark } from './Pages';
import { PostMedia } from './PostMedia';
import { SharedCard } from './SharedCard';
import { ActionSheet, Confirm, Icon, icons, type SheetAction } from './ui';

export { POST_SELECT };

const KIND_WORD = { question: 'Question', note: 'Notes' } as const;

// One post, laid out like a timeline: picture on the left, name, @handle and time on one line,
// then the words, an optional photo, and reply / repost / like / share underneath.
export function PostCard({ post, liked, reposted = false, onChanged, onDeleted, onPageChanged, pinned, linkToDetail = true, canManage, showGroup, large }: {
  post: Post; liked: boolean; reposted?: boolean; onChanged: () => void; onDeleted?: () => void; onPageChanged?: () => void; pinned?: boolean; linkToDetail?: boolean; canManage?: boolean; showGroup?: boolean; large?: boolean;
}) {
  const { profile, refreshProfile } = useSession();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<null | 'delete' | 'block'>(null);
  const [isLiked, setLiked] = useState(liked);
  const [likes, setLikes] = useState(post.like_count);
  const [isReposted, setReposted] = useState(reposted);
  const [reposts, setReposts] = useState(post.repost_count ?? 0);
  const mine = post.author_id === profile?.id;
  const mod = isModerator(profile);
  // Leaders' announcements on a club or team page appear as the page itself.
  const asPage = post.kind === 'announcement' && post.group && post.group.kind !== 'year' ? post.group : null;
  const friendsOnly = post.audience === 'friends';
  const canRepost = !post.group_id && !post.hidden && !friendsOnly;
  const name = asPage ? asPage.name : post.author?.display_name || 'Student';

  async function toggleLike() {
    const next = !isLiked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    if (next) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const { error } = next
      ? await supabase.from('post_likes').insert({ post_id: post.id, user_id: profile!.id })
      : await supabase.from('post_likes').delete().eq('post_id', post.id).eq('user_id', profile!.id);
    if (error) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    }
  }

  async function toggleRepost() {
    const next = !isReposted;
    setReposted(next);
    setReposts((n) => n + (next ? 1 : -1));
    const { error } = next
      ? await supabase.from('post_reposts').insert({ post_id: post.id, user_id: profile!.id, school_id: profile!.school_id })
      : await supabase.from('post_reposts').delete().eq('post_id', post.id).eq('user_id', profile!.id);
    if (error) {
      setReposted(!next);
      setReposts((n) => n + (next ? -1 : 1));
      alert(friendlyError(error));
    }
  }

  function share() {
    // Shares the words only. Links into the app only open for students at the same school.
    Share.share({ message: `${post.body ? `“${post.body.slice(0, 280)}”\n` : ''}${name} on ${APP_NAME}` }).catch(() => {});
  }

  async function doDelete() {
    setConfirm(null);
    const { error } = await supabase.from('posts').delete().eq('id', post.id);
    if (error) return alert(friendlyError(error));
    (onDeleted ?? onChanged)();
  }

  async function doBlock() {
    setConfirm(null);
    const { error } = await supabase.from('blocks').insert({ blocker_id: profile!.id, blocked_id: post.author_id });
    if (error && !error.message.includes('duplicate')) alert(friendlyError(error));
    (onDeleted ?? onChanged)();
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

  async function togglePagePin() {
    const { error } = await supabase.rpc('pin_group_post', { p_group: post.group_id, p_post: pinned ? null : post.id });
    if (error) return alert(friendlyError(error));
    onPageChanged?.();
  }

  const actions: SheetAction[] = [];
  if (mine && !post.hidden) actions.push({ label: 'Edit post', onPress: () => router.push({ pathname: '/post/edit', params: { id: post.id } }) });
  if (canManage && post.group_id && onPageChanged) actions.push({ label: pinned ? 'Unpin from this page' : 'Pin to the top of this page', onPress: togglePagePin });
  if (mine && !post.group_id) actions.push({ label: profile?.pinned_post_id === post.id ? 'Unpin from profile' : 'Pin to profile', onPress: togglePin });
  if (!mine) actions.push({ label: 'Report post', onPress: () => router.push({ pathname: '/report', params: { type: 'post', id: post.id } }) });
  if (!mine) actions.push({ label: `Block ${post.author?.display_name ?? 'this person'}`, destructive: true, onPress: () => setConfirm('block') });
  if (mod && !mine) actions.push({ label: post.hidden ? 'Unhide post (moderator)' : 'Hide post (moderator)', onPress: () => setHidden(!post.hidden) });
  else if (canManage && !mine && post.group_id) actions.push({ label: post.hidden ? 'Unhide post (page leader)' : 'Hide post (page leader)', onPress: () => setHidden(!post.hidden) });
  if (mine || mod || (canManage && post.group_id)) actions.push({ label: mine ? 'Delete post' : mod ? 'Delete post for everyone (moderator)' : 'Delete post for everyone (page leader)', destructive: true, onPress: () => setConfirm('delete') });

  const openAuthor = () => (asPage ? router.push(`/group/${asPage.id}`) : router.push(`/user/${post.author_id}`));
  const by = asPage ? `by ${post.author?.display_name ?? 'a leader'}` : post.author?.handle ? `@${post.author.handle}` : null;
  // Kept apart from the name and handle, so a long name never cuts off the time, "Edited" or "Friends".
  const when = [
    timeAgo(post.created_at),
    post.edited_at ? 'Edited' : null,
    friendsOnly ? 'Friends' : null,
  ].filter(Boolean).join(' · ');

  return (
    <View style={{ paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(1), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      {post.reposted_by ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginLeft: 24, marginBottom: space(1) }}>
          <Icon name={icons.repost} size={13} color={colors.muted} />
          <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>
            {post.reposted_by.id === profile?.id ? 'You reposted' : `${post.reposted_by.display_name} reposted`}
          </Text>
        </View>
      ) : null}
      {pinned ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginLeft: 24, marginBottom: space(1) }}>
          <Icon name={icons.pin} size={13} color={colors.muted} />
          <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>Pinned</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${name}, view ${asPage ? 'page' : 'profile'}`} onPress={openAuthor} hitSlop={4}>
          {asPage ? (
            <GroupAvatar group={{ ...asPage, code: null }} size={44} />
          ) : (
            <Avatar path={post.author?.avatar_path} name={post.author?.display_name} size={44} />
          )}
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={openAuthor} accessible={false} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(1), minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 15, color: colors.text, flexShrink: 1 }}>{name}</Text>
              {asPage?.verified || post.author?.role === 'ambassador' ? <VerifiedMark size={14} /> : null}
              {by ? <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 15, flexShrink: 2 }}>{by}</Text> : null}
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 15, flexShrink: 0 }}>{by ? `· ${when}` : when}</Text>
            </Pressable>
            {actions.length ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Post options" onPress={() => setMenu(true)} style={{ width: 36, height: 28, alignItems: 'flex-end', justifyContent: 'center' }} hitSlop={8}>
                <Icon name={icons.more} size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          {post.hidden ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), marginTop: space(1) }}>
              <Icon name={icons.eyeOff} size={14} color={colors.warning} />
              <Text style={{ color: colors.warning, fontSize: 13 }}>Hidden from students{post.report_count ? ` · ${post.report_count} reports` : ''}</Text>
            </View>
          ) : null}
          {post.flagged && mod ? <Text style={{ color: colors.warning, fontSize: 13, marginTop: space(1) }}>Flagged by the keyword filter</Text> : null}
          {post.kind === 'announcement' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1), marginTop: 2 }}>
              <Icon name={icons.megaphone} size={13} color={colors.accentInk} />
              <Text style={{ color: colors.accentInk, fontSize: 13, fontWeight: '600' }}>Announcement</Text>
            </View>
          ) : null}
          {(post.kind !== 'post' && post.kind !== 'announcement') || (showGroup && post.group && !asPage) ? (
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
              {post.kind !== 'post' && post.kind !== 'announcement' ? KIND_WORD[post.kind] : ''}
              {post.kind !== 'post' && post.kind !== 'announcement' && showGroup && post.group ? ' · ' : ''}
              {showGroup && post.group ? (
                <Text accessibilityRole="link" onPress={() => router.push(`/group/${post.group!.id}`)} style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                  {post.group.name}
                </Text>
              ) : null}
            </Text>
          ) : null}

          <Pressable accessibilityRole={linkToDetail ? 'link' : undefined} accessibilityHint={linkToDetail ? 'Opens the post and its replies' : undefined} disabled={!linkToDetail} onPress={() => router.push(`/post/${post.id}`)}>
            {post.body ? <Text style={{ fontSize: large ? 19 : 16, lineHeight: large ? 26 : 22, color: colors.text, marginTop: 2 }}>{post.body}</Text> : null}
            <PostMedia post={post} />
          </Pressable>
          <SharedCard event={post.event} game={post.game} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: -space(2), marginRight: space(6) }}>
            <Action icon={icons.comment} count={post.comment_count} label={`Reply, ${post.comment_count} ${post.comment_count === 1 ? 'reply' : 'replies'}`} onPress={() => router.push(`/post/${post.id}`)} />
            <Action
              icon={icons.repost}
              count={reposts}
              active={isReposted}
              activeColor={colors.repost}
              disabled={!canRepost}
              label={canRepost ? `${isReposted ? 'Undo repost' : 'Repost'}, ${reposts} repost${reposts === 1 ? '' : 's'}` : friendsOnly ? 'Friends-only posts can’t be reposted' : 'Posts on pages can’t be reposted'}
              onPress={toggleRepost}
            />
            <Action icon={isLiked ? icons.heartFill : icons.heart} count={likes} active={isLiked} activeColor={colors.like} label={`${isLiked ? 'Unlike' : 'Like'}, ${likes} like${likes === 1 ? '' : 's'}`} onPress={toggleLike} />
            <Action icon={icons.share} label="Share" onPress={share} />
          </View>
        </View>
      </View>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm visible={confirm === 'delete'} title="Delete this post?" body={mine ? "This can't be undone." : `${post.author?.display_name ?? 'The author'}'s post and its replies are deleted for everyone. This can't be undone.`} confirmLabel="Delete" destructive onCancel={() => setConfirm(null)} onConfirm={doDelete} />
      <Confirm
        visible={confirm === 'block'}
        title={`Block ${post.author?.display_name ?? 'this person'}?`}
        body="You won't see each other's posts, comments, stories or profiles, and you'll stop being friends. They aren't told. You can unblock in Settings."
        confirmLabel="Block"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={doBlock}
      />
    </View>
  );
}

function Action({ icon, count, label, onPress, active, activeColor, disabled }: {
  icon: (typeof icons)[keyof typeof icons]; count?: number; label: string; onPress: () => void; active?: boolean; activeColor?: string; disabled?: boolean;
}) {
  const color = active ? activeColor! : colors.muted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), minHeight: 44, minWidth: 44, paddingHorizontal: space(2), opacity: disabled ? 0.4 : 1 }}>
      <Icon name={icon} size={18} color={color} />
      {count ? <Text style={{ color, fontSize: 13, fontVariant: ['tabular-nums'] }}>{count}</Text> : null}
    </Pressable>
  );
}
