import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export default function EmailScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function next() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!clean.includes('@')) return setError('Enter your school email address.');
    if (clean.split('@')[0].includes('+')) return setError('Use your school email without a "+" tag.');
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('check_signup_email', { p_email: clean });
      if (error) throw error;
      const res = data as { ok: boolean; reason?: string; school?: string; student_domain?: string; existing?: boolean };
      if (!res.ok) {
        if (res.reason === 'unknown_school' || res.reason === 'not_live') {
          router.push({ pathname: '/(auth)/waitlist', params: { email: clean, school: res.school ?? '' } });
          return;
        }
        if (res.reason === 'not_student_domain') return setError(`${res.school} students sign up with an @${res.student_domain} address.`);
        if (res.reason === 'banned') return setError('This email can\'t be used to join.');
        return setError('That doesn\'t look like a valid email address.');
      }
      router.push({ pathname: '/(auth)/code', params: { email: clean, school: res.school ?? '', existing: res.existing ? '1' : '0' } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: space(6), paddingTop: space(16), flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 36, lineHeight: 42, fontWeight: '700', color: colors.primary }}>{APP_NAME}</Text>
          <Text style={[styles.body, { marginTop: space(2), marginBottom: space(10), color: colors.muted }]}>
            Your school's own social network. Only students from your school can see what you post.
          </Text>
          <Field
            label="School email"
            placeholder="you@yourschool.edu"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={next}
            returnKeyType="next"
            hint="We'll send a 6-digit code to prove you're a student there. Your school email decides which school you join."
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Continue" onPress={next} loading={busy} />
          <View style={{ flex: 1 }} />
          <Text style={[styles.muted, { textAlign: 'center', marginTop: space(10) }]}>
            Run by students. Not affiliated with any school, and school staff have no access.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
