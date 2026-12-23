import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { goBack } from '@/lib/nav';

export default function MemberTitle() {
  const p = useLocalSearchParams<{ group: string; user: string; role: string; title: string }>();
  const [title, setTitle] = useState(p.title ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc('set_member', { p_group: p.group, p_user: p.user, p_role: p.role, p_title: title.trim() || null });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }}>
      <Stack.Screen options={{ title: 'Title' }} />
      <Field label="Title shown on the page" value={title} onChangeText={setTitle} placeholder="Treasurer, Goalkeeper, #12…" maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
    </ScrollView>
  );
}
