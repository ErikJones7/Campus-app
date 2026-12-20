import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Empty, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Row = { id: string; user_id: string; display_name: string; kind: string; title: string; year: number | null; level: string | null; group_name: string | null };

// Captains verify their teammates' awards; ambassadors verify anything at their school.
export default function VerifyHonors() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('honors_to_verify');
    if (error) setError(friendlyError(error));
    setRows((data ?? []) as Row[]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function act(id: string, ok: boolean) {
    const { error } = ok ? await supabase.rpc('verify_honor', { p_honor: id, p_verified: true }) : await supabase.rpc('report_content', { p_target_type: 'honor', p_target_id: id, p_reason: 'impersonation', p_details: 'Not accurate (from verification queue)' });
    if (error) setError(friendlyError(error));
    load();
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={<View style={{ padding: space(4) }}><Text style={styles.muted}>Only confirm awards you know are real. Each confirmation is logged with your name.</Text><ErrorText>{error}</ErrorText></View>}
        renderItem={({ item }) => (
          <View style={{ backgroundColor: colors.card, padding: space(4), borderBottomWidth: 1, borderColor: colors.border }}>
            <Pressable accessibilityRole="link" onPress={() => router.push(`/user/${item.user_id}`)}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{item.display_name}</Text>
            </Pressable>
            <Text style={{ color: colors.text, marginTop: 2 }}>{item.title}</Text>
            <Text style={styles.muted}>{[item.level && item.level[0].toUpperCase() + item.level.slice(1), item.group_name, item.year].filter(Boolean).join(' · ')}</Text>
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}>
              <Button title="Verify" onPress={() => act(item.id, true)} style={{ flex: 1 }} />
              <Button title="Not accurate" kind="secondary" onPress={() => act(item.id, false)} style={{ flex: 1 }} />
            </View>
          </View>
        )}
        ListEmptyComponent={<Empty title="Nothing to verify" body="Awards linked to teams or clubs you lead show up here." />}
      />
    </View>
  );
}
