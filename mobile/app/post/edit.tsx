import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Button, Empty, ErrorText, Field, LoadFailed, styles, useDiscardGuard } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadPost } from '@/lib/feed';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';
import { goBack } from '@/lib/nav';

// Fix the words of your own post. Photos stay as they were, and the post is marked Edited.
export default function EditPost() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guard = useDiscardGuard(!!post && body !== post.body);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await loadPost(id);
      const mine = r && r.post.author_id === profile!.id ? r.post : null;
      if (mine) setBody(mine.body);
      setPost(mine);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id, profile]);
  useEffect(() => { load(); }, [load]);

  if (post === undefined) return error ? <LoadFailed message={error} onRetry={load} /> : <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!post) return <View style={styles.screen}><Empty title="You can't edit this post" body="It may have been deleted, or it isn't yours." /></View>;

  const needsWords = !post.image_paths.length && !post.video_path && !post.file_path && !post.event_id && !post.game_id;

  async function save() {
    if (needsWords && !body.trim()) return setError('Write something, or delete the post instead.');
    setBusy(true);
    const { error: e } = await supabase.rpc('edit_post', { p_post: id, p_body: body.trim() });
    setBusy(false);
    if (e) return setError(friendlyError(e));
    guard.leave(goBack);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Edit post' }} />
      <Field label="Post" value={body} onChangeText={(t) => { setBody(t); setError(null); }} multiline maxLength={5000} autoFocus style={{ minHeight: 160 }} hint="People will see that this post was edited." />
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} disabled={body === post.body} />
      {guard.dialog}
    </ScrollView>
  );
}
