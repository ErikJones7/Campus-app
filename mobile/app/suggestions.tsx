import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SuggestionCard } from '@/components/SuggestionCard';
import { Button, Empty, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { SUGGESTION_SELECT } from '@/lib/suggestions';
import { supabase } from '@/lib/supabase';
import type { Suggestion } from '@/lib/types';

type Sort = 'top_month' | 'top_all' | 'new';

export default function Suggestions() {
  const [sort, setSort] = useState<Sort>('top_month');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    let q = supabase.from('suggestions').select(SUGGESTION_SELECT).limit(100);
    if (sort === 'new') q = q.order('created_at', { ascending: false });
    else q = q.order('vote_count', { ascending: false }).order('created_at', { ascending: false });
    if (sort === 'top_month') q = q.gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString());
    const { data, error } = await q;
    setLoading(false);
    if (error) return setError(friendlyError(error));
    const list = (data ?? []) as unknown as Suggestion[];
    setItems(list);
    const { data: v } = list.length ? await supabase.from('suggestion_votes').select('suggestion_id').in('suggestion_id', list.map((s) => s.id)) : { data: [] };
    setVoted(new Set((v ?? []).map((x: any) => x.suggestion_id)));
    setVersion((n) => n + 1);
    setError(null);
  }, [sort]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const tabs: { key: Sort; label: string }[] = [
    { key: 'top_month', label: 'Top this month' },
    { key: 'top_all', label: 'Top all time' },
    { key: 'new', label: 'New' },
  ];

  return (
    <View style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(s) => `${s.id}-${version}`}
        renderItem={({ item }) => <SuggestionCard s={item} voted={voted.has(item.id)} />}
        ListHeaderComponent={
          <View style={{ padding: space(4), paddingBottom: space(2) }}>
            <Text style={[styles.body, { color: colors.muted, marginBottom: space(4) }]}>
              Suggest changes to your school and upvote the ones you want. Student ambassadors take the most popular suggestions to the administration in person.
            </Text>
            <Button title="Make a suggestion" onPress={() => router.push('/new-suggestion')} />
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
              {tabs.map((t) => (
                <Pressable
                  key={t.key}
                  onPress={() => setSort(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: sort === t.key }}
                  style={{ paddingHorizontal: space(3), paddingVertical: space(1.5), borderRadius: 999, backgroundColor: sort === t.key ? colors.primary : colors.card, borderWidth: 1, borderColor: sort === t.key ? colors.primary : colors.border }}>
                  <Text style={{ color: sort === t.key ? '#fff' : colors.text, fontSize: 13, fontWeight: '600' }}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
            <ErrorText>{error}</ErrorText>
          </View>
        }
        ListEmptyComponent={loading ? <ActivityIndicator color={colors.primary} /> : <Empty title="No suggestions yet" body="What would make your school better?" />}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        contentContainerStyle={{ paddingBottom: space(24) }}
      />
    </View>
  );
}
