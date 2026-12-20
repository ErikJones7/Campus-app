import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Chip, ErrorText, Field, Icon, icons, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { uploadImage } from '@/lib/images';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { PostKind } from '@/lib/types';

type Picked = { uri: string; mimeType?: string | null };

export default function Compose() {
  const { profile, school } = useSession();
  const params = useLocalSearchParams<{ groupId?: string; groupName?: string; groupKind?: string; leader?: string }>();
  const kinds: { key: PostKind; label: string }[] = [{ key: 'post', label: 'Post' }];
  if (params.groupKind === 'class' || params.groupKind === 'year') kinds.push({ key: 'question', label: 'Question' }, { key: 'note', label: 'Notes' });
  if (params.groupId && params.leader) kinds.push({ key: 'announcement', label: 'Announcement' });
  const [kind, setKind] = useState<PostKind>('post');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 4 - images.length, quality: 0.7 });
    if (res.canceled) return;
    setImages((cur) => [...cur, ...res.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType }))].slice(0, 4));
  }

  async function post() {
    setError(null);
    if (!body.trim() && !images.length) return setError('Write something or add a photo.');
    setBusy(true);
    try {
      const paths: string[] = [];
      for (const img of images) paths.push(await uploadImage('post-images', profile!.school_id, profile!.id, img.uri, img.mimeType));
      const { error } = await supabase.from('posts').insert({ body: body.trim(), image_paths: paths, group_id: params.groupId ?? null, kind });
      if (error) {
        if (paths.length) await supabase.storage.from('post-images').remove(paths);
        throw error;
      }
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      {params.groupName ? <Stack.Screen options={{ title: `Post to ${params.groupName}` }} /> : null}
      <Text style={[styles.muted, { marginBottom: space(3) }]}>
        {params.groupName
          ? params.groupKind === 'year'
            ? `Posting to ${params.groupName}. Only your class year can see it.`
            : `Posting to ${params.groupName}. Students at your school can see it.`
          : `Posting to ${school?.name}. Only students at your school will see it.`}
      </Text>
      {kinds.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(3) }}>
          {kinds.map((k) => (
            <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </View>
      ) : null}
      <Field value={body} onChangeText={setBody} placeholder={kind === 'question' ? 'Do we have a test tomorrow?' : kind === 'note' ? 'Share notes. Add photos of your notes below.' : params.groupName ? 'Write something' : "What's happening on campus?"} multiline maxLength={5000} autoFocus style={{ minHeight: 140 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) }}>
        {images.map((img, i) => (
          <View key={img.uri}>
            <Image source={{ uri: img.uri }} style={{ width: 80, height: 80, borderRadius: 8 }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => setImages(images.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, padding: 2 }}>
              <Icon name={icons.close} size={14} color="#fff" />
            </Pressable>
          </View>
        ))}
        {images.length < 4 ? (
          <Pressable accessibilityRole="button" onPress={pick} accessibilityLabel="Add photos" style={{ width: 80, height: 80, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.photo} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title="Post" onPress={post} loading={busy} />
    </ScrollView>
  );
}
