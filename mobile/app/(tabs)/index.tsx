import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Feed } from '@/components/Feed';
import { StoryBubble, StoryRail } from '@/components/StoryRail';
import { Text } from '@/components/Text';
import { Button, ComposeButton, Icon, icons, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { isLiveNow, loadGames, loadGroup, myFollows, myMemberships } from '@/lib/groups';
import { onGameChange } from '@/lib/live';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Game, Group } from '@/lib/types';
import type { Timeline } from '@/lib/feed';

// Home has three tabs:
//   Campus    – everything at your school, with official team, club and class stories on top
//   Friends   – your friends' posts and reposts, with their stories on top
//   Following – posts from the teams and clubs you follow or belong to
export default function Home() {
  const { profile, school } = useSession();
  const [tab, setTab] = useState<Timeline>('campus');
  const [game, setGame] = useState<Game | null>(null);
  const [hasFriends, setHasFriends] = useState(true);
  const [pages, setPages] = useState<Pick<Group, 'id' | 'name' | 'kind' | 'code' | 'avatar_path'>[]>([]);

  const loadTop = useCallback(() => {
      (async () => {
        supabase.rpc('my_friend_ids').then(({ data }) => data && setHasFriends(data.length > 0));
        const [recent, upcoming, mine, follows] = await Promise.all([
          loadGames({ results: true, limit: 2 }),
          loadGames({ upcoming: true, limit: 2 }),
          profile ? myMemberships(profile.id) : Promise.resolve([]),
          myFollows(),
        ]);
        const all = [...upcoming, ...recent];
        // Today's big game: live first, then the latest result, then the next game.
        setGame(
          all.find(isLiveNow) ??
            recent.find((g) => g.status === 'final') ??
            upcoming.find((g) => g.status === 'scheduled') ??
            null,
        );
        const joined = mine.filter((m) => m.group && (m.group.kind === 'team' || m.group.kind === 'club')).map((m) => m.group!);
        const ids = new Set(joined.map((g) => g.id));
        const followed = await Promise.all([...follows].filter((id) => !ids.has(id)).map((id) => loadGroup(id)));
        const order = { team: 0, club: 1, year: 2, class: 3 } as const;
        setPages([...joined, ...(followed.filter(Boolean) as Group[])].sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name)));
      })().catch(() => {});
    }, [profile]);
  useFocusEffect(loadTop);
  useEffect(() => onGameChange(loadTop), [loadTop]);

  const pageIds = useMemo(() => new Set(pages.map((p) => p.id)), [pages]);

  const rail =
    tab === 'campus' ? (
      <StoryRail
        scope="campus"
        leading={game ? <GameBubble game={game} /> : null}
      />
    ) : tab === 'friends' ? (
      <StoryRail scope="friends" />
    ) : (
      <StoryRail
        scope="campus"
        onlyGroups={pageIds}
        pages={pages}
      />
    );

  return (
    <View style={styles.screen}>
      <Feed
        key={tab}
        timeline={tab}
        showGroup
        emptyAction={
          tab === 'friends' ? { label: 'Find people', onPress: () => router.push({ pathname: '/friends', params: { tab: 'find' } }) }
          : tab === 'following' ? { label: 'See all clubs', onPress: () => router.push({ pathname: '/clubs', params: { tab: 'all' } }) }
          : { label: 'Write a post', onPress: () => router.push('/compose') }
        }
        emptyTitle={tab === 'friends' ? 'Your friends feed is quiet' : tab === 'following' ? 'Follow a team or club' : 'Nothing here yet'}
        emptyBody={
          tab === 'friends'
            ? 'Add friends from their profiles, and their posts and reposts show up here.'
            : tab === 'following'
              ? 'Tap Follow on any team or club page, and its posts show up here.'
              : `Be the first to post to ${school?.name ?? 'your school'}.`
        }
        header={
          <View>
            <Segmented
              options={[
                { key: 'campus', label: 'Campus' },
                { key: 'friends', label: 'Friends' },
                { key: 'following', label: 'Following' },
              ]}
              value={tab}
              onChange={setTab}
            />
            {rail}
            {tab === 'friends' && !hasFriends ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4), borderBottomWidth: 1, borderBottomColor: colors.line }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '600', fontSize: 15 }}>You have no friends here yet</Text>
                  <Text style={{ color: colors.muted, fontSize: 14 }}>Add classmates to see their posts and stories.</Text>
                </View>
                <Button title="Find people" onPress={() => router.push({ pathname: '/friends', params: { tab: 'find' } })} />
              </View>
            ) : null}
          </View>
        }
      />
      <ComposeButton onPress={() => router.push('/compose')} />
    </View>
  );
}

function GameBubble({ game }: { game: Game }) {
  const scored = game.our_score != null && game.their_score != null && game.status !== 'scheduled';
  const live = isLiveNow(game);
  const label = live ? 'Live now' : game.status === 'final' ? 'Final' : 'Next game';
  return (
    <StoryBubble
      label={label}
      ring={colors.accent}
      onPress={() => router.push(`/game/${game.id}`)}
      a11y={`${label}: ${game.team?.name} ${game.home_away === 'away' ? 'at' : 'versus'} ${game.opponent}${scored ? `, ${game.our_score} to ${game.their_score}` : ''}`}>
      <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        {scored ? (
          <Text style={{ color: colors.primaryText, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {game.our_score}–{game.their_score}
          </Text>
        ) : (
          <Icon name={icons.sportsFill} size={24} color={colors.primaryText} />
        )}
      </View>
    </StoryBubble>
  );
}
