import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Banner, GroupAvatar } from '@/components/Pages';
import { Button, Chip, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadGroup } from '@/lib/groups';
import { uploadImage } from '@/lib/images';
import { pickAndCrop } from '@/lib/media';
import { LibraryThumb } from '@/components/LibraryThumb';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Group } from '@/lib/types';

export default function EditGroup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [g, setG] = useState<Group | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sport, setSport] = useState('');
  const [posting, setPosting] = useState<'members' | 'leaders'>('members');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadGroup(id).then((x) => {
      if (!x) return;
      setG(x);
      setName(x.name);
      setDescription(x.description);
      setSport(x.sport ?? '');
      setPosting(x.posting);
      setAvatar(x.avatar_path);
      setBanner(x.banner_path);
    });
  }, [id]);

  async function pick(which: 'avatar' | 'banner') {
    try {
      const c = await pickAndCrop(which);
      if (!c) return;
      setBusy(true);
      const path = await uploadImage('avatars', profile!.school_id, profile!.id, c.uri, 'image/jpeg');
      which === 'avatar' ? setAvatar(path) : setBanner(path);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError(null);
    if (name.trim().length < 2) return setError('Enter a name.');
    setBusy(true);
    const { error } = await supabase.rpc('update_group', {
      p_group: id, p_name: name.trim(), p_description: description.trim(), p_posting: posting,
      p_avatar_path: avatar, p_banner_path: banner, p_sport: sport.trim() || null,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  if (!g) return null;
  return (
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Edit page' }} />
      <Pressable accessibilityRole="button" onPress={() => pick('banner')} accessibilityLabel="Change banner">
        <Banner path={banner} height={120} />
        <Text style={{ position: 'absolute', right: space(3), bottom: space(2), color: '#fff', fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: space(2), paddingVertical: 2, borderRadius: 6 }}>Change banner</Text>
      </Pressable>
      <View style={{ padding: space(5) }}>
        <Pressable accessibilityRole="button" onPress={() => pick('avatar')} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(5) }} accessibilityLabel="Change page photo">
          <GroupAvatar group={{ ...g, avatar_path: avatar }} size={64} />
          <LibraryThumb size={20} />
          <Text style={{ color: colors.primary, fontWeight: '600' }}>Change page photo</Text>
        </Pressable>
        <Field label="Name" value={name} onChangeText={setName} maxLength={80} />
        {g.kind === 'team' ? <Field label="Sport" value={sport} onChangeText={setSport} maxLength={40} /> : null}
        <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={1000} />
        <Text style={[styles.hint, { marginBottom: space(5) }]}>Everyone on the roster can post here. Only leaders post announcements, and only social media managers post stories as the page.</Text>
        <ErrorText>{error}</ErrorText>
        <Button title="Save" onPress={save} loading={busy} />
      </View>
    </ScrollView>
  );
}
