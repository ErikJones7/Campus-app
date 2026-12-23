import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_LABEL, listGroups, myFollows, myMemberships } from '@/lib/groups';
import { useSession } from '@/lib/session';
import type { Group, GroupKind } from '@/lib/types';
import { Divider, GroupRow } from './Pages';
import { Button, Empty, Icon, icons, LoadFailed, RetryBar, SectionTitle } from './ui';

// The directory behind the Clubs, Courses and Teams lists.
//   only="all":  every page of that kind at your school
//   only="mine": pages you belong to, plus teams and clubs you follow
export function GroupDirectory({ kind, header, only = 'all', onSeeAll }: { kind: Exclude<GroupKind, 'year'>; header?: ReactElement; only?: 'all' | 'mine'; onSeeAll?: () => void }) {
  const { profile } = useSession();
  const [all, setAll] = useState<Group[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [leading, setLeading] = useState<Set<string>>(new Set());
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = KIND_LABEL[kind];

  const load = useCallback(async () => {
    try {
      const [groups, memberships, follows] = await Promise.all([listGroups(kind), myMemberships(profile!.id), kind === 'class' ? Promise.resolve(new Set<string>()) : myFollows()]);
      setAll(groups);
      setMine(new Set(memberships.map((m) => m.group_id)));
      setLeading(new Set(memberships.filter((m) => m.role === 'leader' || m.role === 'manager').map((m) => m.group_id)));
      setFollowing(follows);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [kind, profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return all;
    return all.filter((g) => [g.name, g.code, g.sport].some((v) => v?.toLowerCase().includes(s)));
  }, [all, search]);
  const rows: ({ type: 'title'; text: string } | { type: 'group'; group: Group })[] = [];
  if (only === 'mine') {
    const joined = filtered.filter((g) => mine.has(g.id));
    const followed = filtered.filter((g) => !mine.has(g.id) && following.has(g.id));
    if (joined.length) {
      rows.push({ type: 'title', text: kind === 'team' ? 'On the roster' : kind === 'club' ? 'Member' : `Your ${label.many.toLowerCase()}` });
      joined.forEach((g) => rows.push({ type: 'group', group: g }));
    }
    if (followed.length) {
      rows.push({ type: 'title', text: 'Following' });
      followed.forEach((g) => rows.push({ type: 'group', group: g }));
    }
  } else {
    filtered.forEach((g) => rows.push({ type: 'group', group: g }));
  }
  const count = rows.filter((r) => r.type === 'group').length;

  return (
    <FlatList
      data={rows}
      keyExtractor={(r, i) => (r.type === 'group' ? r.group.id : `t${i}`)}
      renderItem={({ item, index }) =>
        item.type === 'title' ? (
          <SectionTitle>{item.text}</SectionTitle>
        ) : (
          <View>
            <GroupRow
              group={item.group}
              subtitle={
                leading.has(item.group.id)
                  ? `You run this page · ${item.group.member_count} member${item.group.member_count === 1 ? '' : 's'}`
                  : only === 'all' && mine.has(item.group.id)
                    ? kind === 'team' ? 'Your team' : kind === 'club' ? 'Your club' : 'Your course'
                    : only === 'all' && following.has(item.group.id)
                      ? 'Following'
                      : undefined
              }
            />
            {rows[index + 1]?.type === 'group' ? <Divider /> : null}
          </View>
        )
      }
      ListHeaderComponent={
        <View>
          {header}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, marginHorizontal: space(4), marginTop: space(2), marginBottom: space(1), paddingHorizontal: space(3), minHeight: 48 }}>
            <Icon name={icons.search} size={18} color={colors.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={kind === 'class' ? 'Search by course name or code' : `Search ${label.many.toLowerCase()}`}
              placeholderTextColor={colors.muted}
              accessibilityLabel={`Search ${label.many.toLowerCase()}`}
              style={{ flex: 1, paddingVertical: space(3), fontSize: 16, color: colors.text }}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>
          {all.length ? <RetryBar message={error} onRetry={load} /> : null}
        </View>
      }
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : undefined}
      ListFooterComponent={
        loading ? undefined : error && !all.length ? (
          <LoadFailed message={error} onRetry={load} />
        ) : (
          <View style={{ padding: space(4) }}>
            {count === 0 ? (
              only === 'mine' && !search ? (
                <Empty
                  title={kind === 'class' ? 'No courses yet' : `No ${label.many.toLowerCase()} yet`}
                  body={kind === 'class' ? 'Open All courses and join the ones you take.' : `Open All ${label.many.toLowerCase()} to join or follow one.`}
                  action={onSeeAll ? { label: `See all ${label.many.toLowerCase()}`, onPress: onSeeAll } : undefined}
                />
              ) : (
                <Empty title={`No ${label.many.toLowerCase()} found`} body={search ? `Can't find "${search}"? Create it below.` : undefined} />
              )
            ) : null}
            <Text style={{ color: colors.muted, textAlign: 'center', marginBottom: space(3), fontSize: 14, lineHeight: 20 }}>
              Don't see your {label.one.toLowerCase()}? Add it, and an ambassador will verify it.
            </Text>
            <Button title={`Add a ${label.one.toLowerCase()}`} kind="secondary" onPress={() => router.push({ pathname: '/group/new', params: { kind, name: search } })} />
          </View>
        )
      }
      contentContainerStyle={{ paddingBottom: space(24) }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    />
  );
}
