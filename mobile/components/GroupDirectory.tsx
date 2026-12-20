import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_LABEL, listGroups, myMemberships } from '@/lib/groups';
import { useSession } from '@/lib/session';
import type { Group, GroupKind } from '@/lib/types';
import { Divider, GroupRow } from './Pages';
import { Button, Empty, ErrorText, Icon, icons, SectionTitle } from './ui';

// The directory behind the Clubs, Classes and Teams lists: your pages first, then everything at your school.
export function GroupDirectory({ kind, header }: { kind: Exclude<GroupKind, 'year'>; header?: ReactElement }) {
  const { profile } = useSession();
  const [all, setAll] = useState<Group[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [leading, setLeading] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = KIND_LABEL[kind];

  const load = useCallback(async () => {
    try {
      const [groups, memberships] = await Promise.all([listGroups(kind), myMemberships(profile!.id)]);
      setAll(groups);
      setMine(new Set(memberships.map((m) => m.group_id)));
      setLeading(new Set(memberships.filter((m) => m.role === 'leader').map((m) => m.group_id)));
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
  const myGroups = filtered.filter((g) => mine.has(g.id));
  const rows: ({ type: 'title'; text: string } | { type: 'group'; group: Group })[] = [];
  if (myGroups.length) {
    rows.push({ type: 'title', text: `Your ${label.many.toLowerCase()}` });
    myGroups.forEach((g) => rows.push({ type: 'group', group: g }));
  }
  rows.push({ type: 'title', text: search ? 'Results' : `All ${label.many.toLowerCase()}` });
  filtered.filter((g) => !mine.has(g.id)).forEach((g) => rows.push({ type: 'group', group: g }));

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
                  ? `You lead this · ${item.group.member_count} member${item.group.member_count === 1 ? '' : 's'}`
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
          <ErrorText>{error}</ErrorText>
        </View>
      }
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : undefined}
      ListFooterComponent={
        loading ? undefined : (
          <View style={{ padding: space(4) }}>
            {filtered.length === 0 ? <Empty title={`No ${label.many.toLowerCase()} found`} body={search ? `Can't find "${search}"? Create it below.` : undefined} /> : null}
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
