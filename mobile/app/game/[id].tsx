import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { gameTitle } from '@/components/SharedCard';
import { Text } from '@/components/Text';
import { Button, Empty, Icon, icons, LoadFailed, RetryBar, styles } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, radiusLarge, space, T } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { formatGameTime, gameResult, isLiveNow, loadGame, runsPage } from '@/lib/groups';
import { onGameChange } from '@/lib/live';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Game } from '@/lib/types';

const RESULT = { W: 'Win', L: 'Loss', T: 'Tie' } as const;

// One game: the score (which updates by itself while it's live), time, place and Share.
export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [game, setGame] = useState<Game | null | undefined>(undefined);
  const [runs, setRuns] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const g = await loadGame(id);
      if (g) {
        const { data } = await supabase.from('group_members').select('role').eq('group_id', g.team_id).eq('user_id', profile!.id).maybeSingle();
        setRuns(runsPage(data as { role: 'leader' | 'manager' | 'member' } | null));
      }
      setGame(g);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id, profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => onGameChange(load), [load]);

  if (game === undefined) return error ? <LoadFailed message={error} onRetry={load} /> : <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!game) return <View style={styles.screen}><Empty title="This game isn't available" body="It may have been deleted." /></View>;

  const live = isLiveNow(game);
  const result = gameResult(game);
  const scored = game.status === 'final' || game.status === 'live';
  const canEdit = runs || isModerator(profile);
  const state = live ? 'Live' : game.status === 'live' ? 'Final score not posted yet' : game.status === 'final' ? `Final${result ? ` · ${RESULT[result]}` : ''}` : game.status === 'postponed' ? 'Postponed' : game.status === 'canceled' ? 'Canceled' : 'Upcoming';
  const summary = `${gameTitle(game)}${scored && game.our_score != null && game.their_score != null ? `, ${game.our_score}–${game.their_score} (${live ? 'live' : 'final'})` : ''}\n${formatGameTime(game.starts_at)}${game.location ? `\n${game.location}` : ''}`;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Game' }} />
      <ScrollView
        contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(16) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <RetryBar message={error} onRetry={load} />
        <View style={{ borderRadius: radiusLarge, backgroundColor: colors.primary, padding: space(5), alignItems: 'center', gap: space(2) }}>
          <Text style={{ color: colors.primaryText, fontSize: 14, fontWeight: '700' }}>{state}</Text>
          <Text accessibilityRole="header" style={{ color: colors.primaryText, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>{gameTitle(game)}</Text>
          {scored ? (
            <Text accessibilityLabel={`${game.our_score ?? 'no score'} to ${game.their_score ?? 'no score'}`} style={[T.score, { color: colors.primaryText, fontSize: 48, lineHeight: 56 }]}>
              {game.our_score ?? '–'}–{game.their_score ?? '–'}
            </Text>
          ) : null}
          {scored ? <Text style={{ color: colors.primaryText, fontSize: 13 }}>Updated {timeAgo(game.updated_at)}</Text> : null}
        </View>
        <Line icon={icons.calendar} text={formatGameTime(game.starts_at)} />
        {game.location ? <Line icon={icons.location} text={game.location} /> : null}
        <Pressable accessibilityRole="link" accessibilityLabel={`Open ${game.team?.name ?? 'the team page'}`} onPress={() => router.push(`/group/${game.team_id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44 }}>
          <Icon name={icons.sports} size={20} color={colors.primary} />
          <Text style={{ flex: 1, color: colors.primary, fontSize: 16, fontWeight: '600' }}>{game.team?.name ?? 'Team page'}</Text>
          <Icon name={icons.chevron} size={16} color={colors.muted} />
        </Pressable>
        {canEdit ? <Button title={live ? 'Update score' : 'Edit game'} onPress={() => router.push({ pathname: '/game/edit', params: { team: game.team_id, id: game.id } })} /> : null}
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Button title="Post about it" kind="secondary" onPress={() => router.push({ pathname: '/compose', params: { gameId: game.id } })} style={{ flex: 1 }} />
          <Button title="Share" kind="secondary" onPress={() => Share.share({ message: `${summary}\nOn ${APP_NAME}` }).catch(() => {})} style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </View>
  );
}

function Line({ icon, text }: { icon: (typeof icons)[keyof typeof icons]; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
      <Icon name={icon} size={20} color={colors.primary} />
      <Text style={{ flex: 1, color: colors.text, fontSize: 16 }}>{text}</Text>
    </View>
  );
}
