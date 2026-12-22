import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { styles } from '@/components/ui';
import { APP_NAME, PRIVACY_URL, TERMS_URL } from '@/constants/config';
import { colors, space } from '@/constants/theme';
import { useAppearance } from '@/lib/appearance';
import { useState } from 'react';
import { downloadMyData } from '@/lib/exportData';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';

function Row({ label, value, onPress, danger }: { label: string; value?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} style={({ pressed }) => ({ padding: space(4), minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: pressed ? colors.surface : colors.bg, borderBottomWidth: 1, borderColor: colors.line })}>
      <Text style={{ fontSize: 16, flex: 1, color: danger ? colors.danger : colors.text }}>{label}</Text>
      {value ? <Text style={{ fontSize: 15, color: colors.muted }}>{value}</Text> : null}
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: space(6) }}>
      <Text style={[styles.muted, { paddingHorizontal: space(4), marginBottom: space(2), marginTop: space(4), fontSize: 14, fontWeight: '600', color: colors.text }]}>{title}</Text>
      <View style={{ borderTopWidth: 1, borderColor: colors.line }}>{children}</View>
    </View>
  );
}

export const APPEARANCE_LABEL = { system: 'Match my phone', light: 'Light', dark: 'Dark' } as const;

export default function Settings() {
  const { session, school, signOut, profile, mfaVerified } = useSession();
  const { appearance } = useAppearance();
  const [exporting, setExporting] = useState<string | null>(null);
  async function exportData() {
    setExporting('Preparing…');
    try {
      await downloadMyData();
      setExporting(null);
    } catch (e) {
      setExporting(friendlyError(e));
    }
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: space(16) }}>
      <Section title="Account">
        <Row label="Edit profile" onPress={() => router.push('/settings/edit-profile')} />
        <Row label="Awards and championships" onPress={() => router.push('/settings/honors')} />
        <Row label="Friend requests" onPress={() => router.push('/friends')} />
        <Row label="Notifications" onPress={() => router.push('/settings/notifications')} />
        <Row label="Your marketplace listings" onPress={() => router.push('/market')} />
        <Row label="Blocked people" onPress={() => router.push('/settings/blocked')} />
      </Section>
      <Section title="Security and privacy">
        <Row label="Two-step sign-in" value={mfaVerified ? 'On' : isModerator(profile) ? 'Required' : 'Off'} onPress={() => router.push('/settings/two-step')} />
        <Row label="Signed-in devices" onPress={() => router.push('/settings/devices')} />
        <Row label="Download my data" value={exporting ?? undefined} onPress={exportData} />
      </Section>
      <Section title="Display">
        <Row label="Appearance" value={APPEARANCE_LABEL[appearance]} onPress={() => router.push('/settings/appearance')} />
      </Section>
      <Section title="Help and legal">
        <Row label="Contact us" onPress={() => router.push('/contact')} />
        <Row label="Community Guidelines and Terms" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} />
        <Row label="Privacy Policy" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
      </Section>
      <Section title="Session">
        <Row label="Sign out" onPress={signOut} />
        <Row label="Delete account" danger onPress={() => router.push('/settings/delete-account')} />
      </Section>
      <Text style={[styles.muted, { textAlign: 'center', marginTop: space(8) }]}>
        Signed in as {session?.user.email}
        {'\n'}
        {school?.name} · {APP_NAME}
      </Text>
    </ScrollView>
  );
}
