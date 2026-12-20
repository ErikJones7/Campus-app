import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { colors, space } from '@/constants/theme';
import { formatGameTime, gameResult } from '@/lib/groups';
import { useSignedUrls } from '@/lib/images';
import type { Game, Group, GroupKind } from '@/lib/types';
import { Icon, icons } from './ui';

const KIND_ICON: Record<GroupKind, typeof icons.home> = { class: icons.classes, club: icons.clubs, team: icons.sports, year: icons.grad };

export function GroupAvatar({ group, size = 44 }: { group: Pick<Group, 'kind' | 'avatar_path' | 'name' | 'code'>; size?: number }) {
  const [url] = useSignedUrls('avatars', [group.avatar_path]);
  if (url) return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size * 0.28 }} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: group.kind === 'team' ? colors.accentSoft : colors.chip, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={KIND_ICON[group.kind]} size={size * 0.5} color={group.kind === 'team' ? colors.accentText : colors.primary} />
    </View>
  );
}

export function Banner({ path, height = 140, color = colors.primary }: { path?: string | null; height?: number; color?: string }) {
  const [url] = useSignedUrls('avatars', [path]);
  if (url) return <Image source={{ uri: url }} style={{ width: '100%', height }} contentFit="cover" accessibilityIgnoresInvertColors />;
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
    <View accessible accessibilityLabel="Verified">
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
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: pressed ? colors.chip : 'transparent' })}>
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

export function GameRow({ game, showTeam = true, onPress }: { game: Game; showTeam?: boolean; onPress?: () => void }) {
  const result = gameResult(game);
  const vs = game.home_away === 'away' ? '@' : 'vs';
  const statusText =
    game.status === 'live' ? 'LIVE' : game.status === 'postponed' ? 'Postponed' : game.status === 'canceled' ? 'Canceled' : null;
  return (
    <Pressable
      disabled={!onPress && !showTeam}
      onPress={onPress ?? (() => router.push(`/group/${game.team_id}`))}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), gap: space(3), backgroundColor: pressed ? colors.chip : 'transparent' })}>
      <View style={{ flex: 1 }}>
        {showTeam && game.team ? <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>{game.team.name}</Text> : null}
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 1 }}>{vs} {game.opponent}</Text>
        <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
          {formatGameTime(game.starts_at)}
          {game.location ? ` · ${game.location}` : ''}
        </Text>
      </View>
      {game.our_score != null && game.their_score != null && (game.status === 'final' || game.status === 'live') ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] }}>
            {game.our_score}–{game.their_score}
          </Text>
          {result ? (
            <Text style={{ fontSize: 12, fontWeight: '800', color: result === 'W' ? colors.win : result === 'L' ? colors.loss : colors.muted }}>
              {result === 'W' ? 'WIN' : result === 'L' ? 'LOSS' : 'TIE'}
            </Text>
          ) : null}
          {statusText ? <Text style={{ fontSize: 12, fontWeight: '800', color: colors.danger }}>{statusText}</Text> : null}
        </View>
      ) : statusText ? (
        <Text style={{ fontSize: 12, fontWeight: '800', color: game.status === 'live' ? colors.danger : colors.warning }}>{statusText}</Text>
      ) : null}
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: space(4) }} />;
}
