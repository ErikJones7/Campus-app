import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { QrCode } from '@/components/QrCode';
import { Text } from '@/components/Text';
import { Button, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Enrolling = { factorId: string; uri: string; secret: string };

export default function TwoStep() {
  const { profile, refreshMfa, mfaVerified } = useSession();
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const required = isModerator(profile);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.auth.mfa.listFactors();
    setFactorId(data?.totp.find((f) => f.status === 'verified')?.id ?? null);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function start() {
    setBusy(true);
    setError(null);
    try {
      // Clear out any half-finished setup first, so a fresh QR code is shown.
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const f of existing?.all ?? []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: e } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app' });
      if (e) throw e;
      setEnrolling({ factorId: data.id, uri: data.totp.uri, secret: data.totp.secret });
      setCode('');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!enrolling) return;
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrolling.factorId, code: code.trim() });
      if (e) throw e;
      setEnrolling(null);
      await refreshMfa();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    if (!factorId) return;
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase.auth.mfa.unenroll({ factorId });
      if (e) throw e;
      await supabase.auth.refreshSession();
      await refreshMfa();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: space(8) }} color={colors.primary} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5), gap: space(4) }} keyboardShouldPersistTaps="handled">
      {factorId ? (
        <>
          <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>Two-step sign-in is on</Text>
          <Text style={{ fontSize: 15, color: colors.muted }}>
            When you sign in on a new device, you'll enter a code from your authenticator app after your email code.
          </Text>
          {required ? (
            <Text style={{ fontSize: 15, color: colors.muted }}>
              Ambassadors and the owner need it on to use moderation tools.
            </Text>
          ) : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          {mfaVerified ? (
            <Button title="Turn off two-step sign-in" kind="secondary" onPress={turnOff} loading={busy} />
          ) : null}
        </>
      ) : enrolling ? (
        <>
          <Text style={{ fontSize: 16, color: colors.text }}>
            1. Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar) and scan this code.
          </Text>
          <View style={{ alignItems: 'center', padding: space(4), backgroundColor: '#fff', borderRadius: 12 }}>
            <QrCode value={enrolling.uri} size={200} label="Authenticator setup code" />
          </View>
          <Text style={{ fontSize: 14, color: colors.muted }}>Setting up on this phone? Copy the key and paste it into the app instead.</Text>
          <Button
            title={copied ? 'Key copied' : 'Copy setup key'}
            kind="secondary"
            onPress={async () => { await Clipboard.setStringAsync(enrolling.secret); setCopied(true); }}
          />
          <Text style={{ fontSize: 16, color: colors.text }}>2. Enter the 6-digit code the app shows.</Text>
          <TextInput
            accessibilityLabel="6-digit code"
            value={code}
            onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            placeholder="123456"
            placeholderTextColor={colors.muted}
            style={[styles.input, { fontSize: 24, letterSpacing: 6, textAlign: 'center' }]}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Turn on" onPress={confirm} loading={busy} disabled={code.length !== 6} />
        </>
      ) : (
        <>
          <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>Protect your account with a second step</Text>
          <Text style={{ fontSize: 15, color: colors.muted }}>
            After your email code, you'll also enter a code from an authenticator app. Someone who gets into your email still can't get into your account.
          </Text>
          {required ? (
            <Text style={{ fontSize: 15, color: colors.text }}>
              You're an {profile?.role === 'owner' ? 'owner' : 'ambassador'}, so moderation tools stay locked until this is on.
            </Text>
          ) : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Set up two-step sign-in" onPress={start} loading={busy} />
        </>
      )}
    </ScrollView>
  );
}
