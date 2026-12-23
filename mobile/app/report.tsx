import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { ReportTarget } from '@/lib/types';
import { goBack } from '@/lib/nav';

const REASONS = [
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'threat', label: 'Threat of violence or self-harm' },
  { key: 'hate', label: 'Hate speech' },
  { key: 'sexual', label: 'Sexual content' },
  { key: 'spam', label: 'Spam' },
  { key: 'scam', label: 'Scam or fraud' },
  { key: 'impersonation', label: 'Pretending to be someone else' },
  { key: 'staff_account', label: 'This is a school staff account, not a student' },
  { key: 'other', label: 'Something else' },
];

export default function Report() {
  const { type, id } = useLocalSearchParams<{ type: ReportTarget; id: string }>();
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return setError('Choose a reason.');
    setBusy(true);
    const { error } = await supabase.rpc('report_content', { p_target_type: type, p_target_id: id, p_reason: reason, p_details: details.trim() || null });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setDone(true);
  }

  if (done)
    return (
      <View style={[styles.screen, { padding: space(6) }]}>
        <Text style={styles.h1}>Thanks for reporting</Text>
        <Text style={[styles.body, { color: colors.muted, marginVertical: space(4) }]}>
          Student moderators at your school review reports, usually within 24 hours. Content with several reports is hidden right away while it's reviewed. The person you reported isn't told who reported them.
        </Text>
        {reason === 'threat' ? (
          <Text style={[styles.body, { color: colors.danger, marginBottom: space(4) }]}>
            If someone is in immediate danger, call 911 or campus security now. In the US you can call or text 988 for the Suicide and Crisis Lifeline.
          </Text>
        ) : null}
        <Button title="Done" onPress={goBack} />
      </View>
    );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }}>
      <Text style={[styles.body, { marginBottom: space(4) }]}>Why are you reporting this {type}?</Text>
      {REASONS.map((r) => (
        <Pressable
          key={r.key}
          accessibilityRole="radio"
          accessibilityState={{ selected: reason === r.key }}
          onPress={() => setReason(r.key)}
          style={{ padding: space(4), borderRadius: 12, marginBottom: space(2), backgroundColor: colors.card, borderWidth: 1.5, borderColor: reason === r.key ? colors.primary : colors.border }}>
          <Text style={{ color: colors.text, fontSize: 15 }}>{r.label}</Text>
        </Pressable>
      ))}
      <Field label="Anything else? (optional)" value={details} onChangeText={setDetails} multiline maxLength={1000} style={{ marginTop: space(2) }} />
      <ErrorText>{error}</ErrorText>
      <Button title="Submit report" onPress={submit} loading={busy} />
    </ScrollView>
  );
}
