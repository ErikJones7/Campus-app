import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { TERMS_URL } from '@/constants/config';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { uploadImage } from '@/lib/images';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { Avatar } from './Avatar';
import { Button, ErrorText, Field, styles } from './ui';

export function ProfileForm({ mode, onSaved }: { mode: 'onboarding' | 'edit'; onSaved?: () => void }) {
  const { profile, school, refreshProfile, signOut } = useSession();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [year, setYear] = useState(profile?.class_year ? String(profile.class_year) : '');
  const [major, setMajor] = useState(profile?.major ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_path ?? null);
  const [agreed, setAgreed] = useState(mode === 'edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    try {
      setBusy(true);
      const path = await uploadImage('avatars', profile!.school_id, profile!.id, res.assets[0].uri, res.assets[0].mimeType);
      setAvatar(path);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError(null);
    if (name.trim().length < 2) return setError('Enter your name as classmates know you.');
    const y = year ? Number(year) : null;
    if (year && (!Number.isInteger(y) || y! < 1990 || y! > 2100)) return setError('Class year should look like 2028.');
    if (mode === 'onboarding' && !agreed) return setError('Agree to the Terms and Community Guidelines to continue.');
    setBusy(true);
    const update: Record<string, unknown> = {
      display_name: name.trim(),
      class_year: y,
      major: major.trim() || null,
      bio: bio.trim() || null,
      avatar_path: avatar,
      onboarded: true,
    };
    if (mode === 'onboarding') update.terms_accepted_at = new Date().toISOString();
    const { error } = await supabase.from('profiles').update(update).eq('id', profile!.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refreshProfile();
    onSaved?.();
  }

  if (profile?.banned_at) {
    return (
      <View style={[styles.screen, { padding: space(6) }]}>
        <Text style={styles.h1}>This account is banned</Text>
        <Text style={[styles.body, { color: colors.muted, marginVertical: space(4) }]}>
          It broke the Community Guidelines. If you think this is a mistake, contact us from the Contact page.
        </Text>
        <Link href="/contact" style={{ color: colors.primary, marginBottom: space(6) }}>Contact us</Link>
        <Button title="Sign out" kind="secondary" onPress={signOut} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(6) }} keyboardShouldPersistTaps="handled">
      {mode === 'onboarding' ? (
        <Text style={[styles.body, { color: colors.muted, marginBottom: space(6) }]}>
          You're verified as a student at {school?.name ?? 'your school'}. Classmates will see this profile.
        </Text>
      ) : null}
      <Pressable onPress={pickPhoto} style={{ alignItems: 'center', marginBottom: space(6) }} accessibilityLabel="Change profile photo">
        <Avatar path={avatar} name={name} size={88} />
        <Text style={{ color: colors.primary, marginTop: space(2) }}>{avatar ? 'Change photo' : 'Add a photo'}</Text>
      </Pressable>
      <Field label="Name" value={name} onChangeText={setName} placeholder="First and last name" maxLength={60} />
      <Field label="Class year" value={year} onChangeText={(t) => setYear(t.replace(/\D/g, ''))} placeholder="2028" keyboardType="number-pad" maxLength={4} />
      <Field label="Major" value={major} onChangeText={setMajor} placeholder="Optional" maxLength={80} />
      <Field label="Bio" value={bio} onChangeText={setBio} placeholder="Optional, up to 300 characters" multiline maxLength={300} />
      {mode === 'onboarding' ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          onPress={() => setAgreed(!agreed)}
          style={{ flexDirection: 'row', gap: space(3), marginBottom: space(5), alignItems: 'flex-start' }}>
          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: agreed ? colors.primary : colors.border, backgroundColor: agreed ? colors.primary : colors.card, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
            {agreed ? <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, color: colors.text, lineHeight: 20 }}>
            I agree to the{' '}
            <Link href={TERMS_URL as any} style={{ color: colors.primary }}>Terms and Community Guidelines</Link>. There is no tolerance for harassment,
            threats, hate or other objectionable content, and accounts that post it are removed.
          </Text>
        </Pressable>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={mode === 'onboarding' ? 'Join your school' : 'Save'} onPress={save} loading={busy} />
      {mode === 'onboarding' ? <Button title="Sign out" kind="ghost" onPress={signOut} style={{ marginTop: space(3) }} /> : null}
    </ScrollView>
  );
}
