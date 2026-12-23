import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { Icon, icons } from '@/components/ui';
import { colors, radiusLarge, space, T } from '@/constants/theme';
import { formatTime, weekdayLabel } from '@/lib/groups';
import { timeAgo } from '@/lib/time';
import type { ClubEvent, Game } from '@/lib/types';
import { GameRow, GroupAvatar } from './Pages';

// A big card for a game in progress, shown above finished games on the Sports tab.
export function LiveScoreCard({ game }: { game: Game }) {
  const vs = game.home_away === 'away' ? 'at' : 'vs';
  const ours = game.our_score ?? 0;
  const theirs = game.their_score ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Live: ${game.team?.name} ${ours}, ${game.opponent} ${theirs}`}
      onPress={() => router.push(`/game/${game.id}`)}
      style={({ pressed }) => ({ marginHorizontal: space(4), marginTop: space(3), borderRadius: radiusLarge, backgroundColor: colors.primary, padding: space(4), opacity: pressed ? 0.9 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#3B1C05' }} />
          <Text style={{ color: '#3B1C05', fontSize: 12, fontWeight: '700' }}>Live</Text>
        </View>
        <Text style={{ color: colors.primaryText, opacity: 0.85, fontSize: 13 }} numberOfLines={1}>
          {game.team?.sport ?? 'Game'}
          {game.location ? ` · ${game.location}` : ''} · Updated {timeAgo(game.updated_at)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space(3) }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.primaryText, fontSize: 17, fontWeight: '700' }} numberOfLines={2}>
            {game.team?.name}
          </Text>
          <Text style={{ color: colors.primaryText, opacity: 0.85, fontSize: 14, marginTop: 2 }} numberOfLines={1}>
            {vs} {game.opponent}
          </Text>
        </View>
        <Text style={[T.score, { color: colors.primaryText, fontSize: 36, lineHeight: 40 }]}>
          {ours}–{theirs}
        </Text>
      </View>
    </Pressable>
  );
}

export function DayHeader({ iso }: { iso: string }) {
  return (
    <Text accessibilityRole="header" style={{ fontSize: 14, fontWeight: '700', color: colors.text, paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(1) }}>
      {weekdayLabel(iso)}
    </Text>
  );
}

export const EVENT_KIND = { event: 'Event', meeting: 'Meeting', match: 'Match', dance: 'Dance', game: 'Game', social: 'Social' } as const;

export function EventRow({ event, showClub = true, onPress }: { event: ClubEvent; showClub?: boolean; onPress?: () => void }) {
  const go = onPress ?? (() => router.push(`/event/${event.id}`));
  return (
    <Pressable
      onPress={go}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 64, gap: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
      {showClub && event.group ? <GroupAvatar group={{ kind: event.group.kind, name: event.group.name, code: event.group.code, avatar_path: event.group.avatar_path }} size={40} round /> : showClub ? <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={icons.calendar} size={20} color={colors.primary} /></View> : null}
      <View style={{ flex: 1 }}>
        {showClub ? <Text style={{ fontSize: 13, fontWeight: '500', color: colors.primary }}>{event.group?.name ?? 'Campus event'}</Text> : null}
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 2, textDecorationLine: event.canceled ? 'line-through' : 'none' }}>{event.title}</Text>
        <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
          {EVENT_KIND[event.kind]} · {showClub ? formatTime(event.starts_at) : `${weekdayLabel(event.starts_at)}, ${formatTime(event.starts_at)}`}
          {event.location ? ` · ${event.location}` : ''}
        </Text>
        {event.notes || event.description ? (
          <Text style={{ fontSize: 14, color: colors.text, marginTop: 4 }} numberOfLines={2}>
            {event.notes || event.description}
          </Text>
        ) : null}
        {event.going_count ? (
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
            {event.going_count} going{event.ticketed ? ' · Free tickets' : ''}
          </Text>
        ) : event.ticketed ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>Free tickets</Text> : null}
      </View>
      {event.canceled ? <Text style={{ fontSize: 13, fontWeight: '600', color: colors.warning }}>Canceled</Text> : null}
    </Pressable>
  );
}

// Items for one week, under a header per day.
export function byDay<T extends { starts_at: string }>(items: T[]) {
  const out: ({ type: 'day'; iso: string; key: string } | { type: 'item'; item: T; key: string })[] = [];
  let last = '';
  for (const it of items) {
    const day = new Date(it.starts_at).toDateString();
    if (day !== last) {
      out.push({ type: 'day', iso: it.starts_at, key: `d${day}` });
      last = day;
    }
    out.push({ type: 'item', item: it, key: (it as unknown as { id: string }).id });
  }
  return out;
}

export function weekRangeLabel(start: Date, end: Date) {
  const last = new Date(end.getTime() - 864e5);
  const f = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `This week · ${f(start)} to ${f(last)}`;
}

export { GameRow };
