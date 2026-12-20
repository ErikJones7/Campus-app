import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { GroupDirectory } from '@/components/GroupDirectory';
import { byDay, DayHeader, GameRow, LiveScoreCard, weekRangeLabel } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { Empty, ErrorText, SectionTitle, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadGames, loadWeekGames, schoolWeek } from '@/lib/groups';
import type { Game } from '@/lib/types';

type Seg = 'mine' | 'all' | 'scores' | 'upcoming';

// Sports: your teams first, then every team, live and final scores, and this school week's games (Sunday to Saturday).
// Each team's full schedule lives on its own team page.
export default function Sports() {
  const [seg, setSeg] = useState<Seg>('mine');
  return (
    <View style={[styles.screen, { paddingTop: space(2) }]}>
      <Segmented<Seg>
        options={[
          { key: 'mine', label: 'My teams' },
          { key: 'all', label: 'All teams' },
          { key: 'scores', label: 'Scores' },
          { key: 'upcoming', label: 'Upcoming' },
        ]}
        value={seg}
        onChange={setSeg}
      />
      {seg === 'mine' || seg === 'all' ? <GroupDirectory key={seg} kind="team" only={seg} /> : seg === 'scores' ? <Scores /> : <Upcoming />}
    </View>
  );
}

function useLoader<T>(fn: () => Promise<T>, empty: T) {
  const [data, setData] = useState<T>(empty);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />;
  return { data, loading, error, refresh };
}

function Scores() {
  const { data: games, loading, error, refresh } = useLoader(() => loadGames({ results: true }), [] as Game[]);
  const live = games.filter((g) => g.status === 'live');
  const finals = games.filter((g) => g.status === 'final');
  return (
    <FlatList
      data={finals}
      keyExtractor={(g) => g.id}
      renderItem={({ item }) => <GameRow game={item} />}
      ListHeaderComponent={
        <View>
          <ErrorText>{error}</ErrorText>
          {live.map((g) => (
            <LiveScoreCard key={g.id} game={g} />
          ))}
          {finals.length ? <SectionTitle>Final</SectionTitle> : null}
        </View>
      }
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />
        ) : live.length ? undefined : (
          <Empty title="No scores yet" body="Captains post live and final scores from their team page." />
        )
      }
      contentContainerStyle={{ paddingBottom: space(24) }}
      refreshControl={refresh}
    />
  );
}

function Upcoming() {
  const { data: games, loading, error, refresh } = useLoader(async () => {
    const soon = Date.now() - 3 * 3600 * 1000;
    return (await loadWeekGames()).filter((g) => g.status !== 'final' && new Date(g.starts_at).getTime() >= soon);
  }, [] as Game[]);
  const { start, end } = schoolWeek();
  const rows = byDay(games);
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.key}
      renderItem={({ item }) => (item.type === 'day' ? <DayHeader iso={item.iso} /> : <GameRow game={item.item} />)}
      ListHeaderComponent={
        <View>
          <ErrorText>{error}</ErrorText>
          <Text style={{ color: colors.muted, fontSize: 14, paddingHorizontal: space(4), paddingTop: space(2) }}>{weekRangeLabel(start, end)}</Text>
        </View>
      }
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />
        ) : (
          <Empty title="No more games this week" body="Each team's full schedule is on its team page." />
        )
      }
      contentContainerStyle={{ paddingBottom: space(24) }}
      refreshControl={refresh}
    />
  );
}
