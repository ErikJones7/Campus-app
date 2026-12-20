import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { Text, TextInput } from '@/components/Text';
import { Button, Chip, ErrorText, Icon, icons, styles } from '@/components/ui';
import { colors, radiusLarge, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { myMemberships } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { postStory } from '@/lib/stories';
import type { Membership, StoryAudience } from '@/lib/types';

// Post a photo story. Students choose Friends or Whole campus. Presidents, captains and
// social media managers can also post as their page, which always goes to the whole campus.
export default function NewStory() {
  const params = useLocalSearchParams<{ audience?: StoryAudience; group?: string }>();
  const { profile, school } = useSession();
  const [photo, setPhoto] = useState<{ uri: string; mimeType?: string | null } | null>(null);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<StoryAudience>(params.audience === 'campus' ? 'campus' : 'friends');
  const [pages, setPages] = useState<Membership[]>([]);
  const [asGroup, setAsGroup] = useState<string | null>(params.group ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    myMemberships(profile.id)
      .then((m) => setPages(m.filter((x) => (x.role === 'leader' || x.role === 'manager') && x.group && x.group.kind !== 'class')))
      .catch(() => {});
  }, [profile]);

  async function pick(camera: boolean) {
    setError(null);
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Allow camera access in Settings to take a photo.');
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [9, 16] };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    setPhoto({ uri: res.assets[0].uri, mimeType: res.assets[0].mimeType });
  }

  async function share() {
    if (!photo || !profile || !school) return setError('Choose a photo first.');
    setBusy(true);
    setError(null);
    try {
      await postStory({ schoolId: school.id, userId: profile.id, uri: photo.uri, mimeType: photo.mimeType, caption, audience, groupId: asGroup });
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const page = pages.find((p) => p.group_id === asGroup)?.group;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(4), paddingBottom: space(10) }} keyboardShouldPersistTaps="handled">
      {photo ? (
        <View style={{ alignItems: 'center' }}>
          <Image source={{ uri: photo.uri }} accessibilityLabel="Your story photo" style={{ width: 220, height: 390, borderRadius: radiusLarge, backgroundColor: colors.surface }} contentFit="cover" />
          <Pressable accessibilityRole="button" onPress={() => setPhoto(null)} style={{ minHeight: 44, justifyContent: 'center', marginTop: space(1) }}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Choose a different photo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <PickTile label="Choose a photo" icon={icons.photo} onPress={() => pick(false)} />
          {Platform.OS !== 'web' ? <PickTile label="Take a photo" icon={icons.camera} onPress={() => pick(true)} /> : null}
        </View>
      )}

      <Text style={[styles.label, { marginTop: space(5) }]}>Caption</Text>
      <TextInput
        value={caption}
        onChangeText={setCaption}
        placeholder="Add a caption (optional)"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Caption"
        maxLength={200}
        style={{ backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: space(3), paddingVertical: space(3), fontSize: 16, color: colors.text }}
      />

      {pages.length ? (
        <>
          <Text style={[styles.label, { marginTop: space(5) }]}>Post as</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <PosterChip selected={!asGroup} label="You" onPress={() => setAsGroup(null)} icon={<Avatar path={profile?.avatar_path} name={profile?.display_name} size={24} />} />
            {pages.map((m) => (
              <PosterChip
                key={m.group_id}
                selected={asGroup === m.group_id}
                label={m.group!.name}
                onPress={() => setAsGroup(m.group_id)}
                icon={<GroupAvatar group={{ kind: m.group!.kind, name: m.group!.name, code: m.group!.code, avatar_path: m.group!.avatar_path }} size={24} round />}
              />
            ))}
          </View>
        </>
      ) : null}

      <Text style={[styles.label, { marginTop: space(5) }]}>Who can see it</Text>
      {asGroup ? (
        <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 21 }}>
          Everyone who can see {page?.kind === 'year' ? 'your class page' : page?.name ?? 'this page'}, on the Campus tab, for 24 hours.
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Chip label="Friends" selected={audience === 'friends'} onPress={() => setAudience('friends')} />
            <Chip label="Whole campus" selected={audience === 'campus'} onPress={() => setAudience('campus')} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: space(2) }}>
            {audience === 'friends' ? 'Only your friends, on their Friends tab.' : `Everyone at ${school?.name ?? 'your school'}, on the Campus tab, and your friends too.`} Stories disappear after 24 hours.
          </Text>
        </>
      )}

      <ErrorText>{error}</ErrorText>
      <Button title="Share story" onPress={share} loading={busy} disabled={!photo} style={{ marginTop: space(5) }} />
    </ScrollView>
  );
}

function PickTile({ label, icon, onPress }: { label: string; icon: typeof icons.photo; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ flex: 1, height: 160, borderRadius: radiusLarge, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: space(2) }}>
      <Icon name={icon} size={28} color={colors.primary} />
      <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function PosterChip({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 44, paddingLeft: 6, paddingRight: space(3), borderRadius: 999, borderWidth: 1.5, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : 'transparent' }}>
      {icon}
      <Text style={{ color: colors.text, fontWeight: selected ? '700' : '500' }}>{label}</Text>
    </Pressable>
  );
}
