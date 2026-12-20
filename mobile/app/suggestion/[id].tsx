import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { SuggestionCard } from '@/components/SuggestionCard';
import { Button, Card, Confirm, Empty, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';
import { STATUS, SUGGESTION_SELECT } from '@/lib/suggestions';
import { supabase } from '@/lib/supabase';
import type { Suggestion, SuggestionStatus } from '@/lib/types';

export default function SuggestionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [s, setS] = useState<Suggestion | null>(null);
  const [voted, setVoted] = useState(false);
  const [mine, setMine] = useState(false);
  const [missing, setMissing] = useState(false);
  const [status, setStatus] = useState<SuggestionStatus>('open');
  const [response, setResponse] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [version, setVersion] = useState(0);
  const mod = isModerator(profile);

  const load = useCallback(async () => {
    const { data } = await supabase.from('suggestions').select(SUGGESTION_SELECT).eq('id', id).maybeSingle();
    if (!data) return setMissing(true);
    const sug = data as unknown as Suggestion;
    setS(sug);
    setStatus(sug.status);
    setResponse(sug.admin_response ?? '');
    const [{ data: v }, { data: a }] = await Promise.all([
      supabase.from('suggestion_votes').select('suggestion_id').eq('suggestion_id', id),
      supabase.from('suggestion_authors').select('suggestion_id').eq('suggestion_id', id),
    ]);
    setVoted(!!v?.length);
    setMine(!!a?.length);
    setVersion((n) => n + 1);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveStatus() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('mod_set_suggestion_status', { p_id: id, p_status: status, p_response: response });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    load();
  }

  async function toggleHidden() {
    const { error } = await supabase.rpc('mod_set_hidden', { p_target_type: 'suggestion', p_target_id: id, p_hidden: !s!.hidden });
    if (error) return setError(friendlyError(error));
    load();
  }

  async function remove() {
    setConfirmDelete(false);
    const { error } = await supabase.rpc('delete_my_suggestion', { p_id: id });
    if (error) return setError(friendlyError(error));
    router.back();
  }

  if (missing) return <Empty title="This suggestion isn't available" body="It may have been deleted or removed by a moderator." />;
  if (!s) return null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingVertical: space(3), paddingBottom: space(16) }}>
      <SuggestionCard key={version} s={s} voted={voted} linkToDetail={false} />
      <View style={{ paddingHorizontal: space(4), gap: space(2) }}>
        <ErrorText>{error}</ErrorText>
        {!mine ? <Button title="Report suggestion" kind="secondary" onPress={() => router.push({ pathname: '/report', params: { type: 'suggestion', id } })} /> : null}
        {mine ? <Button title="Delete my suggestion" kind="secondary" onPress={() => setConfirmDelete(true)} /> : null}
      </View>
      {mod ? (
        <Card style={{ margin: space(4), marginTop: space(6), padding: space(4) }}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text, marginBottom: space(1) }}>Ambassador tools</Text>
          <Text style={[styles.muted, { marginBottom: space(4) }]}>Track this suggestion as you take it to the administration. Students see the status and response.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) }}>
            {(Object.keys(STATUS) as SuggestionStatus[]).map((k) => (
              <Pressable
                key={k}
                onPress={() => setStatus(k)}
                accessibilityRole="radio"
                accessibilityState={{ selected: status === k }}
                style={{ paddingHorizontal: space(3), paddingVertical: space(1.5), borderRadius: 999, borderWidth: 1.5, borderColor: status === k ? STATUS[k].color : colors.border }}>
                <Text style={{ color: status === k ? STATUS[k].color : colors.text, fontSize: 13, fontWeight: '600' }}>{STATUS[k].label}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="What the administration said" value={response} onChangeText={setResponse} multiline maxLength={3000} placeholder="Optional" />
          <Button title="Save status" onPress={saveStatus} loading={busy} />
          <Button title={s.hidden ? 'Unhide suggestion' : 'Hide suggestion'} kind="ghost" onPress={toggleHidden} style={{ marginTop: space(2) }} />
        </Card>
      ) : null}
      <Confirm visible={confirmDelete} title="Delete this suggestion?" body="Its votes are removed too. This can't be undone." confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
    </ScrollView>
  );
}
