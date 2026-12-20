import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function NewSuggestion() {
  const { school } = useSession();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [anon, setAnon] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anonAllowed = school?.anonymous_suggestions ?? true;

  async function submit() {
    setError(null);
    if (title.trim().length < 3) return setError('Give your suggestion a short title.');
    setBusy(true);
    const { error } = await supabase.rpc('create_suggestion', { p_title: title.trim(), p_body: body.trim(), p_anonymous: anon });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Field label="Suggestion" value={title} onChangeText={setTitle} placeholder="e.g. Keep the library open 24/7 during finals…" maxLength={140} />
      <Field label="Details (optional)" value={body} onChangeText={setBody} placeholder="Why does it matter? What would fix it?" multiline maxLength={3000} />
      {anonAllowed ? (
        <View style={{ backgroundColor: colors.card, borderRadius: 12, padding: space(4), marginBottom: space(5), borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>Post anonymously</Text>
            <Switch value={anon} onValueChange={setAnon} accessibilityLabel="Post anonymously" />
          </View>
          <Text style={[styles.muted, { marginTop: space(2), lineHeight: 18 }]}>
            Other students, including ambassadors, won't see your name. Your account is still linked privately so abuse can be stopped, and anonymous posts follow the same rules. Limit 3 a day.
          </Text>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Post suggestion" onPress={submit} loading={busy} />
    </ScrollView>
  );
}
