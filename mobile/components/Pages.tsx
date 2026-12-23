import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, space, T } from '@/constants/theme';
import { formatGameTime, gameResult, isLiveNow } from '@/lib/groups';
import { useSignedUrls } from '@/lib/images';
import type { Game, Group, GroupKind } from '@/lib/types';
import { Icon, icons } from './ui';

const KIND_ICON: Record<GroupKind, typeof icons.home> = { class: icons.classes, club: icons.clubs, team: icons.sports, year: icons.grad };

export function GroupAvatar({ group, size = 44, round }: { group: Pick<Group, 'kind' | 'avatar_path' | 'name' | 'code'>; size?: number; round?: boolean }) {
  const [url] = useSignedUrls('avatars', [group.avatar_path]);
  const r = round ? size / 2 : size * 0.28;
  if (url) return <Image source={{ uri: url }} accessibilityLabel={`${group.name} picture`} style={{ width: size, height: size, borderRadius: r }} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: group.kind === 'team' ? colors.accentSoft : colors.chip, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={KIND_ICON[group.kind]} size={size * 0.5} color={group.kind === 'team' ? colors.accentText : colors.primary} />
    </View>
  );
}

export function Banner({ path, height = 140, color = colors.primary }: { path?: string | null; height?: number; color?: string }) {
  const [url] = useSignedUrls('avatars', [path]);
  if (url) return <Image source={{ uri: url }} alt="Banner" accessibilityLabel="Banner" style={{ width: '100%', height }} contentFit="cover" accessibilityIgnoresInvertColors />;
  // No banner yet: a two-tone band in the accent color.
  return (
    <View style={{ width: '100%', height, backgroundColor: color, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -40, top: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: colors.accent, opacity: 0.85 }} />
      <View style={{ position: 'absolute', right: 120, bottom: -90, width: 160, height: 160, borderRadius: 80, backgroundColor: '#FFFFFF', opacity: 0.08 }} />
    </View>
  );
}

export function VerifiedMark({ size = 16 }: { size?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Verified">
      <Icon name={icons.verified} size={size} color={colors.success} />
    </View>
  );
}

export function GroupRow({ group, subtitle, right }: { group: Group; subtitle?: string; right?: React.ReactNode }) {
  const sub = subtitle ?? [group.code, group.sport, `${group.member_count} member${group.member_count === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push(`/group/${group.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${group.name}${group.verified ? ', verified' : ''}, ${sub}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 64, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
      <GroupAvatar group={group} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text, flexShrink: 1 }} numberOfLines={1}>{group.name}</Text>
          {group.verified ? <VerifiedMark size={15} /> : null}
        </View>
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>{sub}</Text>
      </View>
      {right ?? <Icon name={icons.chevron} size={16} color={colors.muted} />}
    </Pressable>
  );
}

// Opens the game's own page, with the score, place, time and Share.
export function GameRow({ game, showTeam = true }: { game: Game; showTeam?: boolean }) {
  const result = gameResult(game);
  const vs = game.home_away === 'away' ? '@' : 'vs';
  const statusText =
    game.status === 'live' ? (isLiveNow(game) ? 'Live' : 'Final score not posted') : game.status === 'postponed' ? 'Postponed' : game.status === 'canceled' ? 'Canceled' : null;
  return (
    <Pressable
      onPress={() => router.push(`/game/${game.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 64, gap: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}>
      <View style={{ flex: 1 }}>
        {showTeam && game.team ? <Text style={{ fontSize: 13, fontWeight: '500', color: colors.primary }}>{game.team.name}</Text> : null}
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 2 }}>{vs} {game.opponent}</Text>
        <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
          {formatGameTime(game.starts_at)}
          {game.location ? ` · ${game.location}` : ''}
        </Text>
      </View>
      {game.our_score != null && game.their_score != null && (game.status === 'final' || game.status === 'live') ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[T.score, { color: colors.text }]}>
            {game.our_score}–{game.their_score}
          </Text>
          {result ? (
            <Text style={{ fontSize: 13, fontWeight: '600', color: result === 'W' ? colors.win : result === 'L' ? colors.loss : colors.muted }}>
              {result === 'W' ? 'Win' : result === 'L' ? 'Loss' : 'Tie'}
            </Text>
          ) : null}
          {statusText ? <Text style={{ fontSize: 13, fontWeight: '600', color: isLiveNow(game) ? colors.danger : colors.muted }}>{statusText}</Text> : null}
        </View>
      ) : statusText ? (
        <Text style={{ fontSize: 13, fontWeight: '600', color: isLiveNow(game) ? colors.danger : colors.warning }}>{statusText}</Text>
      ) : null}
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: space(4) }} />;
}
