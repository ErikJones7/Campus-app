import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '@/components/Text';
import { Avatar } from '@/components/Avatar';
import { Button, Empty, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Row = { blocked_id: string; name: string | null; avatar: string | null };

export default function Blocked() {
  const { profile } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    const { data } = await supabase.rpc('my_blocked_list');
    setRows(((data ?? []) as any[]).map((d) => ({ blocked_id: d.blocked_id, name: d.display_name, avatar: d.avatar_path })));
    setLoaded(true);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function unblock(id: string) {
    await supabase.from('blocks').delete().eq('blocker_id', profile!.id).eq('blocked_id', id);
    load();
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.blocked_id}
        ListHeaderComponent={<Text style={[styles.muted, { padding: space(4) }]}>People you block can't see you, and you can't see them. Unblocking lets you both see each other again.</Text>}
        ListEmptyComponent={loaded ? <Empty title="You haven't blocked anyone" /> : undefined}
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4), backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border }}>
            <Avatar path={item.avatar} name={item.name ?? '?'} size={36} />
            <Text style={{ flex: 1, color: colors.text, fontSize: 16 }}>{item.name || 'Student'}</Text>
            <Button title="Unblock" kind="secondary" onPress={() => unblock(item.blocked_id)} />
          </View>
        )}
      />
    </View>
  );
}
