import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, styles } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, space, T } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

// All a banned student can open: what happened, why, and how to appeal.
export default function Banned() {
  const { signOut, retry } = useSession();
  const [ban, setBan] = useState<{ banned_at: string; reason: string | null } | null>(null);
  useEffect(() => {
    supabase.rpc('my_ban').then(({ data }) => setBan((Array.isArray(data) ? data[0] : data) ?? null));
  }, []);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: space(6), gap: space(3) }}>
      <Text accessibilityRole="header" style={T.title}>Your account is banned</Text>
      <Text style={T.body}>
        You can&apos;t use {APP_NAME} while the ban is in place, and your posts are hidden from other students.
      </Text>
      {ban?.reason ? (
        <Text style={T.body}><Text style={{ fontWeight: '700' }}>Reason: </Text>{ban.reason}</Text>
      ) : null}
      {ban?.banned_at ? <Text style={{ color: colors.muted }}>Since {new Date(ban.banned_at).toLocaleDateString()}</Text> : null}
      <Text style={T.body}>If you think this is a mistake, write to us and say why. If the ban is lifted, your posts come back.</Text>
      <Button title="Appeal this ban" onPress={() => router.push('/contact')} style={{ marginTop: space(4) }} />
      <Button title="Check again" kind="secondary" onPress={retry} />
      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </ScrollView>
  );
}
