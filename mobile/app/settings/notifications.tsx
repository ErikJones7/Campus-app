import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Chip, ErrorText, styles, Toggle } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { KIND_SETTINGS, MOD_KIND_SETTINGS, loadSettings, saveSettings, type NotificationSettings } from '@/lib/notifications';
import { pushSupported, registerForPush } from '@/lib/push';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { NotificationKind } from '@/lib/types';

const QUIET = [
  { label: 'Off', start: null, end: null },
  { label: '10 PM to 7 AM', start: '22:00', end: '07:00' },
  { label: '11 PM to 8 AM', start: '23:00', end: '08:00' },
  { label: 'Midnight to 9 AM', start: '00:00', end: '09:00' },
] as const;

// Choose which notifications you get, quiet hours for phone alerts, and read receipts.
export default function NotificationSettingsScreen() {
  const { profile, refreshProfile } = useSession();
  const [s, setS] = useState<NotificationSettings | null>(null);
  const [push, setPush] = useState<'on' | 'denied' | 'unsupported' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadSettings(profile!.id).then(setS);
    registerForPush(false).then(setPush).catch(() => setPush('unsupported'));
  }, [profile]);

  async function update(next: NotificationSettings) {
    setS(next);
    try {
      await saveSettings(profile!.id, next);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }
  function toggleKind(k: NotificationKind, on: boolean) {
    if (!s) return;
    update({ ...s, off_kinds: on ? s.off_kinds.filter((x) => x !== k) : [...s.off_kinds, k] });
  }
  async function setReceipts(on: boolean) {
    const { error: e } = await supabase.from('profiles').update({ read_receipts: on }).eq('id', profile!.id);
    if (e) return setError(friendlyError(e));
    refreshProfile();
  }
  async function turnOnPush() {
    const r = await registerForPush(true);
    setPush(r);
    if (r === 'denied') Linking.openSettings();
  }

  if (!s) return <View style={styles.screen} />;
  const quiet = QUIET.find((q) => (q.start ?? null) === (s.quiet_start?.slice(0, 5) ?? null)) ?? QUIET[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: space(12) }}>
      <Stack.Screen options={{ title: 'Notifications' }} />
      <Section title="Phone notifications">
        {push === 'unsupported' || !pushSupported() ? (
          <Text style={{ color: colors.muted, fontSize: 14, paddingHorizontal: space(4) }}>
            {Platform.OS === 'web'
              ? 'Phone notifications work in the iPhone and Android app. You can still see everything under the bell.'
              : 'Phone notifications need the full app build. You can still see everything under the bell.'}
          </Text>
        ) : push === 'on' ? (
          <SwitchRow label="Send to this phone" hint="Turn off to only see them under the bell" value={s.push_enabled} onChange={(v) => update({ ...s, push_enabled: v })} />
        ) : (
          <View style={{ paddingHorizontal: space(4), gap: space(2) }}>
            <Text style={{ color: colors.text, fontSize: 15 }}>Notifications are off for this app in your phone's settings.</Text>
            <Button title={push === 'denied' ? 'Open phone settings' : 'Turn on notifications'} onPress={turnOnPush} />
          </View>
        )}
      </Section>

      <Section title="Quiet hours" hint="No phone alerts during these hours. They still show under the bell.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), paddingHorizontal: space(4) }}>
          {QUIET.map((q) => (
            <Chip key={q.label} label={q.label} selected={quiet.label === q.label} onPress={() => update({ ...s, quiet_start: q.start, quiet_end: q.end })} />
          ))}
        </View>
      </Section>

      <Section title="What to notify me about">
        {[...KIND_SETTINGS, ...(isModerator(profile) ? MOD_KIND_SETTINGS : [])].map((k) => (
          <SwitchRow key={k.key} label={k.label} hint={k.hint} value={!s.off_kinds.includes(k.key)} onChange={(v) => toggleKind(k.key, v)} />
        ))}
      </Section>

      <Section title="Messages">
        <SwitchRow
          label="Read receipts"
          hint="Let people see when you've read their direct messages. If you turn this off, you won't see theirs either."
          value={profile?.read_receipts ?? true}
          onChange={setReceipts}
        />
      </Section>
      <ErrorText inset>{error}</ErrorText>
    </ScrollView>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingTop: space(5) }}>
      <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '700', color: colors.text, paddingHorizontal: space(4), paddingBottom: hint ? space(1) : space(2) }}>{title}</Text>
      {hint ? <Text style={{ fontSize: 14, color: colors.muted, paddingHorizontal: space(4), paddingBottom: space(3) }}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2), minHeight: 56 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, color: colors.text }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 13, color: colors.muted }}>{hint}</Text> : null}
      </View>
      <Toggle value={value} onValueChange={onChange} label={label} />
    </View>
  );
}
