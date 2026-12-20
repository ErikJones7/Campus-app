import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { GroupDirectory } from '@/components/GroupDirectory';
import { byDay, DayHeader, EventRow, weekRangeLabel } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { Empty, ErrorText, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadEvents, schoolWeek } from '@/lib/groups';
import type { ClubEvent } from '@/lib/types';

type Seg = 'all' | 'upcoming' | 'mine';

// Clubs: your clubs first, then every club, and this school week's club events (Sunday to Saturday).
export default function Clubs() {
  const [seg, setSeg] = useState<Seg>('mine');
  return (
    <View style={[styles.screen, { paddingTop: space(2) }]}>
      <Segmented<Seg>
        options={[
          { key: 'mine', label: 'My clubs' },
          { key: 'all', label: 'All clubs' },
          { key: 'upcoming', label: 'Upcoming' },
        ]}
        value={seg}
        onChange={setSeg}
      />
      {seg === 'upcoming' ? <UpcomingEvents /> : <GroupDirectory key={seg} kind="club" only={seg} />}
    </View>
  );
}

function UpcomingEvents() {
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const soon = Date.now() - 3 * 3600 * 1000;
      setEvents((await loadEvents({ week: true })).filter((e) => new Date(e.starts_at).getTime() >= soon));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const { start, end } = schoolWeek();
  return (
    <FlatList
      data={byDay(events)}
      keyExtractor={(r) => r.key}
      renderItem={({ item }) => (item.type === 'day' ? <DayHeader iso={item.iso} /> : <EventRow event={item.item} />)}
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
          <Empty title="No club events left this week" body="Club leaders add meetings, events and matches on their club page." />
        )
      }
      contentContainerStyle={{ paddingBottom: space(24) }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    />
  );
}
