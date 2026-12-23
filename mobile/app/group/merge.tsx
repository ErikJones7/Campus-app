import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '@/components/Text';
import { Divider, GroupRow } from '@/components/Pages';
import { Button, Confirm, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { listGroups, loadGroup } from '@/lib/groups';
import { supabase } from '@/lib/supabase';
import type { Group } from '@/lib/types';

// Ambassadors merge a duplicate page into the right one. Members, posts, games and honors move over.
export default function MergeGroup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [source, setSource] = useState<Group | null>(null);
  const [options, setOptions] = useState<Group[]>([]);
  const [target, setTarget] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const g = await loadGroup(id);
      if (!g || g.kind === 'year') return;
      setSource(g);
      setOptions((await listGroups(g.kind, '', g.school_id)).filter((x) => x.id !== g.id && !x.hidden));
    })().catch((e) => setError(friendlyError(e)));
  }, [id]);

  async function merge() {
    const t = target!;
    setTarget(null);
    const { error } = await supabase.rpc('mod_merge_groups', { p_source: id, p_target: t.id });
    if (error) return setError(friendlyError(error));
    router.replace(`/group/${t.id}`);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Merge page' }} />
      <FlatList
        data={options}
        keyExtractor={(g) => g.id}
        ListHeaderComponent={
          <View style={{ padding: space(4) }}>
            <Text style={[styles.body, { color: colors.muted }]}>
              Pick the page "{source?.name}" duplicates. Its members, posts, games and honors move there, and this page is hidden.
            </Text>
            <ErrorText>{error}</ErrorText>
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: colors.card }}>
            <GroupRow group={item} subtitle={[item.code ?? item.sport, `${item.member_count} ${item.member_count === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ')} right={<Button title="Merge here" kind="ghost" onPress={() => setTarget(item)} />} />
            {index < options.length - 1 ? <Divider /> : null}
          </View>
        )}
      />
      <Confirm
        visible={!!target}
        title={`Merge into ${target?.name}?`}
        body={`"${source?.name}" will be hidden and everything on it moves to "${target?.name}". This is logged.`}
        confirmLabel="Merge"
        onCancel={() => setTarget(null)}
        onConfirm={merge}
      />
    </View>
  );
}
