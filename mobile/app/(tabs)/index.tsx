import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { Avatar } from '@/components/Avatar';
import { Feed } from '@/components/Feed';
import { GameRow } from '@/components/Pages';
import { ComposePrompt, Icon, icons, styles } from '@/components/ui';
import { colors, radiusLarge, space, T } from '@/constants/theme';
import { formatGameTime, gameResult, loadGames } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Game, Suggestion } from '@/lib/types';

export default function Home() {
  const { profile, school } = useSession();
  const [games, setGames] = useState<Game[]>([]);
  const [topSuggestion, setTopSuggestion] = useState<Suggestion | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [recent, upcoming] = await Promise.all([loadGames({ results: true, limit: 2 }), loadGames({ upcoming: true, limit: 2 })]);
        setGames([...upcoming, ...recent]);
        const { data } = await supabase
          .from('suggestions')
          .select('id, title, vote_count, status')
          .in('status', ['open', 'taken'])
          .gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString())
          .order('vote_count', { ascending: false })
          .limit(1);
        setTopSuggestion((data?.[0] as Suggestion) ?? null);
      })().catch(() => {});
    }, []),
  );

  // News of unequal weight: one featured game, then the rest small.
  const live = games.find((g) => g.status === 'live');
  const next = games.filter((g) => g.status === 'scheduled').sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const latest = games.filter((g) => g.status === 'final').sort((a, b) => b.starts_at.localeCompare(a.starts_at))[0];
  const featured = live ?? latest ?? next;
  const others = games.filter((g) => g.id !== featured?.id).slice(0, 2);

  return (
    <View style={styles.screen}>
      <Feed
        schoolFeed
        emptyTitle="Nothing here yet"
        emptyBody={`Be the first to post to ${school?.name ?? 'your school'}.`}
        header={
          <View>
            <View style={{ paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(4) }}>
              <Text accessibilityRole="header" style={T.title}>{school?.name}</Text>
              <Text style={[T.small, { marginTop: space(1) }]}>Only verified students at your school can see this.</Text>
            </View>

            {featured ? <FeaturedGame game={featured} /> : null}
            {others.map((g) => (
              <GameRow key={g.id} game={g} />
            ))}
            {featured ? (
              <Pressable onPress={() => router.navigate('/(tabs)/sports')} accessibilityRole="button" style={{ paddingHorizontal: space(4), minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 15 }}>All scores and schedules</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => router.push('/suggestions')}
              accessibilityRole="button"
              accessibilityLabel="Open suggestions"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: space(3), marginTop: space(4), paddingHorizontal: space(4), paddingVertical: space(4), borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
              <Icon name={icons.bulb} size={20} color={colors.accentInk} />
              <View style={{ flex: 1 }}>
                <Text style={T.strong}>Suggestions for the school</Text>
                <Text style={[T.small, { marginTop: space(1) }]}>
                  {topSuggestion
                    ? `Top this month: “${topSuggestion.title}”, ${topSuggestion.vote_count} vote${topSuggestion.vote_count === 1 ? '' : 's'}`
                    : 'Post an idea or upvote others. Ambassadors take the top ones to the administration.'}
                </Text>
              </View>
              <Icon name={icons.chevron} size={14} color={colors.muted} />
            </Pressable>

            <ComposePrompt
              onPress={() => router.push('/compose')}
              label="Write a post"
              avatar={<Avatar path={profile?.avatar_path} name={profile?.display_name} size={32} />}
              text="What's happening on campus?"
            />
          </View>
        }
      />
    </View>
  );
}

function FeaturedGame({ game }: { game: Game }) {
  const result = gameResult(game);
  const scored = game.our_score != null && game.their_score != null && (game.status === 'final' || game.status === 'live');
  const when = game.status === 'live' ? 'Live now' : game.status === 'final' ? `Final · ${formatGameTime(game.starts_at)}` : `Next game · ${formatGameTime(game.starts_at)}`;
  const resultWord = result === 'W' ? 'Win' : result === 'L' ? 'Loss' : result ? 'Tie' : '';
  return (
    <Pressable
      onPress={() => router.push(`/group/${game.team_id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${game.team?.name}, ${game.home_away === 'away' ? 'at' : 'versus'} ${game.opponent}. ${scored ? `${resultWord} ${game.our_score} to ${game.their_score}. ` : ''}${when}`}
      style={({ pressed }) => ({ marginHorizontal: space(4), marginBottom: space(2), borderRadius: radiusLarge, padding: space(5), backgroundColor: colors.primary, opacity: pressed ? 0.92 : 1 })}>
      <Text style={{ color: colors.onPrimaryMuted, fontSize: 14, fontWeight: '500' }}>{game.team?.name}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space(3), marginTop: space(1) }}>
        <Text style={{ color: colors.primaryText, fontSize: 24, lineHeight: 30, fontWeight: '600', flexShrink: 1 }}>
          {game.home_away === 'away' ? '@' : 'vs'} {game.opponent}
        </Text>
        {scored ? (
          <Text style={{ color: colors.tabActive, fontSize: 34, lineHeight: 38, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {game.our_score}–{game.their_score}
          </Text>
        ) : null}
      </View>
      <Text style={{ color: game.status === 'live' ? colors.tabActive : colors.onPrimaryMuted, fontSize: 14, fontWeight: '500', marginTop: space(2) }}>
        {scored && resultWord ? `${resultWord} · ` : ''}
        {when}
        {game.location ? ` · ${game.location}` : ''}
      </Text>
    </Pressable>
  );
}
