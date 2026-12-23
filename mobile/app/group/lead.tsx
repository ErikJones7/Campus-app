import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { goBack } from '@/lib/nav';

// A student asks to run a club or team page, or says they're their class president; an ambassador approves.
export default function RequestLead() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind: string }>();
  const [title, setTitle] = useState(kind === 'team' ? 'Captain' : kind === 'year' ? 'Class President' : 'President');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    const { error } = await supabase.rpc('request_leadership', { p_group: id, p_title: title.trim(), p_note: note.trim() });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setDone(true);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: kind === 'team' ? 'Captain request' : kind === 'year' ? 'Class president' : 'Leader request' }} />
      {done ? (
        <>
          <Text style={styles.h1}>Request sent</Text>
          <Text style={[styles.body, { color: colors.muted, marginVertical: space(4) }]}>An ambassador at your school will confirm it, usually within a day.</Text>
          <Button title="Done" onPress={goBack} />
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: colors.muted, marginBottom: space(5) }]}>
            {kind === 'year'
              ? 'The class president runs the class page: official class stories and announcements, and naming class social media managers.'
              : `${kind === 'team' ? 'Captains' : 'Club leaders'} post official stories and announcements, edit the page, name social media managers${kind === 'team' ? ', and post the schedule and scores' : ', and run the club schedule'}.`}{' '}
            An ambassador checks each request.
          </Text>
          <Field label="Your role" value={title} onChangeText={setTitle} maxLength={40} />
          <Field label="Anything the ambassador should know" value={note} onChangeText={setNote} placeholder="Optional" multiline maxLength={300} />
          <ErrorText>{error}</ErrorText>
          <Button title="Send request" onPress={send} loading={busy} />
        </>
      )}
    </ScrollView>
  );
}
