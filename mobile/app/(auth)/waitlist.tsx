import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, styles } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, space } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { goBack } from '@/lib/nav';

export default function WaitlistScreen() {
  const { email, school } = useLocalSearchParams<{ email: string; school?: string }>();
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    await supabase.rpc('join_waitlist', { p_email: email });
    setBusy(false);
    setJoined(true);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(6) }}>
      <Text style={styles.h1}>{school ? `${school} isn't open yet` : `${APP_NAME} isn't at your school yet`}</Text>
      <Text style={[styles.body, { color: colors.muted, marginTop: space(3), marginBottom: space(8) }]}>
        {APP_NAME} opens one school at a time. Join the waitlist and your school moves up the list. Only your school's email domain is used to count interest.
      </Text>
      {joined ? (
        <Text style={[styles.body, { color: colors.success, marginBottom: space(6) }]}>You're on the list. The more students from your school who join, the sooner it opens.</Text>
      ) : (
        <Button title="Join the waitlist" onPress={join} loading={busy} />
      )}
      <Button title="Use a different email" kind="ghost" onPress={goBack} style={{ marginTop: space(3) }} />
    </ScrollView>
  );
}
