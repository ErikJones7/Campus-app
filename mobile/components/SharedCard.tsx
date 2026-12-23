import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, radius, space } from '@/constants/theme';
import { formatGameTime, isLiveNow } from '@/lib/groups';
import type { Post } from '@/lib/types';
import { Icon, icons } from './ui';

export function gameTitle(g: NonNullable<Post['game']>) {
  return `${g.team?.name ?? 'Our team'} ${g.home_away === 'away' ? 'at' : 'vs'} ${g.opponent}`;
}

// The event or game a post is about, with its real date and place. Tapping it opens the event or game.
export function SharedCard({ event, game, link = true }: { event?: Post['event']; game?: Post['game']; link?: boolean }) {
  if (!event && !game) return null;
  const title = event ? event.title : gameTitle(game!);
  const at = event ?? game!;
  const scored = game && game.our_score != null && game.their_score != null && (game.status === 'live' || game.status === 'final');
  const state = event?.canceled || game?.status === 'canceled' ? 'Canceled' : game?.status === 'postponed' ? 'Postponed' : game && isLiveNow(game) ? 'Live' : game?.status === 'final' ? 'Final' : null;
  const sub = [formatGameTime(at.starts_at), at.location].filter(Boolean).join(' · ');
  return (
    <Pressable
      disabled={!link}
      accessibilityRole={link ? 'link' : undefined}
      accessibilityLabel={`${title}, ${state ? `${state}, ` : ''}${sub}`}
      onPress={() => router.push(event ? `/event/${event.id}` : `/game/${game!.id}`)}
      style={({ pressed }) => ({ marginTop: space(2.5), flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surface : colors.card, maxWidth: 420 })}>
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={event ? icons.calendar : icons.sports} size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{sub}</Text>
        {state ? <Text style={{ color: state === 'Final' ? colors.muted : colors.danger, fontSize: 13, fontWeight: '600', marginTop: 2 }}>{state}</Text> : null}
      </View>
      {scored ? <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{game!.our_score}–{game!.their_score}</Text> : null}
    </Pressable>
  );
}
