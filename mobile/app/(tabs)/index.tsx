import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Feed } from '@/components/Feed';
import { Card, Icon, icons, SectionTitle, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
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
        const [recent, upcoming] = await Promise.all([loadGames({ results: true, limit: 3 }), loadGames({ upcoming: true, limit: 3 })]);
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

  return (
    <View style={styles.screen}>
      <Feed
        schoolFeed
        emptyTitle="Nothing here yet"
        emptyBody={`Be the first to post to ${school?.name ?? 'your school'}.`}
        header={
          <View>
            <View style={{ paddingHorizontal: space(4), paddingBottom: space(2) }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: colors.primary }}>{school?.name}</Text>
              <Text style={styles.muted}>Only verified students at your school can see this.</Text>
            </View>

            {games.length ? (
              <>
                <SectionTitle action={{ label: 'All sports', onPress: () => router.navigate('/(tabs)/sports') }}>Scores and games</SectionTitle>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space(3), gap: space(2), paddingBottom: space(3) }}>
                  {games.map((g) => (
                    <GameChip key={g.id} game={g} />
                  ))}
                </ScrollView>
              </>
            ) : null}

            <Pressable onPress={() => router.push('/suggestions')} accessibilityRole="button" accessibilityLabel="Open suggestions">
              <Card style={{ marginHorizontal: space(3), marginBottom: space(3), padding: space(4), backgroundColor: colors.accentSoft, borderColor: colors.accentSoft }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
                  <Icon name={icons.bulb} size={18} color={colors.accentText} />
                  <Text style={{ fontWeight: '800', color: colors.accentText, flex: 1 }}>Suggestions for the school</Text>
                  <Icon name={icons.chevron} size={14} color={colors.accentText} />
                </View>
                <Text style={{ color: colors.accentText, marginTop: space(1.5), lineHeight: 20 }}>
                  {topSuggestion
                    ? `Top this month: "${topSuggestion.title}" · ${topSuggestion.vote_count} vote${topSuggestion.vote_count === 1 ? '' : 's'}`
                    : 'Post an idea or upvote others. Ambassadors take the top ones to the administration.'}
                </Text>
              </Card>
            </Pressable>

            <Pressable onPress={() => router.push('/compose')} accessibilityRole="button" accessibilityLabel="Write a post">
              <Card style={{ marginHorizontal: space(3), marginBottom: space(3), padding: space(3), flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <Avatar path={profile?.avatar_path} name={profile?.display_name} size={36} />
                <Text style={{ color: colors.muted, fontSize: 16 }}>What's happening on campus?</Text>
              </Card>
            </Pressable>
          </View>
        }
      />
    </View>
  );
}

function GameChip({ game }: { game: Game }) {
  const result = gameResult(game);
  const done = game.status === 'final';
  return (
    <Pressable onPress={() => router.push(`/group/${game.team_id}`)} accessibilityRole="button">
      <View style={{ width: 168, backgroundColor: colors.primary, borderRadius: 14, padding: space(3) }}>
        <Text style={{ color: colors.tabInactive, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }} numberOfLines={1}>
          {game.team?.name}
        </Text>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15, marginTop: 2 }} numberOfLines={1}>
          {game.home_away === 'away' ? '@' : 'vs'} {game.opponent}
        </Text>
        {done ? (
          <Text style={{ color: colors.tabActive, fontWeight: '800', fontSize: 18, marginTop: space(1) }}>
            {result} {game.our_score}–{game.their_score}
          </Text>
        ) : (
          <Text style={{ color: colors.tabActive, fontWeight: '700', fontSize: 13, marginTop: space(1.5) }}>
            {game.status === 'live' ? 'LIVE now' : formatGameTime(game.starts_at)}
          </Text>
        )}
      </View>
    </Pressable>
  );
}
