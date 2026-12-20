import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Confirm, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { deleteAllMyImages } from '@/lib/images';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function DeleteAccount() {
  const { profile, signOut } = useSession();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function del() {
    setConfirm(false);
    setBusy(true);
    setError(null);
    try {
      await deleteAllMyImages(profile!.school_id, profile!.id);
      const { error } = await supabase.rpc('delete_my_account');
      if (error) throw error;
      await signOut();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(6) }}>
      <Text style={styles.h1}>Delete your account</Text>
      <Text style={[styles.body, { color: colors.muted, marginTop: space(3), marginBottom: space(8), lineHeight: 22 }]}>
        This permanently deletes your profile, posts, comments, photos, likes, votes and suggestions, including anonymous ones. It can't be undone. You can create a new account later with the same school email unless it was banned.
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button title="Delete my account" kind="danger" onPress={() => setConfirm(true)} loading={busy} />
      <Confirm
        visible={confirm}
        title="Delete your account permanently?"
        body="Everything you've posted will be removed right away."
        confirmLabel="Delete forever"
        destructive
        onCancel={() => setConfirm(false)}
        onConfirm={del}
      />
    </ScrollView>
  );
}
