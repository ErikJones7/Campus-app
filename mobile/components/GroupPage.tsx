import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_LABEL, loadGames, loadGroup, loadMembers } from '@/lib/groups';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Game, Group, Membership } from '@/lib/types';
import { Avatar } from './Avatar';
import { Feed } from './Feed';
import { Banner, Divider, GameRow, GroupAvatar, VerifiedMark } from './Pages';
import { ActionSheet, Button, Card, Confirm, Empty, ErrorText, Icon, icons, Segmented, type SheetAction } from './ui';

type Seg = 'posts' | 'members' | 'games';

export function GroupPage({ groupId }: { groupId: string }) {
  const { profile } = useSession();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Membership[]>([]);
  const [yearMembers, setYearMembers] = useState<{ id: string; display_name: string; avatar_path: string | null }[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [seg, setSeg] = useState<Seg>('posts');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [memberMenu, setMemberMenu] = useState<Membership | null>(null);
  const [confirm, setConfirm] = useState<null | 'leave' | 'hide' | 'remove'>(null);

  const load = useCallback(async () => {
    try {
      const g = await loadGroup(groupId);
      if (!g) return setMissing(true);
      if (g.merged_into) return router.replace(`/group/${g.merged_into}`);
      setGroup(g);
      if (g.kind === 'year') {
        const { data } = await supabase.from('profiles').select('id, display_name, avatar_path').eq('class_year', g.class_year!).eq('onboarded', true).order('display_name').limit(500);
        setYearMembers(data ?? []);
      } else {
        setMembers(await loadMembers(groupId));
      }
      if (g.kind === 'team') setGames(await loadGames({ teamId: groupId, limit: 100 }));
    } catch (e) {
      setNote(friendlyError(e));
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (missing) return <Empty title="This page isn't available" body="It may have been removed or it belongs to another class year." />;
  if (!group || !profile) return <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;

  const me = members.find((m) => m.user_id === profile.id);
  const mod = isModerator(profile) && (profile.role === 'owner' || group.school_id === profile.school_id);
  const leader = me?.role === 'leader';
  const canManage = group.kind !== 'year' && (leader || mod);
  const isYear = group.kind === 'year';
  const canPost = isYear ? profile.class_year === group.class_year : group.posting === 'leaders' ? leader : !!me;
  const leaders = members.filter((m) => m.role === 'leader');
  const label = KIND_LABEL[group.kind];

  async function rpc(name: string, args: Record<string, unknown>, done?: string) {
    setBusy(true);
    const { error } = await supabase.rpc(name, args);
    setBusy(false);
    if (error) setNote(friendlyError(error));
    else if (done) setNote(done);
    await load();
    return !error;
  }

  const actions: SheetAction[] = [];
  if (canManage) actions.push({ label: 'Edit page', onPress: () => router.push({ pathname: '/group/edit', params: { id: group.id } }) });
  if (mod && !isYear) {
    actions.push({ label: group.verified ? 'Remove verified mark (ambassador)' : 'Verify page (ambassador)', onPress: () => rpc('mod_verify_group', { p_group: group.id, p_verified: !group.verified }) });
    actions.push({ label: 'Merge into another page (ambassador)', onPress: () => router.push({ pathname: '/group/merge', params: { id: group.id } }) });
    actions.push({ label: group.hidden ? 'Unhide page (ambassador)' : 'Hide page (ambassador)', destructive: !group.hidden, onPress: () => (group.hidden ? rpc('mod_set_hidden', { p_target_type: 'group', p_target_id: group.id, p_hidden: false }) : setConfirm('hide')) });
  }
  if (!isYear && !leader && (group.kind === 'club' || group.kind === 'team'))
    actions.push({ label: group.kind === 'team' ? 'I\'m a captain or manager' : 'I\'m a leader of this club', onPress: () => router.push({ pathname: '/group/lead', params: { id: group.id, kind: group.kind } }) });
  if (!isYear) actions.push({ label: 'Report page', onPress: () => router.push({ pathname: '/report', params: { type: 'group', id: group.id } }) });

  const memberActions: SheetAction[] = memberMenu
    ? [
        { label: 'View profile', onPress: () => router.push(`/user/${memberMenu.user_id}`) },
        ...(canManage
          ? [
              memberMenu.role === 'leader'
                ? { label: 'Make a regular member', onPress: () => rpc('set_member', { p_group: group.id, p_user: memberMenu.user_id, p_role: 'member', p_title: null }) }
                : { label: group.kind === 'team' ? 'Make captain' : 'Make leader', onPress: () => rpc('set_member', { p_group: group.id, p_user: memberMenu.user_id, p_role: 'leader', p_title: group.kind === 'team' ? 'Captain' : 'Officer' }) },
              { label: 'Change title', onPress: () => router.push({ pathname: '/group/member-title', params: { group: group.id, user: memberMenu.user_id, role: memberMenu.role, title: memberMenu.title ?? '' } }) },
              ...(memberMenu.user_id !== profile.id ? [{ label: 'Remove from page', destructive: true, onPress: () => setConfirm('remove') }] : []),
            ]
          : []),
      ]
    : [];

  const segs: { key: Seg; label: string }[] = [{ key: 'posts', label: 'Posts' }];
  if (group.kind === 'team') segs.push({ key: 'games', label: 'Schedule' });
  segs.push({ key: 'members', label: isYear ? 'Classmates' : group.kind === 'team' ? 'Roster' : 'Members' });

  const subtitle = isYear
    ? `${yearMembers.length} classmate${yearMembers.length === 1 ? '' : 's'} on the app`
    : [label.one, group.code, group.sport, `${group.member_count} member${group.member_count === 1 ? '' : 's'}`].filter(Boolean).join(' · ');

  const header = (
    <View>
      <Banner path={group.banner_path} height={120} />
      <View style={{ paddingHorizontal: space(4), marginTop: -32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ borderWidth: 3, borderColor: colors.bg, borderRadius: 20 }}>
            <GroupAvatar group={group} size={68} />
          </View>
          <Pressable accessibilityLabel="Page options" onPress={() => setMenu(true)} hitSlop={10} style={{ padding: space(2) }}>
            <Icon name={icons.more} color={colors.primary} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(2) }}>
          <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, flexShrink: 1 }}>{group.name}</Text>
          {group.verified && !isYear ? <VerifiedMark size={20} /> : null}
        </View>
        <Text style={{ color: colors.muted, marginTop: 2 }}>{subtitle}</Text>
        {group.hidden ? <Text style={{ color: colors.warning, marginTop: space(1) }}>Hidden from students</Text> : null}
        {!group.verified && !isYear ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(1) }}>Added by a student · waiting for an ambassador to verify</Text> : null}
        {isYear ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(1) }}>Only the Class of {group.class_year} can see this page.</Text> : null}
        {group.description ? <Text style={{ color: colors.text, marginTop: space(3), lineHeight: 21 }}>{group.description}</Text> : null}
        {leaders.length ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>
            Run by {leaders.map((l) => `${l.profile?.display_name}${l.title ? ` (${l.title})` : ''}`).join(', ')}
          </Text>
        ): group.kind === 'club' || group.kind === 'team' ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>No {group.kind === 'team' ? 'captain' : 'leader'} yet.</Text>
        ) : null}
        {!isYear ? (
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            {me ? (
              <Button title={leader ? 'You lead this' : 'Joined'} kind="secondary" onPress={() => (leader ? null : setConfirm('leave'))} style={{ flex: 1 }} disabled={leader} />
            ) : (
              <Button title={group.kind === 'class' ? 'Join class' : group.kind === 'team' ? 'Follow team' : 'Join club'} onPress={() => rpc('join_group', { p_group: group.id })} loading={busy} style={{ flex: 1 }} />
            )}
            {canManage ? <Button title="Edit page" kind="secondary" onPress={() => router.push({ pathname: '/group/edit', params: { id: group.id } })} style={{ flex: 1 }} /> : null}
          </View>
        ) : null}
        <ErrorText>{note}</ErrorText>
      </View>
      <View style={{ height: space(4) }} />
      <Segmented<Seg> options={segs} value={seg} onChange={setSeg} />
      {seg === 'posts' && canPost ? (
        <Pressable
          onPress={() => router.push({ pathname: '/compose', params: { groupId: group.id, groupName: group.name, groupKind: group.kind, leader: leader ? '1' : '' } })}
          accessibilityRole="button"
          accessibilityLabel="Write a post on this page">
          <Card style={{ marginHorizontal: space(3), marginBottom: space(3), padding: space(3), flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <Avatar path={profile.avatar_path} name={profile.display_name} size={36} />
            <Text style={{ color: colors.muted, fontSize: 16 }}>
              {group.kind === 'class' ? 'Ask a question or share notes' : leader ? 'Post an update or announcement' : `Post to ${group.name}`}
            </Text>
          </Card>
        </Pressable>
      ) : null}
      {seg === 'posts' && !canPost && !isYear ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginBottom: space(3), paddingHorizontal: space(6) }}>
          {group.posting === 'leaders' ? `Only ${group.kind === 'team' ? 'captains' : 'leaders'} post here. Everyone can comment.` : `Join to post here.`}
        </Text>
      ) : null}
      {seg === 'games' && canManage ? (
        <View style={{ paddingHorizontal: space(3), marginBottom: space(3) }}>
          <Button title="Add a game" onPress={() => router.push({ pathname: '/game/edit', params: { team: group.id } })} />
        </View>
      ) : null}
    </View>
  );

  const sheets = (
    <>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <ActionSheet visible={!!memberMenu && confirm !== 'remove'} onClose={() => setMemberMenu(null)} actions={memberActions} title={memberMenu?.profile?.display_name} />
      <Confirm visible={confirm === 'leave'} title={`Leave ${group.name}?`} confirmLabel="Leave" onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); rpc('leave_group', { p_group: group.id }); }} />
      <Confirm visible={confirm === 'hide'} title="Hide this page?" body="Students won't see it or its posts. You can unhide it later." confirmLabel="Hide" destructive onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); rpc('mod_set_hidden', { p_target_type: 'group', p_target_id: group.id, p_hidden: true }); }} />
      <Confirm
        visible={confirm === 'remove'}
        title={`Remove ${memberMenu?.profile?.display_name ?? 'this member'}?`}
        confirmLabel="Remove"
        destructive
        onCancel={() => { setConfirm(null); setMemberMenu(null); }}
        onConfirm={() => { const m = memberMenu; setConfirm(null); setMemberMenu(null); if (m) rpc('set_member', { p_group: group.id, p_user: m.user_id, p_role: 'remove' }); }}
      />
    </>
  );

  if (seg === 'posts')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Feed groupId={group.id} canManage={canManage} header={header} emptyTitle="No posts yet" emptyBody={canPost ? 'Start the conversation.' : undefined} />
        {sheets}
      </View>
    );

  if (seg === 'games')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <FlatList
          data={games}
          keyExtractor={(g) => g.id}
          ListHeaderComponent={header}
          renderItem={({ item, index }) => (
            <View style={{ backgroundColor: colors.card }}>
              <GameRow game={item} showTeam={false} onPress={canManage ? () => router.push({ pathname: '/game/edit', params: { team: group.id, id: item.id } }) : undefined} />
              {index < games.length - 1 ? <Divider /> : null}
            </View>
          )}
          ListEmptyComponent={<Empty title="No games yet" body={canManage ? 'Add your schedule so the school can follow along.' : 'The captains haven\'t posted a schedule yet.'} />}
          contentContainerStyle={{ paddingBottom: space(24) }}
        />
        {sheets}
      </View>
    );

  const people = isYear
    ? yearMembers.map((p) => ({ key: p.id, id: p.id, name: p.display_name, avatar: p.avatar_path, sub: null as string | null, m: null as Membership | null }))
    : members.map((m) => ({ key: m.user_id, id: m.user_id, name: m.profile?.display_name ?? 'Student', avatar: m.profile?.avatar_path ?? null, sub: m.title ?? (m.role === 'leader' ? 'Leader' : null), m }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={people}
        keyExtractor={(p) => p.key}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: colors.card }}>
            <Pressable
              onPress={() => (item.m ? setMemberMenu(item.m) : router.push(`/user/${item.id}`))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: pressed ? colors.chip : 'transparent' })}>
              <Avatar path={item.avatar} name={item.name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{item.name}</Text>
                {item.sub ? <Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '600' }}>{item.sub}</Text> : null}
              </View>
              <Icon name={icons.chevron} size={14} color={colors.muted} />
            </Pressable>
            {index < people.length - 1 ? <Divider /> : null}
          </View>
        )}
        ListEmptyComponent={<Empty title="No members yet" />}
        contentContainerStyle={{ paddingBottom: space(24) }}
      />
      {sheets}
    </View>
  );
}
