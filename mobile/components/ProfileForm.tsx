import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { TERMS_URL } from '@/constants/config';
import { accents, colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { uploadImage } from '@/lib/images';
import { pickAndCrop } from '@/lib/media';
import { LibraryThumb } from '@/components/LibraryThumb';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { Avatar } from './Avatar';
import { Banner } from './Pages';
import { Button, Chip, ErrorText, Field, styles } from './ui';

export function ProfileForm({ mode, onSaved }: { mode: 'onboarding' | 'edit'; onSaved?: () => void }) {
  const { profile, school, refreshProfile, signOut } = useSession();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [year, setYear] = useState(profile?.class_year ? String(profile.class_year) : '');
  const [major, setMajor] = useState(profile?.major ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_path ?? null);
  const [banner, setBanner] = useState<string | null>(profile?.banner_path ?? null);
  const [accent, setAccent] = useState(profile?.accent ?? 'evergreen');
  const [hometown, setHometown] = useState(profile?.hometown ?? '');
  const [pronouns, setPronouns] = useState(profile?.pronouns ?? '');
  const [honorsVis, setHonorsVis] = useState<'school' | 'year'>(profile?.honors_visibility ?? 'school');
  const yearLocked = mode === 'edit' && !!profile?.class_year;
  const [agreed, setAgreed] = useState(mode === 'edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickPhoto(which: 'avatar' | 'banner' = 'avatar') {
    try {
      const c = await pickAndCrop(which);
      if (!c) return;
      setBusy(true);
      const path = await uploadImage('avatars', profile!.school_id, profile!.id, c.uri, 'image/jpeg');
      if (which === 'avatar') setAvatar(path);
      else setBanner(path);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError(null);
    if (name.trim().length < 2) return setError('Enter your name as classmates know you.');
    const h = handle.trim().replace(/^@/, '');
    if (h && !/^[a-z0-9_]{3,20}$/.test(h)) return setError('Handles use 3 to 20 lowercase letters, numbers or underscores.');
    const y = year ? Number(year) : null;
    if (year && (!Number.isInteger(y) || y! < 1990 || y! > 2100)) return setError('Class year should look like 2028.');
    if (mode === 'onboarding' && !agreed) return setError('Agree to the Terms and Community Guidelines to continue.');
    setBusy(true);
    const update: Record<string, unknown> = {
      display_name: name.trim(),
      ...(handle.trim() ? { handle: handle.trim().replace(/^@/, '').toLowerCase() } : {}),
      major: major.trim() || null,
      bio: bio.trim() || null,
      avatar_path: avatar,
      onboarded: true,
    };
    if (!yearLocked) update.class_year = y;
    if (mode === 'edit') {
      Object.assign(update, {
        banner_path: banner,
        accent,
        hometown: hometown.trim() || null,
        pronouns: pronouns.trim() || null,
        honors_visibility: honorsVis,
      });
    }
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
      {mode === 'edit' ? (
        <Pressable accessibilityRole="button" onPress={() => pickPhoto('banner')} accessibilityLabel="Change banner" style={{ marginHorizontal: -space(6), marginTop: -space(6), marginBottom: space(4) }}>
          <Banner path={banner} height={110} color={accents[accent as keyof typeof accents] ?? colors.primary} />
          <Text style={{ position: 'absolute', right: space(3), bottom: space(2), color: '#fff', fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: space(2), paddingVertical: 2, borderRadius: 6 }}>
            {banner ? 'Change banner' : 'Add a banner'}
          </Text>
        </Pressable>
      ) : null}
      {mode === 'onboarding' ? (
        <Text style={[styles.body, { color: colors.muted, marginBottom: space(6) }]}>
          You're verified as a student at {school?.name ?? 'your school'}. Classmates will see this profile.
        </Text>
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => pickPhoto('avatar')} style={{ alignItems: 'center', marginBottom: space(6) }} accessibilityLabel="Change profile photo">
        <Avatar path={avatar} name={name} size={88} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(2) }}>
          <LibraryThumb size={20} />
          <Text style={{ color: colors.primary }}>{avatar ? 'Change photo' : 'Add a photo'}</Text>
        </View>
      </Pressable>
      <Field label="Name" value={name} onChangeText={setName} placeholder="First and last name" maxLength={60} />
      <Field
        label="Handle"
        value={handle}
        onChangeText={(t) => setHandle(t.replace(/[^a-zA-Z0-9_@]/g, '').toLowerCase())}
        placeholder={profile ? 'yourname' : 'Leave blank to make one from your name'}
        hint="Shown as @handle. 3 to 20 letters, numbers or underscores."
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={21}
      />
      <Field
        label="Class year"
        value={year}
        onChangeText={(t) => setYear(t.replace(/\D/g, ''))}
        placeholder="2028"
        keyboardType="number-pad"
        maxLength={4}
        editable={!yearLocked}
        hint={yearLocked ? 'Your class year decides which graduating-class page you see, so you can\'t change it here. If it\'s wrong, message a student ambassador: they have a check mark by their name.' : 'This opens your private graduating-class page. You can set it once.'}
      />
      <Field label="Major" value={major} onChangeText={setMajor} placeholder="Optional" maxLength={80} />
      {mode === 'edit' ? (
        <>
          <Field label="Pronouns" value={pronouns} onChangeText={setPronouns} placeholder="Optional" maxLength={30} />
          <Field label="Hometown" value={hometown} onChangeText={setHometown} placeholder="Optional" maxLength={60} />
        </>
      ) : null}
      <Field label="Bio" value={bio} onChangeText={setBio} placeholder="Optional, up to 300 characters" multiline maxLength={300} />
      {mode === 'edit' ? (
        <>
          <Text style={styles.label}>Profile color</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3), marginBottom: space(5) }}>
            {Object.entries(accents).map(([k, c]) => (
              <Pressable
                key={k}
                accessibilityRole="radio"
                accessibilityLabel={k}
                accessibilityState={{ selected: accent === k }}
                onPress={() => setAccent(k)}
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c, borderWidth: accent === k ? 3 : 0, borderColor: colors.accent }}
              />
            ))}
          </View>
          <Text style={styles.label}>Who sees my awards</Text>
          <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(5) }}>
            <Chip label="Everyone at school" selected={honorsVis === 'school'} onPress={() => setHonorsVis('school')} />
            <Chip label="My class year only" selected={honorsVis === 'year'} onPress={() => setHonorsVis('year')} />
          </View>
        </>
      ) : null}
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
