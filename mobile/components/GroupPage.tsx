import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, space, T } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_LABEL, loadEvents, loadGames, loadGroup, loadJoinRequests, loadMembers, myFollows, runsPage, setFollow, type JoinRequest } from '@/lib/groups';
import { loadStoryRail, setOpenRail } from '@/lib/stories';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { ClubEvent, Game, Group, Membership, StoryOwner } from '@/lib/types';
import { Avatar } from './Avatar';
import { Feed } from './Feed';
import { Banner, Divider, GameRow, GroupAvatar, VerifiedMark } from './Pages';
import { EventRow } from './Schedule';
import { ActionSheet, Button, ComposePrompt, Confirm, Empty, ErrorText, Icon, icons, LoadFailed, NoticeText, RetryBar, SectionTitle, Segmented, type SheetAction } from './ui';

export type PageTab = 'posts' | 'members' | 'schedule';
type Ask = { title: string; body?: string; label: string; destructive?: boolean; run: () => void };

export function GroupPage({ groupId, tab = 'posts' }: { groupId: string; tab?: PageTab }) {
  const { profile } = useSession();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Membership[]>([]);
  const [yearMembers, setYearMembers] = useState<{ id: string; display_name: string; avatar_path: string | null }[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [following, setFollowing] = useState(false);
  const [story, setStory] = useState<StoryOwner | null>(null);
  const [seg, setSeg] = useState<PageTab>(tab);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<'follow' | 'join' | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [memberMenu, setMemberMenu] = useState<Membership | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  // The page's group chat, if its leaders turned it on and you're on the roster (or in that class year).
  const [pageChat, setPageChat] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const g = await loadGroup(groupId);
      if (!g) return setMissing(true);
      if (g.merged_into) return router.replace(`/group/${g.merged_into}`);
      // On class-year pages the member list holds only the officers (president and managers).
      const [people, classmates, asked, teamGames, coming, follows, rail, chat] = await Promise.all([
        loadMembers(groupId),
        g.kind === 'year'
          ? supabase.from('profiles').select('id, display_name, avatar_path').eq('class_year', g.class_year!).eq('onboarded', true).order('display_name').limit(500)
          : null,
        g.kind === 'team' ? loadJoinRequests(groupId) : [],
        g.kind === 'team' ? loadGames({ teamId: groupId, limit: 100 }) : [],
        g.kind !== 'class' ? loadEvents({ groupId, upcoming: true }) : [],
        g.kind === 'team' || g.kind === 'club' ? myFollows() : null,
        g.kind !== 'class' ? loadStoryRail('campus') : [],
        supabase.from('chats').select('id').eq('group_id', groupId).eq('kind', 'page').maybeSingle(),
      ]);
      if (classmates?.error) throw classmates.error;
      if (chat.error) throw chat.error;
      setMembers(people);
      setYearMembers(classmates?.data ?? []);
      setRequests(asked);
      setGames(teamGames);
      setEvents(coming);
      setFollowing(!!follows?.has(groupId));
      setStory(rail.find((o) => o.key === `g:${groupId}`) ?? null);
      setPageChat(chat.data?.id ?? null);
      // Last, so the page never shows "no leader yet" while the rest is still on its way.
      setGroup(g);
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyError(e));
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (missing) return <Empty title="This page isn't available" body="It may have been removed or it belongs to another class year." />;
  if (!group && loadError) return <LoadFailed message={loadError} onRetry={load} />;
  if (!group || !profile) return <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;

  const me = members.find((m) => m.user_id === profile.id);
  const mod = isModerator(profile) && (profile.role === 'owner' || group.school_id === profile.school_id);
  const isYear = group.kind === 'year';
  const isTeam = group.kind === 'team';
  const inYear = isYear && profile.class_year === group.class_year;
  // Leaders and social media managers have the same tools.
  const runs = runsPage(me) && (!isYear || inYear);
  const canManage = runs || mod;
  // Everyone on the roster posts; leaders and managers also post announcements and stories as the page.
  const canPost = isYear ? inYear : !!me;
  const leaders = members.filter((m) => m.role === 'leader');
  const managers = members.filter((m) => m.role === 'manager');
  const followable = isTeam || group.kind === 'club';
  const label = KIND_LABEL[group.kind];
  const requested = requests.some((r) => r.user_id === profile.id);
  const waiting = canManage ? requests.filter((r) => r.user_id !== profile.id) : [];
  const leaderWord = isYear ? 'class president' : isTeam ? 'captain' : 'leader';
  const powers = `They'll be able to edit this page, manage ${isYear ? 'its social media managers' : isTeam ? 'the roster' : 'members'}, add events${isTeam ? ', games and scores' : ''}, and post announcements and stories as the page.`;

  async function rpc(name: string, args: Record<string, unknown>, done?: string) {
    setError(null);
    setNotice(null);
    const { error: e } = await supabase.rpc(name, args);
    if (e) setError(friendlyError(e));
    else if (done) setNotice(done);
    await load();
    return !e;
  }

  const editPage = () => router.push({ pathname: '/group/edit', params: { id: group.id } });
  const postStory = () => router.push({ pathname: '/story/new', params: { group: group.id } });

  function askLeave() {
    setAsk({
      title: `Leave ${group!.name}?`,
      body: runs ? `You'll stop running this page and lose your role as ${me?.title || (me?.role === 'leader' ? leaderWord : 'social media manager')}. Only another leader or an ambassador can give it back.` : isTeam ? 'A captain has to approve you again if you want to come back.' : 'You can join again anytime.',
      label: 'Leave',
      destructive: true,
      run: () => rpc('leave_group', { p_group: group!.id }),
    });
  }

  async function togglePageChat() {
    const { data, error: e } = await supabase.rpc('set_page_chat', { p_group: group!.id, p_on: !pageChat });
    if (e) return setError(friendlyError(e));
    setPageChat(pageChat ? null : (data as string));
    setError(null);
    setNotice(pageChat ? 'Group chat turned off. Its messages are kept.' : `Group chat is on. Everyone ${isYear ? 'in this class year' : 'on this page'} can open it here.`);
  }

  const actions: SheetAction[] = [];
  if (runs) actions.push({ label: 'Post a story as this page', onPress: postStory });
  if (canManage) actions.push({ label: 'Edit page', onPress: editPage });
  if (canManage)
    actions.push({
      label: pageChat ? 'Turn off the page group chat' : 'Turn on a group chat for this page',
      onPress: () =>
        pageChat
          ? setAsk({ title: 'Turn off this group chat?', body: 'It disappears from Messages for everyone on this page. The messages are kept and come back if you turn it on again.', label: 'Turn off', destructive: true, run: togglePageChat })
          : togglePageChat(),
    });
  if (runs)
    actions.push({
      label: 'Hand over my role',
      onPress: () => {
        setSeg('members');
        setError(null);
        setNotice(`Tap the person taking over, then "Hand over my role". They get your role and title.`);
      },
    });
  if (mod && !isYear) {
    actions.push({ label: group.verified ? 'Remove verified mark (moderator)' : 'Verify page (moderator)', onPress: () => rpc('mod_verify_group', { p_group: group.id, p_verified: !group.verified }) });
    actions.push({ label: 'Merge into another page (moderator)', onPress: () => router.push({ pathname: '/group/merge', params: { id: group.id } }) });
    actions.push({
      label: group.hidden ? 'Unhide page (moderator)' : 'Hide page (moderator)',
      destructive: !group.hidden,
      onPress: () =>
        group.hidden
          ? rpc('mod_set_hidden', { p_target_type: 'group', p_target_id: group.id, p_hidden: false }, 'Students can see this page again.')
          : setAsk({ title: 'Hide this page?', body: "Students won't see it or its posts. You can unhide it later.", label: 'Hide', destructive: true, run: () => rpc('mod_set_hidden', { p_target_type: 'group', p_target_id: group.id, p_hidden: true }, 'Hidden from students.') }),
    });
  }
  if (!runs && followable)
    actions.push({ label: isTeam ? "I'm a captain" : "I'm a leader of this club", onPress: () => router.push({ pathname: '/group/lead', params: { id: group.id, kind: group.kind } }) });
  if (!runs && inYear) actions.push({ label: "I'm the class president", onPress: () => router.push({ pathname: '/group/lead', params: { id: group.id, kind: 'year' } }) });
  if (me && !isYear) actions.push({ label: `Leave ${label.one.toLowerCase()}`, destructive: true, onPress: askLeave });
  if (!isYear) actions.push({ label: 'Report page', onPress: () => router.push({ pathname: '/report', params: { type: 'group', id: group.id } }) });

  const set = (m: Membership, role: string, title: string | null, done: string) => rpc('set_member', { p_group: group.id, p_user: m.user_id, p_role: role, p_title: title }, done);
  const memberActions: SheetAction[] = [];
  if (memberMenu) {
    const m = memberMenu;
    const who = m.profile?.display_name ?? 'this member';
    const self = m.user_id === profile.id;
    memberActions.push({ label: 'View profile', onPress: () => router.push(`/user/${m.user_id}`) });
    if (runs && !self)
      memberActions.push({
        label: 'Hand over my role',
        onPress: () =>
          setAsk({
            title: `Hand over to ${who}?`,
            body: `${who} becomes ${me?.title || leaderWord} and runs this page. You ${isYear ? 'go back to being a classmate' : 'stay as a regular member'}. Only they or an ambassador can undo this.`,
            label: 'Hand over',
            destructive: true,
            run: () => rpc('hand_over_page', { p_group: group.id, p_to: m.user_id }, `${who} now runs this page.`),
          }),
      });
    if (canManage && m.role !== 'leader')
      memberActions.push(
        m.role === 'manager'
          ? { label: 'Remove as social media manager', onPress: () => setAsk({ title: `Remove ${who} as social media manager?`, body: `They ${isYear ? 'go back to being a classmate' : 'stay a member'} but can't manage this page anymore.`, label: 'Remove', destructive: true, run: () => rpc('set_social_manager', { p_group: group.id, p_user: m.user_id, p_on: false }, `${who} is no longer a social media manager.`) }) }
          : { label: 'Make social media manager', onPress: () => setAsk({ title: `Make ${who} a social media manager?`, body: powers, label: 'Make manager', run: () => rpc('set_social_manager', { p_group: group.id, p_user: m.user_id, p_on: true }, `${who} is now a social media manager.`) }) },
      );
    // Leaders are named by an ambassador on class pages, and by the people who run it on clubs and teams.
    if (canManage && (!isYear || mod))
      memberActions.push(
        m.role === 'leader'
          ? { label: isYear ? 'Remove as class president' : 'Make a regular member', onPress: () => setAsk({ title: `Remove ${self ? 'yourself' : who} as ${leaderWord}?`, body: `${self ? 'You' : 'They'} won't be able to manage this page anymore.`, label: 'Remove', destructive: true, run: () => set(m, 'member', null, `${self ? 'You are' : `${who} is`} no longer ${leaderWord}.`) }) }
          : { label: `Make ${leaderWord}`, onPress: () => setAsk({ title: `Make ${who} ${isYear ? '' : 'a '}${leaderWord}?`, body: powers, label: `Make ${leaderWord}`, run: () => set(m, 'leader', isYear ? 'Class President' : isTeam ? 'Captain' : 'Officer', `${who} is now ${isYear ? '' : 'a '}${leaderWord}.`) }) },
      );
    if (canManage && !isYear) {
      memberActions.push({ label: 'Change title', onPress: () => router.push({ pathname: '/group/member-title', params: { group: group.id, user: m.user_id, role: m.role, title: m.title ?? '' } }) });
      if (!self)
        memberActions.push({
          label: `Remove from ${isTeam ? 'roster' : 'page'}`,
          destructive: true,
          onPress: () => setAsk({ title: `Remove ${who} from ${group.name}?`, body: isTeam ? "They can't post here anymore. They can ask to join again." : "They aren't told, and they can join again.", label: 'Remove', destructive: true, run: () => rpc('set_member', { p_group: group.id, p_user: m.user_id, p_role: 'remove' }, `${who} was removed.`) }),
        });
    }
  }

  const segs: { key: PageTab; label: string }[] = [{ key: 'posts', label: 'Posts' }];
  if (group.kind !== 'class') segs.push({ key: 'schedule', label: 'Schedule' });
  segs.push({ key: 'members', label: `${isYear ? 'Classmates' : isTeam ? 'Roster' : 'Members'}${waiting.length ? ` (${waiting.length} new)` : ''}` });

  const subtitle = isYear
    ? `${yearMembers.length} classmate${yearMembers.length === 1 ? '' : 's'} on the app`
    : [
        label.one,
        group.code,
        group.sport,
        `${group.member_count} ${isTeam ? 'on the roster' : `member${group.member_count === 1 ? '' : 's'}`}`,
        followable ? `${group.follower_count} follower${group.follower_count === 1 ? '' : 's'}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

  async function toggleFollow() {
    setBusy('follow');
    setError(null);
    try {
      await setFollow(group!.id, !following);
      setFollowing(!following);
      setGroup({ ...group!, follower_count: group!.follower_count + (following ? -1 : 1) });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function join() {
    setBusy('join');
    if (requested) {
      const { error: e } = await supabase.from('join_requests').delete().eq('group_id', group!.id).eq('user_id', profile!.id);
      if (e) setError(friendlyError(e));
      else setNotice('Request canceled.');
      await load();
    } else {
      await rpc('join_group', { p_group: group!.id }, isTeam ? `Request sent. ${leaders.length ? 'A captain' : 'An ambassador'} will confirm you're on the team.` : undefined);
    }
    setBusy(null);
  }

  const header = (
    <View>
      <RetryBar message={loadError} onRetry={load} />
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
        {isYear ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(1) }}>Only the Class of {group.class_year} can see this page and its stories.</Text> : null}
        {group.description ? <Text style={[T.body, { marginTop: space(3) }]}>{group.description}</Text> : null}
        {leaders.length || managers.length ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>
            {[
              leaders.length ? `Run by ${leaders.map((l) => `${l.profile?.display_name}${l.title ? ` (${l.title})` : ''}`).join(', ')}` : null,
              managers.length ? `Social media: ${managers.map((m) => m.profile?.display_name).join(', ')}` : null,
            ].filter(Boolean).join(' · ')}
          </Text>
        ) : followable || isYear ? (
          <Text style={{ color: colors.muted, marginTop: space(2), fontSize: 13 }}>No {leaderWord} yet.</Text>
        ) : null}
        {!isYear ? (
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            {followable && !me ? (
              <Button title={following ? 'Following' : 'Follow'} kind={following ? 'secondary' : 'primary'} onPress={toggleFollow} loading={busy === 'follow'} style={{ flex: 1 }} />
            ) : null}
            {runs ? (
              <Button title="Page tools" kind="secondary" onPress={() => setMenu(true)} style={{ flex: 1 }} />
            ) : me ? (
              <Button title={isTeam ? 'On the roster' : group.kind === 'class' ? 'In this course' : 'Member'} kind="secondary" onPress={askLeave} style={{ flex: 1 }} />
            ) : (
              <Button
                title={requested ? 'Requested' : group.kind === 'class' ? 'Join course' : isTeam ? 'Ask to join' : 'Join club'}
                kind={followable ? 'secondary' : 'primary'}
                onPress={join}
                loading={busy === 'join'}
                style={{ flex: 1 }}
              />
            )}
            {canManage ? <Button title="Edit page" kind="secondary" onPress={editPage} style={{ flex: 1 }} /> : null}
          </View>
        ) : canManage ? (
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
            {runs ? <Button title="Page tools" kind="secondary" onPress={() => setMenu(true)} style={{ flex: 1 }} /> : null}
            <Button title="Edit page" kind="secondary" onPress={editPage} style={{ flex: 1 }} />
          </View>
        ) : null}
        {runs ? <Button title="Post a story as this page" kind="ghost" onPress={postStory} style={{ marginTop: space(2) }} /> : null}
        {pageChat && (canPost || mod) ? (
          <Button title="Open group chat" kind="secondary" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: pageChat } })} style={{ marginTop: space(2) }} />
        ) : null}
        <ErrorText>{error}</ErrorText>
        <NoticeText>{notice}</NoticeText>
      </View>
      <View style={{ height: space(4) }} />
      <Segmented<PageTab> options={segs} value={seg} onChange={setSeg} />
      {seg === 'posts' && canPost ? (
        <ComposePrompt
          onPress={() => router.push({ pathname: '/compose', params: { groupId: group.id, groupName: group.name, groupKind: group.kind, leader: runs ? '1' : '' } })}
          label="Write a post on this page"
          avatar={<Avatar path={profile.avatar_path} name={profile.display_name} size={32} />}
          text={group.kind === 'class' ? 'Ask a question or share notes' : runs ? 'Post an update or announcement' : `Post to ${group.name}`}
        />
      ) : null}
      {seg === 'posts' && !canPost && !isYear ? (
        <Text style={[T.small, { paddingHorizontal: space(4), paddingVertical: space(3) }]}>
          {isTeam ? 'Only players on the roster post here. Everyone can comment.' : 'Join to post here. Everyone can comment.'}
        </Text>
      ) : null}
      {seg === 'schedule' && canManage ? (
        <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), marginVertical: space(3) }}>
          {isTeam ? <Button title="Add a game" kind="accent" onPress={() => router.push({ pathname: '/game/edit', params: { team: group.id } })} style={{ flex: 1 }} /> : null}
          <Button
            title={isTeam ? 'Add practice' : 'Add an event'}
            kind={isTeam ? 'secondary' : 'accent'}
            onPress={() => router.push({ pathname: '/group/event', params: { group: group.id, ...(isTeam ? { preset: 'practice' } : {}) } })}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
      {seg === 'members' && waiting.length ? (
        <View>
          <SectionTitle>Asking to join</SectionTitle>
          {waiting.map((r) => (
            <View key={r.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(4), paddingVertical: space(2) }}>
              <Pressable accessibilityRole="link" accessibilityLabel={`${r.profile?.display_name ?? 'Student'}, view profile`} onPress={() => router.push(`/user/${r.user_id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44 }}>
                <Avatar path={r.profile?.avatar_path} name={r.profile?.display_name} size={40} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '600', color: colors.text }}>{r.profile?.display_name ?? 'Student'}</Text>
              </Pressable>
              <Button title="Approve" onPress={() => rpc('respond_join_request', { p_group: group.id, p_user: r.user_id, p_approve: true }, `${r.profile?.display_name ?? 'They'} joined the roster.`)} style={{ minHeight: 44, paddingHorizontal: space(3) }} />
              <Button title="Decline" kind="secondary" onPress={() => rpc('respond_join_request', { p_group: group.id, p_user: r.user_id, p_approve: false }, 'Request declined.')} style={{ minHeight: 44, paddingHorizontal: space(3) }} />
            </View>
          ))}
          <SectionTitle>On the roster</SectionTitle>
        </View>
      ) : null}
    </View>
  );

  const sheets = (
    <>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} title={group.name} />
      <ActionSheet visible={!!memberMenu} onClose={() => setMemberMenu(null)} actions={memberActions} title={memberMenu?.profile?.display_name} />
      <Confirm
        visible={!!ask}
        title={ask?.title ?? ''}
        body={ask?.body}
        confirmLabel={ask?.label ?? 'OK'}
        destructive={ask?.destructive}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          const next = ask;
          setAsk(null);
          next?.run();
        }}
      />
    </>
  );

  if (seg === 'posts')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Feed
          groupId={group.id}
          pinnedId={group.pinned_post_id}
          canManage={canManage}
          onPageChanged={load}
          header={header}
          emptyTitle="No posts yet"
          emptyBody={canPost ? 'Start the conversation.' : undefined}
          emptyAction={canPost ? { label: 'Write the first post', onPress: () => router.push({ pathname: '/compose', params: { groupId: group.id, groupName: group.name, groupKind: group.kind, leader: runs ? '1' : '' } }) } : undefined}
        />
        {sheets}
      </View>
    );

  if (seg === 'schedule') {
    type Row = { key: string; title?: string; game?: Game; event?: ClubEvent; at: number };
    const cutoff = Date.now() - 3 * 3600 * 1000;
    const all: Row[] = [
      ...games.map((g) => ({ key: g.id, game: g, at: new Date(g.starts_at).getTime() })),
      ...events.map((e) => ({ key: e.id, event: e, at: new Date(e.starts_at).getTime() })),
    ];
    const isPast = (r: Row) => r.game?.status === 'final' || r.at < cutoff;
    const next = all.filter((r) => !isPast(r)).sort((a, b) => a.at - b.at);
    const past = all.filter(isPast).sort((a, b) => b.at - a.at);
    const rows: Row[] = [...next, ...(past.length ? [{ key: 'past', title: 'Results', at: 0 }, ...past] : [])];
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          ListHeaderComponent={header}
          renderItem={({ item }) =>
            item.title ? <SectionTitle>{item.title}</SectionTitle>
            : item.game ? <GameRow game={item.game} showTeam={false} />
            : <EventRow event={item.event!} showClub={false} />
          }
          ListEmptyComponent={
            <Empty
              title="Nothing scheduled"
              body={canManage ? `Add ${isTeam ? 'your games and practices' : 'meetings and events'} so ${isYear ? 'your class' : 'the school'} can see them.` : `The ${isTeam ? 'captains haven' : isYear ? 'class president hasn' : 'leaders haven'}'t posted a schedule yet.`}
            />
          }
          contentContainerStyle={{ paddingBottom: space(24) }}
        />
        {sheets}
      </View>
    );
  }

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
              onPress={() => (item.m && canManage ? setMemberMenu(item.m) : router.push(`/user/${item.id}`))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 60, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
              <Avatar path={item.avatar} name={item.name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{item.name}</Text>
                {item.sub ? <Text style={{ color: colors.accentInk, fontSize: 13, fontWeight: '500' }}>{item.sub}</Text> : null}
              </View>
              <Icon name={item.m && canManage ? icons.more : icons.chevron} size={14} color={colors.muted} />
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
