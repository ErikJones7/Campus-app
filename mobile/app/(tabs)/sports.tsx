import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { GroupDirectory } from '@/components/GroupDirectory';
import { Divider, GameRow } from '@/components/Pages';
import { Empty, ErrorText, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadGames } from '@/lib/groups';
import type { Game } from '@/lib/types';

type Seg = 'scores' | 'schedule' | 'teams';

export default function Sports() {
  const [seg, setSeg] = useState<Seg>('scores');
  const tabs = <Segmented<Seg> options={[{ key: 'scores', label: 'Scores' }, { key: 'schedule', label: 'Schedule' }, { key: 'teams', label: 'Teams' }]} value={seg} onChange={setSeg} />;
  return (
    <View style={[styles.screen, { paddingTop: space(2) }]}>
      {tabs}
      {seg === 'teams' ? <GroupDirectory kind="team" /> : <GameList mode={seg} />}
    </View>
  );
}

function GameList({ mode }: { mode: 'scores' | 'schedule' }) {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setGames(await loadGames(mode === 'scores' ? { results: true } : { upcoming: true }));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mode]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  return (
    <FlatList
      data={games}
      keyExtractor={(g) => g.id}
      renderItem={({ item, index }) => (
        <View style={{ backgroundColor: colors.card }}>
          <GameRow game={item} />
          {index < games.length - 1 ? <Divider /> : null}
        </View>
      )}
      ListHeaderComponent={<ErrorText>{error}</ErrorText>}
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />
        ) : (
          <Empty
            title={mode === 'scores' ? 'No results yet' : 'No upcoming games'}
            body="Team captains post schedules and scores on their team page."
          />
        )
      }
      contentContainerStyle={{ paddingBottom: space(24) }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    />
  );
}
