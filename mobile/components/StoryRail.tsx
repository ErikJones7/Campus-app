import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { Text } from '@/components/Text';
import { Icon, icons } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { allSeen, loadStoryRail, setOpenRail, type StoryScope } from '@/lib/stories';
import type { Group, StoryOwner } from '@/lib/types';

const SIZE = 60;

// A row of story bubbles across the top of a Home tab.
//   Campus:    official team, club and class stories plus "Whole campus" stories, then extras (game, ideas)
//   Friends:   your story first, then your friends'
//   Following: stories from pages you follow or belong to, then those pages without a story today
export function StoryRail({
  scope,
  onlyGroups,
  pages,
  leading,
  trailing,
}: {
  scope: StoryScope;
  onlyGroups?: Set<string>;
  pages?: Pick<Group, 'id' | 'name' | 'kind' | 'code' | 'avatar_path'>[];
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  const { profile, reconnected } = useSession();
  const [owners, setOwners] = useState<StoryOwner[]>([]);
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadStoryRail(scope, profile?.id)
        .then((o) => live && setOwners(onlyGroups ? o.filter((x) => x.group && onlyGroups.has(x.group.id)) : o))
        .then(() => live && setFailed(false))
        .catch(() => live && setFailed(true));
      setTick((t) => t + 1); // seen rings
      return () => {
        live = false;
      };
    // tries and reconnected are here to load again after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scope, profile?.id, onlyGroups, tries, reconnected]),
  );

  const mine = owners.find((o) => o.key === `u:${profile?.id}`);
  // On Campus, official team, club and class stories come before people's.
  const others = owners.filter((o) => o !== mine).sort((a, b) => (scope === 'campus' ? Number(!!b.group) - Number(!!a.group) : 0));
  const withStory = new Set(owners.map((o) => o.group?.id).filter(Boolean));

  function open(o: StoryOwner) {
    const list = mine ? [mine, ...others] : others;
    setOpenRail(list);
    router.push({ pathname: '/story/view', params: { key: o.key } });
  }

  const audience = scope === 'campus' ? 'campus' : 'friends';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: space(3), paddingVertical: space(2), gap: space(1) }}
      style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      {!onlyGroups ? (
        <View>
          <StoryBubble
            label="Your story"
            ring={mine ? (allSeen(mine) ? colors.line : colors.accent) : 'transparent'}
            onPress={() => (mine ? open(mine) : router.push({ pathname: '/story/new', params: { audience } }))}
            a11y={mine ? 'Your story' : 'Add to your story'}>
            <Avatar path={profile?.avatar_path} name={profile?.display_name} size={SIZE} />
          </StoryBubble>
          {/* A separate button (not nested in the bubble) so screen readers can reach both. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New story"
            onPress={() => router.push({ pathname: '/story/new', params: { audience } })}
            hitSlop={8}
            style={{ position: 'absolute', right: 6, top: 50, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.plus} size={12} color={colors.primaryText} />
          </Pressable>
        </View>
      ) : null}
      {failed ? (
        <StoryBubble label="Try again" onPress={() => setTries((n) => n + 1)} a11y="Stories couldn't load. Try again">
          <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.repost} color={colors.muted} />
          </View>
        </StoryBubble>
      ) : null}
      {leading}
      {others.map((o) => (
        <StoryBubble key={o.key} label={o.group ? shortName(o.name) : o.name.split(' ')[0]} ring={allSeen(o) ? colors.line : colors.accent} onPress={() => open(o)} a11y={`${o.name}'s story, ${o.stories.length} new`}>
          {o.group ? (
            <GroupAvatar group={{ kind: o.group.kind, name: o.group.name, code: o.group.code, avatar_path: o.group.avatar_path }} size={SIZE} round />
          ) : (
            <Avatar path={o.avatar_path} name={o.name} size={SIZE} />
          )}
        </StoryBubble>
      ))}
      {pages
        ?.filter((g) => !withStory.has(g.id))
        .map((g) => (
          <StoryBubble key={g.id} label={shortName(g.name)} onPress={() => router.push(`/group/${g.id}`)} a11y={`Open ${g.name}`}>
            <GroupAvatar group={g} size={SIZE} round />
          </StoryBubble>
        ))}
      {trailing}
    </ScrollView>
  );
}

export function StoryBubble({ label, onPress, children, ring, a11y }: { label: string; onPress: () => void; children: ReactNode; ring?: string; a11y?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y ?? label} style={{ width: 74, alignItems: 'center' }}>
      <View style={{ padding: 2, borderRadius: 999, borderWidth: 2.5, borderColor: ring ?? 'transparent' }}>{children}</View>
      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.text, marginTop: space(1), maxWidth: 72 }}>
        {label}
      </Text>
    </Pressable>
  );
}

const shortName = (n: string) => n.replace(/^Class of (\d\d)(\d\d)$/, "Class of '$2");
