import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Banner, GroupAvatar } from '@/components/Pages';
import { Button, Empty, ErrorText, Field, LoadFailed, styles, useDiscardGuard } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadGroup, loadMembers } from '@/lib/groups';
import { uploadImage } from '@/lib/images';
import { pickAndCrop } from '@/lib/media';
import { LibraryThumb } from '@/components/LibraryThumb';
import { isModerator, useSession } from '@/lib/session';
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

  const [state, setState] = useState<'loading' | 'failed' | 'denied' | 'ready'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    try {
      const [x, members] = await Promise.all([loadGroup(id), loadMembers(id)]);
      const mine = members.find((m) => m.user_id === profile?.id);
      if (!x || !(isModerator(profile) || mine?.role === 'leader' || mine?.role === 'manager')) return setState('denied');
      setG(x);
      setName(x.name);
      setDescription(x.description);
      setSport(x.sport ?? '');
      setPosting(x.posting);
      setAvatar(x.avatar_path);
      setBanner(x.banner_path);
      setState('ready');
    } catch {
      setState('failed');
    }
  }, [id, profile]);
  // Only when the page itself changes, so a refreshed account never overwrites what's being typed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  const dirty = !!g && (name !== g.name || description !== g.description || sport !== (g.sport ?? '') || avatar !== g.avatar_path || banner !== g.banner_path);
  const guard = useDiscardGuard(dirty, "Your changes to this page won't be saved.");

  async function pick(which: 'avatar' | 'banner') {
    try {
      const c = await pickAndCrop(which === 'avatar' ? 'pagePhoto' : 'banner');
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
    guard.leave(() => router.back());
  }

  if (state === 'failed') return <LoadFailed onRetry={load} />;
  if (state === 'denied') return <Empty title="You can't edit this page" body="Only the people running a page can change it." action={{ label: 'Go back', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) }} />;
  if (state === 'loading' || !g) return <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;
  const isYear = g.kind === 'year';
  return (
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Edit page' }} />
      {guard.dialog}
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
        {avatar || banner ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: -space(3), marginBottom: space(4) }}>
            {avatar ? <Button title="Remove photo" kind="secondary" onPress={() => setAvatar(null)} style={{ minHeight: 44 }} /> : null}
            {banner ? <Button title="Remove banner" kind="secondary" onPress={() => setBanner(null)} style={{ minHeight: 44 }} /> : null}
          </View>
        ) : null}
        {isYear ? null : <Field label="Name" value={name} onChangeText={(v) => { setName(v); setError(null); }} maxLength={80} />}
        {g.kind === 'team' ? <Field label="Sport" value={sport} onChangeText={setSport} maxLength={40} /> : null}
        <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={1000} />
        <Text style={[styles.hint, { marginBottom: space(5) }]}>
          {isYear ? 'Everyone in this class year can post here.' : g.kind === 'class' ? 'Everyone in this class can post here.' : g.kind === 'team' ? 'Everyone on the roster can post here.' : 'Every member can post here.'}
          {g.kind === 'class' ? '' : ' Leaders and social media managers can also post announcements and stories as the page.'}
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title="Save" onPress={save} loading={busy} />
      </View>
    </ScrollView>
  );
}
