import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

// Shown after sign-in when the account has two-step sign-in turned on.
export default function MfaVerify() {
  const { refreshMfa, signOut } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      if (fErr) throw fErr;
      const factor = factors.totp.find((f) => f.status === 'verified');
      if (!factor) throw new Error('No authenticator is set up for this account.');
      const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
      if (vErr) throw vErr;
      await refreshMfa();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5), gap: space(4) }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 16, color: colors.text }}>
          Open your authenticator app and enter the 6-digit code for this account.
        </Text>
        <TextInput
          accessibilityLabel="6-digit code"
          value={code}
          onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          placeholder="123456"
          placeholderTextColor={colors.muted}
          style={[styles.input, { fontSize: 24, letterSpacing: 6, textAlign: 'center' }]}
          autoFocus
          onSubmitEditing={() => code.length === 6 && verify()}
        />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Continue" onPress={verify} loading={busy} disabled={code.length !== 6} />
        <Button title="Sign out" kind="secondary" onPress={signOut} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
