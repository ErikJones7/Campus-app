import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/Text';
import { accents, colors, space, type AccentName } from '@/constants/theme';
import { myMemberships } from '@/lib/groups';
import { supabase } from '@/lib/supabase';
import type { Honor, Membership, Post, Profile } from '@/lib/types';
import { Avatar } from './Avatar';
import { Banner, VerifiedMark } from './Pages';
import { POST_SELECT, PostCard } from './PostCard';
import { Badge, Chip, Icon, icons, SectionTitle } from './ui';

const LEVEL: Record<string, string> = { school: 'School', conference: 'Conference', regional: 'Regional', state: 'State', national: 'National' };

export function accentColor(p: Pick<Profile, 'accent'>) {
  return accents[(p.accent as AccentName) in accents ? (p.accent as AccentName) : 'evergreen'];
}

export function ProfileHeader({ p, schoolName, children, refreshKey }: { p: Profile; schoolName?: string; children?: React.ReactNode; refreshKey?: unknown }) {
  const [honors, setHonors] = useState<Honor[]>([]);
  const [groups, setGroups] = useState<Membership[]>([]);
  const [pinned, setPinned] = useState<Post | null>(null);
  const accent = accentColor(p);

  useEffect(() => {
    supabase
      .from('profile_honors')
      .select('*, group:groups(id, name)')
      .eq('user_id', p.id)
      .order('year', { ascending: false, nullsFirst: false })
      .then(({ data }) => setHonors((data ?? []) as unknown as Honor[]));
    myMemberships(p.id).then((m) => setGroups(m.filter((x) => x.group!.kind !== 'class'))).catch(() => {});
    if (p.pinned_post_id) {
      supabase.from('posts').select(POST_SELECT).eq('id', p.pinned_post_id).maybeSingle().then(({ data }) => setPinned((data as unknown as Post) ?? null));
    } else setPinned(null);
  }, [p.id, p.pinned_post_id, refreshKey]);

  const line = [p.class_year ? `Class of ${p.class_year}` : null, p.major, p.hometown ? `From ${p.hometown}` : null].filter(Boolean).join(' · ');
  const championships = honors.filter((h) => h.kind === 'championship');
  const awards = honors.filter((h) => h.kind !== 'championship');

  return (
    <View style={{ marginBottom: space(3) }}>
      <Banner path={p.banner_path} height={130} color={accent} />
      <View style={{ paddingHorizontal: space(4), marginTop: -44 }}>
        <View style={{ borderWidth: 4, borderColor: colors.bg, borderRadius: 999, alignSelf: 'flex-start' }}>
          <View style={{ borderWidth: 3, borderColor: accent, borderRadius: 999 }}>
            <Avatar path={p.avatar_path} name={p.display_name} size={84} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space(2), marginTop: space(2) }}>
          <Text style={{ fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.text }}>{p.display_name}</Text>
          {p.pronouns ? <Text style={{ color: colors.muted, fontSize: 15 }}>{p.pronouns}</Text> : null}
        </View>
        {p.role === 'ambassador' ? <View style={{ marginTop: space(1.5) }}><Badge text="Student ambassador" color={accent} /></View> : null}
        {line ? <Text style={{ color: colors.muted, marginTop: space(1.5) }}>{line}</Text> : null}
        {schoolName ? <Text style={{ color: colors.muted, marginTop: 2 }}>{schoolName}</Text> : null}
        {p.bio ? <Text style={{ color: colors.text, marginTop: space(3), lineHeight: 21 }}>{p.bio}</Text> : null}
        {children}
      </View>

      {groups.length ? (
        <>
          <SectionTitle>Teams and clubs</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), paddingHorizontal: space(4) }}>
            {groups.map((m) => (
              <Chip
                key={m.group_id}
                icon={m.group!.kind === 'team' ? icons.sports : icons.clubs}
                label={`${m.group!.name}${m.title ? ` · ${m.title}` : ''}`}
                onPress={() => router.push(`/group/${m.group_id}`)}
              />
            ))}
          </View>
        </>
      ) : null}

      {championships.length ? (
        <>
          <SectionTitle>Championships</SectionTitle>
          {championships.map((h) => <HonorRow key={h.id} h={h} accent={accent} />)}
        </>
      ) : null}
      {awards.length ? (
        <>
          <SectionTitle>Awards and honors</SectionTitle>
          {awards.map((h) => <HonorRow key={h.id} h={h} accent={accent} />)}
        </>
      ) : null}

      {pinned ? (
        <>
          <SectionTitle>Pinned</SectionTitle>
          <PostCard post={pinned} liked={false} onChanged={() => {}} />
        </>
      ) : null}
      <SectionTitle>Posts</SectionTitle>
    </View>
  );
}

function HonorRow({ h, accent }: { h: Honor; accent: string }) {
  const sub = [h.level ? LEVEL[h.level] : null, h.group?.name, h.year].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2) }}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: h.kind === 'championship' ? colors.accentSoft : colors.chip, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.trophy} size={18} color={h.kind === 'championship' ? colors.accentText : accent} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
          <Text style={{ fontWeight: '600', color: colors.text, fontSize: 15, flexShrink: 1 }}>{h.title}</Text>
          {h.verified_at ? <VerifiedMark size={15} /> : null}
        </View>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          {sub}
          {sub ? ' · ' : ''}
          {h.verified_at ? 'Verified' : 'Self-reported'}
        </Text>
      </View>
    </View>
  );
}
