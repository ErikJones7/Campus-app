import * as ImagePicker from 'expo-image-picker';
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
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: which === 'avatar' ? [1, 1] : [3, 1], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    try {
      setBusy(true);
      const path = await uploadImage('avatars', profile!.school_id, profile!.id, res.assets[0].uri, res.assets[0].mimeType);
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
          <Text style={{ color: colors.primary, fontWeight: '600' }}>Change page photo</Text>
        </Pressable>
        <Field label="Name" value={name} onChangeText={setName} maxLength={80} />
        {g.kind === 'team' ? <Field label="Sport" value={sport} onChangeText={setSport} maxLength={40} /> : null}
        <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={1000} />
        <Text style={styles.label}>Who can post</Text>
        <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(5) }}>
          <Chip label="All members" selected={posting === 'members'} onPress={() => setPosting('members')} />
          <Chip label={g.kind === 'team' ? 'Captains only' : 'Leaders only'} selected={posting === 'leaders'} onPress={() => setPosting('leaders')} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title="Save" onPress={save} loading={busy} />
      </View>
    </ScrollView>
  );
}
