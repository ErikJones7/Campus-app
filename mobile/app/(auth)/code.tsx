import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export default function CodeScreen() {
  const { email, school } = useLocalSearchParams<{ email: string; school: string }>();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  async function send() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) {
      // An email code was sent very recently: the earlier code still works, so don't show this as a failure.
      if (/rate limit|over_email_send_rate_limit|security purposes/i.test(error.message)) { setSent(true); setCooldown(60); return; }
      return setError(friendlyError(error));
    }
    setSent(true);
    setCooldown(60);
  }

  useEffect(() => {
    if (!usePassword) send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function verify() {
    setError(null);
    setBusy(true);
    const { error } = usePassword
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(usePassword ? 'Wrong email or password.' : 'That email code is wrong or has expired. Use the newest code from your email. If you use an authenticator app, you\'ll enter that code on the next screen.');
    // On success the session changes and the app moves on by itself.
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(6) }} keyboardShouldPersistTaps="handled">
      <Text style={styles.h1}>{usePassword ? 'Enter your password' : 'Check your school inbox'}</Text>
      <Text style={[styles.body, { color: colors.muted, marginTop: space(2), marginBottom: space(8) }]}>
        {usePassword
          ? `Signing in as ${email}.`
          : `We sent a 6-digit code to ${email}${school ? ` to confirm you're at ${school}` : ''}. It expires in 1 hour. This is the code from your email, not your authenticator app.`}
      </Text>
      {usePassword ? (
        <Field label="Password" secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={verify} autoCapitalize="none" />
      ) : (
        <Field
          label="Code"
          placeholder="123456"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
          onSubmitEditing={verify}
          style={{ fontSize: 24, letterSpacing: 8 }}
        />
      )}
      <ErrorText>{error}</ErrorText>
      <Button title={usePassword ? 'Sign in' : 'Verify'} onPress={verify} loading={busy} disabled={usePassword ? !password : code.length < 6} />
      {!usePassword ? (
        <Button
          title={cooldown > 0 ? `Resend code in ${cooldown}s` : sent ? 'Resend code' : 'Send code'}
          kind="ghost"
          onPress={send}
          disabled={cooldown > 0}
          style={{ marginTop: space(3) }}
        />
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => { setError(null); setUsePassword(!usePassword); }} style={{ marginTop: space(8), minHeight: 44, justifyContent: 'center' }}>
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          {usePassword ? 'Use an email code instead' : 'Have a test account? Use a password instead'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}
