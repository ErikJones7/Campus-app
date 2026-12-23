import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { accents, colors, space, type AccentName } from '@/constants/theme';
import { POST_SELECT } from '@/lib/feed';
import { myMemberships } from '@/lib/groups';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Honor, Membership, Post, Profile, ProfileSocial } from '@/lib/types';
import { Avatar } from './Avatar';
import { Feed } from './Feed';
import { Banner, VerifiedMark } from './Pages';
import { PostCard } from './PostCard';
import { Button, Chip, Empty, Icon, icons, Segmented } from './ui';

const LEVEL: Record<string, string> = { school: 'School', conference: 'Conference', regional: 'Regional', state: 'State', national: 'National' };
type Tab = 'posts' | 'replies' | 'media' | 'awards';

export function accentColor(p: Pick<Profile, 'accent'>) {
  return accents[(p.accent as AccentName) in accents ? (p.accent as AccentName) : 'evergreen'];
}

// A profile laid out like a timeline app: banner, big photo overlapping it, name, @handle, bio,
// friend counts, then Posts / Replies / Media / Awards.
export function ProfileView({ p, schoolName, actions, notice, refreshKey }: {
  p: Profile; schoolName?: string; actions?: ReactNode; notice?: ReactNode; refreshKey?: unknown;
}) {
  const [tab, setTab] = useState<Tab>('posts');
  const [social, setSocial] = useState<ProfileSocial | null>(null);
  const [groups, setGroups] = useState<Membership[]>([]);
  const [pinned, setPinned] = useState<Post | null>(null);
  const accent = accentColor(p);

  useFocusEffect(
    useCallback(() => {
      supabase.rpc('profile_social', { p_user: p.id }).then(({ data }) => setSocial((data as ProfileSocial) ?? null));
    }, [p.id]),
  );

  useEffect(() => {
    myMemberships(p.id).then((m) => setGroups(m.filter((x) => x.group!.kind === 'team' || x.group!.kind === 'club'))).catch(() => {});
    if (p.pinned_post_id) {
      supabase.from('posts').select(POST_SELECT).eq('id', p.pinned_post_id).maybeSingle().then(({ data }) => setPinned((data as unknown as Post) ?? null));
    } else setPinned(null);
  }, [p.id, p.pinned_post_id, refreshKey]);

  const meta = [p.class_year ? `Class of ${p.class_year}` : null, p.major, p.hometown ? `From ${p.hometown}` : null].filter(Boolean).join(' · ');

  const header = (
    <View>
      <Banner path={p.banner_path} height={120} color={accent} />
      <View style={{ paddingHorizontal: space(4) }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -40 }}>
          <View style={{ borderWidth: 4, borderColor: colors.bg, borderRadius: 999 }}>
            <Avatar path={p.avatar_path} name={p.display_name} size={80} />
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(1) }}>{actions}</View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), marginTop: space(2) }}>
          <Text style={{ fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text, flexShrink: 1 }}>{p.display_name}</Text>
          {p.role === 'ambassador' ? <VerifiedMark size={18} /> : null}
        </View>
        <Text style={{ color: colors.muted, fontSize: 15 }}>
          {[p.handle ? `@${p.handle}` : null, p.pronouns].filter(Boolean).join(' · ')}
        </Text>
        {p.role === 'ambassador' ? <Text style={{ color: colors.text, fontSize: 14, marginTop: space(1), fontWeight: '600' }}>Student ambassador</Text> : null}
        {p.bio ? <Text style={{ color: colors.text, fontSize: 15, lineHeight: 21, marginTop: space(2) }}>{p.bio}</Text> : null}
        {meta || schoolName ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), marginTop: space(2) }}>
            <Icon name={icons.grad} size={15} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 14, flexShrink: 1 }}>{[meta, schoolName].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : null}
        {social ? (
          <View style={{ flexDirection: 'row', gap: space(4), marginTop: space(2) }}>
            <Pressable
              disabled={social.status !== 'self'}
              accessibilityRole={social.status === 'self' ? 'link' : undefined}
              onPress={() => router.push('/friends')}
              hitSlop={8}>
              <Text style={{ fontSize: 14, color: colors.muted }}>
                <Text style={{ fontWeight: '700', color: colors.text, fontSize: 14 }}>{social.friends}</Text> {social.friends === 1 ? 'friend' : 'friends'}
              </Text>
            </Pressable>
            {social.status !== 'self' && social.mutual ? (
              <Text style={{ fontSize: 14, color: colors.muted }}>
                <Text style={{ fontWeight: '700', color: colors.text, fontSize: 14 }}>{social.mutual}</Text> mutual
              </Text>
            ) : null}
          </View>
        ) : null}
        {groups.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) }}>
            {groups.map((m) => (
              <Chip
                key={m.group_id}
                icon={m.group!.kind === 'team' ? icons.sports : icons.clubs}
                label={`${m.group!.name}${m.title ? ` · ${m.title}` : ''}`}
                onPress={() => router.push(`/group/${m.group_id}`)}
              />
            ))}
          </View>
        ) : null}
        {notice}
      </View>
      <View style={{ marginTop: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
        <Segmented
          options={[
            { key: 'posts', label: 'Posts' },
            { key: 'replies', label: 'Replies' },
            { key: 'media', label: 'Media' },
            { key: 'awards', label: 'Awards' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'posts' && pinned ? (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), paddingHorizontal: space(4), paddingTop: space(3), marginLeft: 24 }}>
            <Icon name={icons.pin} size={13} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>Pinned</Text>
          </View>
          <PostCard post={pinned} liked={false} onChanged={() => {}} />
        </View>
      ) : null}
    </View>
  );

  if (tab === 'replies') return <Replies userId={p.id} header={header} />;
  if (tab === 'awards') return <Awards userId={p.id} mine={social?.status === 'self'} header={header} accent={accent} refreshKey={refreshKey} />;
  return (
    <Feed
      key={tab}
      authorId={p.id}
      mediaOnly={tab === 'media'}
      showGroup
      reloadKey={refreshKey}
      emptyTitle={tab === 'media' ? 'No photos yet' : 'No posts yet'}
      header={header}
    />
  );
}

type Reply = { id: string; body: string; created_at: string; post_id: string; post: { body: string; author: { display_name: string } | null } | null };

function Replies({ userId, header }: { userId: string; header: ReactNode }) {
  const [rows, setRows] = useState<Reply[] | null>(null);
  useEffect(() => {
    supabase
      .from('comments')
      .select('id, body, created_at, post_id, post:posts(body, author:profiles!posts_author_id_fkey(display_name))')
      .eq('author_id', userId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setRows(((data ?? []) as unknown as Reply[]).filter((r) => r.post)));
  }, [userId]);
  return (
    <FlatList
      data={rows ?? []}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={<>{header}</>}
      ListEmptyComponent={rows ? <Empty title="No replies yet" /> : <ActivityIndicator style={{ marginTop: space(8) }} color={colors.primary} />}
      contentContainerStyle={{ paddingBottom: space(20) }}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="link"
          accessibilityHint="Opens the post"
          onPress={() => router.push(`/post/${item.post_id}`)}
          style={({ pressed }) => ({ paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: pressed ? colors.surface : colors.bg })}>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>
            Replying to {item.post?.author?.display_name ?? 'a post'} · {timeAgo(item.created_at)}
          </Text>
          <Text style={{ color: colors.text, fontSize: 16, lineHeight: 22, marginTop: 2 }}>{item.body}</Text>
          {item.post?.body ? (
            <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 14, marginTop: space(1.5), paddingLeft: space(3), borderLeftWidth: 2, borderLeftColor: colors.border }}>
              {item.post.body}
            </Text>
          ) : null}
        </Pressable>
      )}
    />
  );
}

function Awards({ userId, mine, header, accent, refreshKey }: { userId: string; mine: boolean; header: ReactNode; accent: string; refreshKey?: unknown }) {
  const [honors, setHonors] = useState<Honor[] | null>(null);
  useEffect(() => {
    supabase
      .from('profile_honors')
      .select('*, group:groups(id, name)')
      .eq('user_id', userId)
      .order('kind')
      .order('year', { ascending: false, nullsFirst: false })
      .then(({ data }) => setHonors((data ?? []) as unknown as Honor[]));
  }, [userId, refreshKey]);
  const sorted = (honors ?? []).slice().sort((a, b) => Number(b.kind === 'championship') - Number(a.kind === 'championship'));
  return (
    <FlatList
      data={sorted}
      keyExtractor={(h) => h.id}
      ListHeaderComponent={<>{header}</>}
      ListEmptyComponent={
        !honors ? <ActivityIndicator style={{ marginTop: space(8) }} color={colors.primary} />
        : mine ? <Empty title="No awards yet" body="Championships and awards show up here, with a check once a captain or ambassador verifies them." action={{ label: 'Add an award', onPress: () => router.push('/settings/honors') }} />
        : <Empty title="No awards yet" />
      }
      ListFooterComponent={mine && honors?.length ? <Button title="Add or remove awards" kind="secondary" onPress={() => router.push('/settings/honors')} style={{ margin: space(4) }} /> : undefined}
      contentContainerStyle={{ paddingBottom: space(20) }}
      renderItem={({ item }) => <HonorRow h={item} accent={accent} />}
    />
  );
}

function HonorRow({ h, accent }: { h: Honor; accent: string }) {
  const sub = [h.kind === 'championship' ? 'Championship' : 'Award', h.level ? LEVEL[h.level] : null, h.group?.name, h.year].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: h.kind === 'championship' ? colors.accentSoft : colors.chip, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.trophy} size={19} color={h.kind === 'championship' ? colors.accentInk : colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
          <Text style={{ fontWeight: '700', color: colors.text, fontSize: 15, flexShrink: 1 }}>{h.title}</Text>
          {h.verified_at ? <VerifiedMark size={15} /> : null}
        </View>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          {sub}
          {' · '}
          {h.verified_at ? 'Verified' : 'Self-reported'}
        </Text>
      </View>
    </View>
  );
}
