import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { byDay, DayHeader, EventRow, GameRow } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { Chip, Empty, Icon, icons, LoadFailed, RetryBar, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadEvents, loadGames } from '@/lib/groups';
import { isModerator, useSession } from '@/lib/session';
import { saveMyTickets } from '@/lib/tickets';
import { supabase } from '@/lib/supabase';
import type { CampusEvent, Game } from '@/lib/types';

type Filter = 'all' | 'campus' | 'games' | 'going';

// Everything happening at your school: dances and campus events, plus club, team and class events.
export default function Events() {
  const { profile } = useSession();
  const [filter, setFilter] = useState<Filter>('all');
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [goingIds, setGoingIds] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      saveMyTickets(profile!.id);
      const [list, { data: mine }, upcoming] = await Promise.all([
        loadEvents({ upcoming: true, limit: 200 }),
        supabase.from('event_rsvps').select('event_id').eq('user_id', profile!.id).eq('status', 'going'),
        loadGames({ upcoming: true, limit: 100 }),
      ]);
      setGames(upcoming.filter((g) => g.status !== 'postponed'));
      setEvents((list as CampusEvent[]).filter((e) => !e.canceled || new Date(e.starts_at) > new Date()));
      setGoingIds(new Set((mine ?? []).map((r) => r.event_id as string)));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [profile]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shown = (events ?? []).filter((e) => (filter === 'campus' ? !e.group_id : filter === 'going' ? goingIds.has(e.id) : true));
  // Games sit alongside events, since both answer "what's on this week?".
  const rows = byDay<CampusEvent | Game>([...shown, ...(filter === 'all' || filter === 'games' ? games : [])].filter((x) => filter !== 'games' || 'team_id' in x).sort((a, b) => a.starts_at.localeCompare(b.starts_at)));

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Events',
          headerRight: isModerator(profile)
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="New campus event" onPress={() => router.push('/group/event')} style={{ height: 44, paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
                  <Icon name={icons.plus} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 16 }}>New</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        contentContainerStyle={{ paddingBottom: space(10) }}
        ListHeaderComponent={
          <View>
            <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), paddingTop: space(3) }}>
              <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
              <Chip label="Campus" selected={filter === 'campus'} onPress={() => setFilter('campus')} />
              <Chip label="Games" selected={filter === 'games'} onPress={() => setFilter('games')} />
              <Chip label="Going" selected={filter === 'going'} onPress={() => setFilter('going')} />
            </View>
            {events ? <RetryBar message={error} onRetry={load} /> : null}
          </View>
        }
        ListEmptyComponent={
          events === null ? (error ? <LoadFailed message={error} onRetry={load} /> : <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />) : (
            <Empty
              title={filter === 'going' ? "You're not going to anything yet" : 'Nothing coming up'}
              body={filter === 'going' ? 'Tap Going on an event and it shows up here.' : 'Clubs, teams and ambassadors post events here.'}
              action={filter !== 'all' ? { label: 'See everything', onPress: () => setFilter('all') } : { label: 'Browse clubs', onPress: () => router.push({ pathname: '/clubs', params: { tab: 'all' } }) }}
            />
          )
        }
        renderItem={({ item }) =>
          item.type === 'day' ? <DateHeader iso={item.iso} /> : ('team_id' in item.item ? <GameRow game={item.item} /> : <EventRow event={item.item} />)
        }
      />
    </View>
  );
}

// Day headers further than a week out also show the date.
function DateHeader({ iso }: { iso: string }) {
  const d = new Date(iso);
  if (d.getTime() - Date.now() < 6 * 864e5) return <DayHeader iso={iso} />;
  return (
    <Text accessibilityRole="header" style={{ fontSize: 14, fontWeight: '700', color: colors.text, paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(1) }}>
      {d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
    </Text>
  );
}
