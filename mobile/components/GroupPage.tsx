import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, space, T } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isStoryManager, KIND_LABEL, loadEvents, loadGames, loadGroup, loadMembers, myFollows, setFollow } from '@/lib/groups';
import { loadStoryRail, setOpenRail } from '@/lib/stories';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { ClubEvent, Game, Group, Membership, StoryOwner } from '@/lib/types';
import { Avatar } from './Avatar';
import { Feed } from './Feed';
import { Banner, Divider, GameRow, GroupAvatar, VerifiedMark } from './Pages';
import { EventRow } from './Schedule';
import { ActionSheet, Button, ComposePrompt, Confirm, Empty, ErrorText, Icon, icons, Segmented, type SheetAction } from './ui';

type Seg = 'posts' | 'members' | 'games' | 'events';

export function GroupPage({ groupId }: { groupId: string }) {
  const { profile } = useSession();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Membership[]>([]);
  const [yearMembers, setYearMembers] = useState<{ id: string; display_name: string; avatar_path: string | null }[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [following, setFollowing] = useState(false);
  const [story, setStory] = useState<StoryOwner | null>(null);
  const [seg, setSeg] = useState<Seg>('posts');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [memberMenu, setMemberMenu] = useState<Membership | null>(null);
  // The page's group chat, if its leaders turned it on and you're on the roster (or in that class year).
  const [pageChat, setPageChat] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      supabase.from('chats').select('id').eq('group_id', groupId).eq('kind', 'page').maybeSingle().then(({ data }) => setPageChat(data?.id ?? null));
    }, [groupId]),
  );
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
      }
      // On class-year pages the member list holds only the officers (president and managers).
      setMembers(await loadMembers(groupId));
      if (g.kind === 'team') setGames(await loadGames({ teamId: groupId, limit: 100 }));
      if (g.kind === 'club') setEvents(await loadEvents({ groupId, upcoming: true }));
      if (g.kind === 'team' || g.kind === 'club') setFollowing((await myFollows()).has(groupId));
      if (g.kind !== 'class') {
        const rail = await loadStoryRail('campus');
        setStory(rail.find((o) => o.key === `g:${groupId}`) ?? null);
      }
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
  const isYear = group.kind === 'year';
  const inYear = isYear && profile.class_year === group.class_year;
  const leader = me?.role === 'leader' && (!isYear || inYear);
  const officer = (me?.role === 'leader' || me?.role === 'manager') && (!isYear || inYear);
  const canManage = leader || mod;
  // Everyone on the roster posts; only social media managers post stories as the page.
  const canPost = isYear ? inYear : !!me;
  const storyManager = isStoryManager(me) && (!isYear || inYear);
  const leaders = members.filter((m) => m.role === 'leader');
  const managers = members.filter((m) => isStoryManager(m));
  const followable = group.kind === 'team' || group.kind === 'club';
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
  if (canManage)
    actions.push({
      label: pageChat ? 'Turn off the page group chat' : 'Turn on a group chat for this page',
      onPress: async () => {
        const { data, error } = await supabase.rpc('set_page_chat', { p_group: group.id, p_on: !pageChat });
        if (error) return setNote(friendlyError(error));
        setPageChat(pageChat ? null : (data as string));
        setNote(pageChat ? 'Group chat turned off.' : `Group chat is on. Everyone ${isYear ? 'in this class year' : 'on the roster'} can open it from this page.`);
      },
    });
  if (storyManager) actions.push({ label: 'Post a story as this page', onPress: () => router.push({ pathname: '/story/new', params: { group: group.id } }) });
  if (leader && me) actions.push({ label: me.story_manager ? 'Stop running this page’s stories' : 'Run this page’s stories myself', onPress: () => rpc('set_social_manager', { p_group: group.id, p_user: profile.id, p_on: !me.story_manager }) });
  if (!leader && followable)
    actions.push({ label: group.kind === 'team' ? 'I\'m a captain' : 'I\'m a leader of this club', onPress: () => router.push({ pathname: '/group/lead', params: { id: group.id, kind: group.kind } }) });
  if (!leader && inYear) actions.push({ label: 'I\'m the class president', onPress: () => router.push({ pathname: '/group/lead', params: { id: group.id, kind: 'year' } }) });
  if (!isYear) actions.push({ label: 'Report page', onPress: () => router.push({ pathname: '/report', params: { type: 'group', id: group.id } }) });

  const set = (m: Membership, role: string, title: string | null) => rpc('set_member', { p_group: group.id, p_user: m.user_id, p_role: role, p_title: title });
  const memberActions: SheetAction[] = [];
  if (memberMenu) {
    const m = memberMenu;
    memberActions.push({ label: 'View profile', onPress: () => router.push(`/user/${m.user_id}`) });
    if (canManage) {
      const on = isStoryManager(m);
      memberActions.push({ label: on ? 'Remove as social media manager' : 'Make social media manager', onPress: () => rpc('set_social_manager', { p_group: group.id, p_user: m.user_id, p_on: !on }) });
    }
    // Leaders are named by an ambassador on class pages, and by leaders on clubs and teams.
    if (canManage && (!isYear || mod)) {
      memberActions.push(
        m.role === 'leader'
          ? { label: isYear ? 'Remove as class president' : 'Make a regular member', onPress: () => set(m, 'member', null) }
          : { label: isYear ? 'Make class president' : group.kind === 'team' ? 'Make captain' : 'Make leader', onPress: () => set(m, 'leader', isYear ? 'Class President' : group.kind === 'team' ? 'Captain' : 'Officer') },
      );
    }
    if (canManage && !isYear) {
      memberActions.push({ label: 'Change title', onPress: () => router.push({ pathname: '/group/member-title', params: { group: group.id, user: m.user_id, role: m.role, title: m.title ?? '' } }) });
      if (m.user_id !== profile.id) memberActions.push({ label: 'Remove from page', destructive: true, onPress: () => setConfirm('remove') });
    }
  }

  const segs: { key: Seg; label: string }[] = [{ key: 'posts', label: 'Posts' }];
  if (group.kind === 'team') segs.push({ key: 'games', label: 'Schedule' });
  if (group.kind === 'club') segs.push({ key: 'events', label: 'Schedule' });
  segs.push({ key: 'members', label: isYear ? 'Classmates' : group.kind === 'team' ? 'Roster' : 'Members' });

  const subtitle = isYear
    ? `${yearMembers.length} classmate${yearMembers.length === 1 ? '' : 's'} on the app`
    : [
        label.one,
        group.code,
        group.sport,
        `${group.member_count} ${group.kind === 'team' ? 'on the roster' : `member${group.member_count === 1 ? '' : 's'}`}`,
        followable ? `${group.follower_count} follower${group.follower_count === 1 ? '' : 's'}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const header = (
    <View>
      <Banner path={group.banner_path} height={120} />
      <View style={{ paddingHorizontal: space(4), marginTop: -32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          {story ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${group.name}'s story`}
              onPress={() => {
                setOpenRail([story]);
                router.push({ pathname: '/story/view', params: { key: story.key } });
              }}
              style={{ borderWidth: 3, borderColor: colors.accent, borderRadius: 24, padding: 2, backgroundColor: colors.bg }}>
              <GroupAvatar group={group} size={64} />
            </Pressable>
          ) : (
            <View style={{ borderWidth: 3, borderColor: colors.bg, borderRadius: 20 }}>
              <GroupAvatar group={group} size={68} />
            </View>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Page options" onPress={() => setMenu(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -space(2) }}>
            <Icon name={icons.more} color={colors.primary} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(2) }}>
          <Text accessibilityRole="header" style={[T.title, { flexShrink: 1 }]}>{group.name}</Text>
          {group.verified && !isYear ? <VerifiedMark size={20} /> : null}
        </View>
        <Text style={[T.small, { marginTop: space(1) }]}>{subtitle}</Text>
        {group.hidden ? <Text style={{ color: colors.warning, marginTop: space(1) }}>Hidden from students</Text> : null}
        {!group.verified && !isYear ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(1) }}>Added by a student · waiting for an ambassador to verify</Text> : null}
        {isYear ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(1) }}>Only the Class of {group.class_year} can see this page.</Text> : null}
        {group.description ? <Text style={[T.body, { marginTop: space(3) }]}>{group.description}</Text> : null}
        {leaders.length ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>
            Run by {leaders.map((l) => `${l.profile?.display_name}${l.title ? ` (${l.title})` : ''}`).join(', ')}
            {managers.length ? ` · Social media: ${managers.map((m) => m.profile?.display_name).join(', ')}` : ''}
          </Text>
        ) : followable || isYear ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>No {group.kind === 'team' ? 'captain' : isYear ? 'class president' : 'leader'} yet.</Text>
        ) : null}
        {!isYear ? (
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            {followable && !me ? (
              <Button
                title={following ? 'Following' : 'Follow'}
                kind={following ? 'secondary' : 'primary'}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await setFollow(group.id, !following);
                    setFollowing(!following);
                    setGroup({ ...group, follower_count: group.follower_count + (following ? -1 : 1) });
                  } catch (e) {
                    setNote(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
                style={{ flex: 1 }}
              />
            ) : null}
            {me ? (
              <Button
                title={officer ? (leader ? 'You run this page' : 'Social media manager') : group.kind === 'team' ? 'On the roster' : group.kind === 'class' ? 'In this class' : 'Member'}
                kind="secondary"
                onPress={() => (leader ? null : setConfirm('leave'))}
                style={{ flex: 1 }}
                disabled={leader}
              />
            ) : (
              <Button
                title={group.kind === 'class' ? 'Join class' : group.kind === 'team' ? 'Join roster' : 'Join club'}
                kind={followable ? 'secondary' : 'primary'}
                onPress={() => rpc('join_group', { p_group: group.id })}
                loading={busy}
                style={{ flex: 1 }}
              />
            )}
            {canManage ? <Button title="Edit page" kind="secondary" onPress={() => router.push({ pathname: '/group/edit', params: { id: group.id } })} style={{ flex: 1 }} /> : null}
          </View>
        ) : storyManager ? (
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            <Button title="Post a class story" kind="secondary" onPress={() => router.push({ pathname: '/story/new', params: { group: group.id } })} style={{ flex: 1 }} />
          </View>
        ) : null}
        {!isYear && storyManager ? (
          <Button title="Post a story as this page" kind="ghost" onPress={() => router.push({ pathname: '/story/new', params: { group: group.id } })} style={{ marginTop: space(2) }} />
        ) : null}
        {pageChat && (canPost || mod) ? (
          <Button title="Open group chat" kind="secondary" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: pageChat } })} style={{ marginTop: space(2) }} />
        ) : null}
        <ErrorText>{note}</ErrorText>
      </View>
      <View style={{ height: space(4) }} />
      <Segmented<Seg> options={segs} value={seg} onChange={setSeg} />
      {seg === 'posts' && canPost ? (
        <ComposePrompt
          onPress={() => router.push({ pathname: '/compose', params: { groupId: group.id, groupName: group.name, groupKind: group.kind, leader: officer ? '1' : '' } })}
          label="Write a post on this page"
          avatar={<Avatar path={profile.avatar_path} name={profile.display_name} size={32} />}
          text={group.kind === 'class' ? 'Ask a question or share notes' : officer ? 'Post an update or announcement' : `Post to ${group.name}`}
        />
      ) : null}
      {seg === 'posts' && !canPost && !isYear ? (
        <Text style={[T.small, { paddingHorizontal: space(4), paddingVertical: space(3) }]}>
          {group.kind === 'team' ? 'Only players on the roster post here. Everyone can comment.' : 'Join to post here. Everyone can comment.'}
        </Text>
      ) : null}
      {seg === 'events' && canManage ? (
        <View style={{ paddingHorizontal: space(4), marginVertical: space(3) }}>
          <Button title="Add an event" kind="accent" onPress={() => router.push({ pathname: '/group/event', params: { group: group.id } })} />
        </View>
      ) : null}
      {seg === 'games' && canManage ? (
 <View style={{ paddingHorizontal: space(4), marginVertical: space(3) }}>
          <Button title="Add a game" kind="accent" onPress={() => router.push({ pathname: '/game/edit', params: { team: group.id } })} />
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
          renderItem={({ item }) => (
            <GameRow game={item} showTeam={false} onPress={canManage ? () => router.push({ pathname: '/game/edit', params: { team: group.id, id: item.id } }) : undefined} />
          )}
          ListEmptyComponent={<Empty title="No games yet" body={canManage ? 'Add your schedule so the school can follow along.' : 'The captains haven\'t posted a schedule yet.'} />}
          contentContainerStyle={{ paddingBottom: space(24) }}
        />
        {sheets}
      </View>
    );

  if (seg === 'events')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <FlatList
          data={events}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <EventRow event={item} showClub={false} onPress={() => router.push({ pathname: '/event/[id]', params: { id: item.id } })} />
          )}
          ListEmptyComponent={<Empty title="Nothing scheduled" body={canManage ? 'Add meetings, events and matches so the school can see them.' : 'The leaders haven\'t posted any events yet.'} />}
          contentContainerStyle={{ paddingBottom: space(24) }}
        />
        {sheets}
      </View>
    );

  const officers = new Map(members.map((m) => [m.user_id, m]));
  const people = isYear
    ? yearMembers.map((p) => {
        const o = officers.get(p.id);
        const m: Membership | null = canManage
          ? o ?? { group_id: group.id, user_id: p.id, role: 'member', title: null, joined_at: '', profile: { id: p.id, display_name: p.display_name, avatar_path: p.avatar_path, class_year: group.class_year } }
          : null;
        return { key: p.id, id: p.id, name: p.display_name, avatar: p.avatar_path, sub: o ? o.title ?? (o.role === 'leader' ? 'Class President' : 'Social media') : null, m };
      })
    : members.map((m) => ({ key: m.user_id, id: m.user_id, name: m.profile?.display_name ?? 'Student', avatar: m.profile?.avatar_path ?? null, sub: m.title ?? (m.role === 'leader' ? 'Leader' : m.role === 'manager' ? 'Social media' : null), m }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={people}
        keyExtractor={(p) => p.key}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.sub ? `${item.name}, ${item.sub}` : item.name}
              onPress={() => (item.m ? setMemberMenu(item.m) : router.push(`/user/${item.id}`))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 60, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
              <Avatar path={item.avatar} name={item.name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{item.name}</Text>
                {item.sub ? <Text style={{ color: colors.accentInk, fontSize: 13, fontWeight: '500' }}>{item.sub}</Text> : null}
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
