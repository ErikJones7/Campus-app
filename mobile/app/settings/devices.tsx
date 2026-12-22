import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';

type Device = { id: string; created_at: string; last_active: string; user_agent: string | null; current: boolean };

// A readable name from the browser or app's user-agent string.
function deviceName(ua: string | null) {
  if (!ua) return 'Unknown device';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null;
  const app = /Expo|okhttp|CFNetwork|Darwin/.test(ua) ? 'app' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  return [os, app].filter(Boolean).join(', ') || 'Unknown device';
}

export default function Devices() {
  const [items, setItems] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: e } = await supabase.rpc('my_sessions');
    if (e) setError(friendlyError(e));
    else setItems((data as Device[]) ?? []);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function end(id: string) {
    setBusy(id);
    setError(null);
    const { error: e } = await supabase.rpc('end_session', { p_session: id });
    if (e) setError(friendlyError(e));
    setBusy(null);
    load();
  }

  async function endOthers() {
    setBusy('others');
    setError(null);
    const { error: e } = await supabase.auth.signOut({ scope: 'others' });
    if (e) setError(friendlyError(e));
    setBusy(null);
    load();
  }

  const others = items.filter((d) => !d.current).length;

  return (
    <FlatList
      style={styles.screen}
      data={items}
      keyExtractor={(d) => d.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      ListHeaderComponent={
        <View style={{ padding: space(4), gap: space(3) }}>
          <Text style={{ fontSize: 15, color: colors.muted }}>
            These are the phones and browsers signed in to your account. If you don't recognize one, sign it out. It may take up to an hour to stop working.
          </Text>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {others > 0 ? <Button title="Sign out all other devices" kind="secondary" onPress={endOthers} loading={busy === 'others'} /> : null}
        </View>
      }
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: 1, borderColor: colors.line, gap: space(3) }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, color: colors.text }}>{deviceName(item.user_agent)}{item.current ? ' · This device' : ''}</Text>
            <Text style={{ fontSize: 14, color: colors.muted }}>Signed in {timeAgo(item.created_at)} ago · active {timeAgo(item.last_active)} ago</Text>
          </View>
          {item.current ? null : <Button title="Sign out" kind="secondary" onPress={() => end(item.id)} loading={busy === item.id} />}
        </View>
      )}
    />
  );
}
