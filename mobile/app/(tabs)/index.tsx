import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { Feed } from '@/components/Feed';
import { GroupAvatar } from '@/components/Pages';
import { ComposeButton, Icon, icons, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { loadGames, myMemberships } from '@/lib/groups';
import { useSession } from '@/lib/session';
import type { Game, Membership } from '@/lib/types';
import type { Timeline } from '@/lib/feed';

export default function Home() {
  const { profile, school } = useSession();
  const [tab, setTab] = useState<Timeline>('campus');
  const [game, setGame] = useState<Game | null>(null);
  const [pages, setPages] = useState<Membership[]>([]);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [recent, upcoming, mine] = await Promise.all([
          loadGames({ results: true, limit: 2 }),
          loadGames({ upcoming: true, limit: 2 }),
          profile ? myMemberships(profile.id) : Promise.resolve([] as Membership[]),
        ]);
        const all = [...upcoming, ...recent];
        // Today's big game: live first, then the latest result, then the next game.
        setGame(
          all.find((g) => g.status === 'live') ??
            recent.find((g) => g.status === 'final') ??
            upcoming.find((g) => g.status === 'scheduled') ??
            null,
        );
        const order = { team: 0, club: 1, year: 2, class: 3 } as const;
        setPages(mine.filter((m) => m.group!.kind !== 'class').sort((a, b) => order[a.group!.kind] - order[b.group!.kind]));
      })().catch(() => {});
    }, [profile]),
  );

  return (
    <View style={styles.screen}>
      <Feed
        key={tab}
        timeline={tab}
        showGroup
        emptyTitle={tab === 'friends' ? 'Your friends feed is quiet' : 'Nothing here yet'}
        emptyBody={
          tab === 'friends'
            ? 'Add friends from their profiles, or join a club or team, and their posts show up here.'
            : `Be the first to post to ${school?.name ?? 'your school'}.`
        }
        header={
          <View>
            <Segmented
              options={[
                { key: 'campus', label: 'Campus' },
                { key: 'friends', label: 'Friends' },
              ]}
              value={tab}
              onChange={setTab}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: space(3), paddingVertical: space(2), gap: space(1) }}
              style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
              {game ? <GameBubble game={game} /> : null}
              {pages.map((m) => (
                <Bubble key={m.group_id} label={m.group!.kind === 'year' ? 'My class' : m.group!.name} onPress={() => router.push(`/group/${m.group_id}`)}>
                  <GroupAvatar group={{ kind: m.group!.kind, name: m.group!.name, code: m.group!.code, avatar_path: m.group!.avatar_path }} size={56} round />
                </Bubble>
              ))}
              <Bubble label="Ideas" onPress={() => router.push('/suggestions')} quiet>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={icons.bulb} size={24} color={colors.accentInk} />
                </View>
              </Bubble>
            </ScrollView>
          </View>
        }
      />
      <ComposeButton onPress={() => router.push('/compose')} />
    </View>
  );
}

function Bubble({ label, onPress, children, ring, quiet }: { label: string; onPress: () => void; children: React.ReactNode; ring?: string; quiet?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 72, alignItems: 'center' }}>
      <View style={{ padding: 2, borderRadius: 999, borderWidth: 2, borderColor: ring ?? (quiet ? 'transparent' : colors.border) }}>{children}</View>
      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.text, marginTop: space(1), maxWidth: 70 }}>
        {label}
      </Text>
    </Pressable>
  );
}

function GameBubble({ game }: { game: Game }) {
  const scored = game.our_score != null && game.their_score != null && game.status !== 'scheduled';
  const live = game.status === 'live';
  const label = live ? 'Live now' : game.status === 'final' ? 'Final' : 'Next game';
  return (
    <Bubble label={label} ring={colors.accent} onPress={() => router.push(`/group/${game.team_id}`)}>
      <View
        accessible
        accessibilityLabel={`${game.team?.name} ${game.home_away === 'away' ? 'at' : 'versus'} ${game.opponent}${scored ? `, ${game.our_score} to ${game.their_score}` : ''}`}
        style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        {scored ? (
          <Text style={{ color: colors.primaryText, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {game.our_score}–{game.their_score}
          </Text>
        ) : (
          <Icon name={icons.sportsFill} size={24} color={colors.primaryText} />
        )}
      </View>
    </Bubble>
  );
}
