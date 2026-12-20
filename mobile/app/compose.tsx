import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { Avatar } from '@/components/Avatar';
import { Button, Chip, ErrorText, Icon, icons, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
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

  const placeholder =
    kind === 'question' ? 'Do we have a test tomorrow?' : kind === 'note' ? 'Share notes. Add photos of your notes below.' : params.groupName ? 'Write something…' : 'What’s happening?';
  const audience = params.groupName
    ? params.groupKind === 'year'
      ? `${params.groupName} · only your class year`
      : params.groupName
    : `${school?.short_name || school?.name || 'Your school'} · everyone at your school`;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={60}>
      <Stack.Screen
        options={{
          title: params.groupName ? `Post to ${params.groupName}` : 'New post',
          headerRight: () => (
            <Button title="Post" onPress={post} loading={busy} disabled={!body.trim() && !images.length} style={{ minHeight: 36, paddingHorizontal: space(5), borderRadius: 999 }} />
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space(4) }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <Avatar path={profile?.avatar_path} name={profile?.display_name} size={40} />
          <View style={{ flex: 1 }}>
            <View style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: space(3), paddingVertical: space(1), marginBottom: space(2) }}>
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>{audience}</Text>
            </View>
            {kinds.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) }}>
                {kinds.map((k) => (
                  <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
                ))}
              </View>
            ) : null}
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={placeholder}
              placeholderTextColor={colors.muted}
              accessibilityLabel="Post text"
              multiline
              maxLength={5000}
              autoFocus
              style={{ fontSize: 19, lineHeight: 26, color: colors.text, minHeight: 120, textAlignVertical: 'top', paddingTop: 0 , outlineWidth: 0 }}
            />
            {images.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) }}>
                {images.map((img, i) => (
                  <View key={img.uri}>
                    <Image source={{ uri: img.uri }} accessibilityLabel={`Selected photo ${i + 1}`} style={{ width: 96, height: 96, borderRadius: radius }} />
                    <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => setImages(images.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={icons.close} size={14} color="#fff" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            <ErrorText>{error}</ErrorText>
          </View>
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(3), paddingVertical: space(1), borderTopWidth: 1, borderTopColor: colors.line }}>
        <Pressable accessibilityRole="button" onPress={pick} disabled={images.length >= 4} accessibilityLabel={images.length >= 4 ? 'Photo limit reached' : 'Add photos'} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: images.length >= 4 ? 0.4 : 1 }}>
          <Icon name={icons.photo} color={colors.primary} />
        </Pressable>
        <Text style={{ color: body.length > 4800 ? colors.warning : colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>{body.length ? `${body.length} / 5000` : ''}</Text>
      </View>
    </KeyboardAvoidingView>
  );
}
