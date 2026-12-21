import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text, TextInput } from '@/components/Text';
import { Button, Icon, icons, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Result =
  | { result: 'ok'; name: string; class_year: number | null; avatar_path: string | null }
  | { result: 'already_used'; name: string; at: string }
  | { result: 'canceled'; name: string }
  | { result: 'not_found' }
  | { result: 'error'; message: string };

// Door check-in for organizers: point the camera at a ticket's QR code, or type the code.
export default function ScanTickets() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [perm, requestPerm] = useCameraPermissions();
  const [last, setLast] = useState<Result | null>(null);
  const [manual, setManual] = useState('');
  const [stats, setStats] = useState<{ tickets: number; checked_in: number } | null>(null);
  const busy = useRef(false);
  const lastCode = useRef<{ code: string; at: number } | null>(null);

  const refreshStats = useCallback(async () => {
    const { data } = await supabase.rpc('event_checkin_stats', { p_event: id });
    if (data) setStats(data as { tickets: number; checked_in: number });
  }, [id]);
  useEffect(() => { refreshStats(); }, [refreshStats]);

  async function check(code: string) {
    const c = code.replace(/\s+/g, '').toLowerCase();
    if (!c || busy.current) return;
    // The camera reports the same code many times a second; ignore repeats for 3 seconds.
    if (lastCode.current && lastCode.current.code === c && Date.now() - lastCode.current.at < 3000) return;
    lastCode.current = { code: c, at: Date.now() };
    busy.current = true;
    const { data, error } = await supabase.rpc('check_in_ticket', { p_event: id, p_code: c });
    busy.current = false;
    const r: Result = error ? { result: 'error', message: friendlyError(error) } : (data as Result);
    setLast(r);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(r.result === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
    refreshStats();
  }

  const tone = !last ? null : last.result === 'ok' ? colors.success : last.result === 'already_used' ? colors.warning : colors.danger;
  const message = !last
    ? null
    : last.result === 'ok'
      ? `Checked in: ${last.name}${last.class_year ? ` ('${String(last.class_year).slice(2)})` : ''}`
      : last.result === 'already_used'
        ? `Already used by ${last.name} at ${new Date(last.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
        : last.result === 'canceled'
          ? `${last.name} canceled this ticket`
          : last.result === 'not_found'
            ? 'Not a ticket for this event'
            : last.message;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Scan tickets' }} />
      <View style={{ flex: 1, margin: space(4), borderRadius: radius + 8, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
        {perm?.granted ? (
          <CameraView
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => check(data)}
          />
        ) : (
          <View style={{ alignItems: 'center', gap: space(3), padding: space(6) }}>
            <Icon name={icons.qr} size={40} color="#fff" />
            <Text style={{ color: '#fff', textAlign: 'center', fontSize: 15 }}>Allow the camera to scan ticket QR codes. You can also type a code below.</Text>
            <Button title="Allow camera" onPress={requestPerm} />
          </View>
        )}
        {perm?.granted ? <View pointerEvents="none" style={{ width: 220, height: 220, borderRadius: 24, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' }} /> : null}
      </View>

      {last ? (
        <View accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), marginHorizontal: space(4), padding: space(4), borderRadius: radius + 4, backgroundColor: tone! }}>
          {last.result === 'ok' ? <Avatar path={last.avatar_path} name={last.name} size={40} /> : <Icon name={last.result === 'already_used' ? icons.close : icons.flag} color="#fff" />}
          <Text style={{ flex: 1, color: '#fff', fontSize: 17, fontWeight: '700' }}>{message}</Text>
        </View>
      ) : null}

      <View style={{ padding: space(4), gap: space(3) }}>
        {stats ? <Text style={{ color: colors.muted, fontSize: 15, textAlign: 'center' }}>{stats.checked_in} of {stats.tickets} checked in</Text> : null}
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <TextInput
            value={manual}
            onChangeText={setManual}
            placeholder="Or type the ticket code"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Ticket code"
            style={[styles.input, { flex: 1 }]}
          />
          <Button title="Check" kind="secondary" onPress={() => { check(manual); setManual(''); }} disabled={!manual.trim()} />
        </View>
      </View>
    </View>
  );
}
