import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { GroupRow } from '@/components/Pages';
import { Button, ErrorText, Field, SectionTitle, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_LABEL, listGroups } from '@/lib/groups';
import { supabase } from '@/lib/supabase';
import type { Group } from '@/lib/types';

export default function NewGroup() {
  const params = useLocalSearchParams<{ kind: 'class' | 'club' | 'team'; name?: string }>();
  const kind = params.kind ?? 'club';
  const label = KIND_LABEL[kind];
  const [name, setName] = useState(params.name ?? '');
  const [code, setCode] = useState('');
  const [sport, setSport] = useState('');
  const [description, setDescription] = useState('');
  const [similar, setSimilar] = useState<Group[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A message about a field goes away once something changes.
  useEffect(() => setError(null), [name, code, sport, description]);

  // Show existing pages with a similar name, so students join instead of making duplicates.
  useEffect(() => {
    // Match on the most distinctive word, so "Film Club" finds "Film Society".
    const words = (code || name).trim().split(/\s+/).filter((w) => w.length >= 3 && !/^(club|team|the|and|society|intro|introduction)$/i.test(w));
    const term = code.trim() || words.sort((a, b) => b.length - a.length)[0] || '';
    if (term.length < 3) return setSimilar([]);
    const t = setTimeout(() => listGroups(kind, term).then((g) => setSimilar(g.slice(0, 5))).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [name, code, kind]);

  async function create() {
    setError(null);
    if (name.trim().length < 2) return setError(`Enter the ${label.one.toLowerCase()}'s name.`);
    if (kind === 'class' && !code.trim()) return setError('Enter the course code, like BIO 101.');
    setBusy(true);
    const { data, error } = await supabase.rpc('create_group', {
      p_kind: kind,
      p_name: name.trim(),
      p_code: kind === 'class' ? code.trim().toUpperCase() : null,
      p_sport: kind === 'team' ? sport.trim() || null : null,
      p_description: description.trim(),
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.replace(`/group/${data}`);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: `Add a ${label.one.toLowerCase()}` }} />
      <Text style={[styles.muted, { marginBottom: space(4), fontSize: 14 }]}>
        {kind === 'class'
          ? 'Anyone at your school can join and post questions and notes.'
          : `You'll be the first ${kind === 'team' ? 'captain' : 'leader'} and can add others. An ambassador will check it and add the verified mark.`}
      </Text>
      {kind === 'class' ? <Field label="Course code" value={code} onChangeText={setCode} placeholder="BIO 101" autoCapitalize="characters" maxLength={20} /> : null}
      <Field label="Name" value={name} onChangeText={setName} placeholder={kind === 'class' ? 'Introduction to Biology' : kind === 'team' ? "Women's Lacrosse" : 'Climbing Club'} maxLength={80} />
      {kind === 'team' ? <Field label="Sport" value={sport} onChangeText={setSport} placeholder="Lacrosse" maxLength={40} /> : null}
      <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" multiline maxLength={1000} />
      {similar.length ? (
        <View style={{ marginBottom: space(4), marginHorizontal: -space(5) }}>
          <SectionTitle>Already on the app</SectionTitle>
          <View style={{ backgroundColor: colors.card }}>
            {similar.map((g) => (
              <GroupRow key={g.id} group={g} />
            ))}
          </View>
          <Text style={[styles.muted, { paddingHorizontal: space(5), marginTop: space(2) }]}>If one of these is yours, open it and join instead.</Text>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={`Create ${label.one.toLowerCase()} page`} onPress={create} loading={busy} />
    </ScrollView>
  );
}
