import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Badge, Button, Card, Empty, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';

type Item = {
  target_type: 'post' | 'comment' | 'suggestion' | 'profile';
  target_id: string;
  report_count: number;
  reasons: string[];
  details: string[];
  last_reported: string;
  preview: string | null;
  author_id: string | null;
  author_name: string | null;
  hidden: boolean;
  anonymous: boolean;
};

const REASON_LABEL: Record<string, string> = {
  harassment: 'Harassment', threat: 'Threat', hate: 'Hate speech', sexual: 'Sexual content', spam: 'Spam', scam: 'Scam',
  impersonation: 'Impersonation', staff_account: 'Staff account', other: 'Other',
};

export default function Moderation() {
  const { profile } = useSession();
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('mod_report_queue_named');
    setLoaded(true);
    if (error) return setError(friendlyError(error));
    setError(null);
    setItems((data ?? []) as Item[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function act(it: Item, action: 'hide' | 'dismiss' | 'mute') {
    let res;
    if (action === 'hide') res = await supabase.rpc('mod_set_hidden', { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true });
    else if (action === 'dismiss') res = await supabase.rpc('mod_dismiss_target', { p_target_type: it.target_type, p_target_id: it.target_id });
    else res = await supabase.rpc('mod_mute', { p_user: it.author_id, p_days: 7 });
    if (res.error) setError(friendlyError(res.error));
    load();
  }

  function open(it: Item) {
    if (it.target_type === 'post') router.push(`/post/${it.target_id}`);
    else if (it.target_type === 'suggestion') router.push(`/suggestion/${it.target_id}`);
    else if (it.target_type === 'profile') router.push(`/user/${it.target_id}`);
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(i) => `${i.target_type}-${i.target_id}`}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        ListHeaderComponent={
          <View style={{ padding: space(4) }}>
            <Text style={[styles.muted, { lineHeight: 18 }]}>
              {profile?.role === 'owner' ? 'Open reports from every school.' : 'Open reports at your school.'} Threats are listed first. Items with 3 or more reports are already hidden from students. Every action here is logged.
            </Text>
            <ErrorText>{error}</ErrorText>
          </View>
        }
        ListEmptyComponent={loaded ? <Empty title="No open reports" body="Nice. Check back later." /> : undefined}
        renderItem={({ item }) => (
          <Card style={{ marginHorizontal: space(3), marginBottom: space(3), padding: space(4) }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) }}>
              <Badge text={item.target_type} color={colors.muted} />
              {item.reasons.map((r) => (
                <Badge key={r} text={REASON_LABEL[r] ?? r} color={r === 'threat' ? colors.danger : colors.warning} />
              ))}
              {item.hidden ? <Badge text="Hidden" color={colors.warning} /> : null}
            </View>
            <Text style={{ color: colors.text, lineHeight: 20 }} numberOfLines={5}>{item.preview || '(no text)'}</Text>
            <Text style={[styles.muted, { marginTop: space(2) }]}>
              {item.anonymous ? 'Anonymous author' : item.author_name || 'Student'} · {item.report_count} report{item.report_count > 1 ? 's' : ''} · last {timeAgo(item.last_reported)}
            </Text>
            {item.details.length ? <Text style={[styles.muted, { marginTop: space(1), fontStyle: 'italic' }]}>"{item.details[0]}"</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) }}>
              {item.target_type !== 'profile' && !item.hidden ? <Button title="Hide" kind="danger" onPress={() => act(item, 'hide')} /> : null}
              <Button title="Dismiss" kind="secondary" onPress={() => act(item, 'dismiss')} />
              {item.author_id ? <Button title="Mute 7 days" kind="secondary" onPress={() => act(item, 'mute')} /> : null}
              {item.target_type !== 'comment' ? <Button title="Open" kind="ghost" onPress={() => open(item)} /> : null}
            </View>
          </Card>
        )}
        contentContainerStyle={{ paddingBottom: space(24) }}
      />
    </View>
  );
}
