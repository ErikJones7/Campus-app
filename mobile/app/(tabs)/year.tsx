import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GroupPage } from '@/components/GroupPage';
import { Button, Empty, LoadFailed, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

// The graduating-class page: private to students with the same class year.
export default function Year() {
  const { profile } = useSession();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('my_year_group');
    setError(e ? friendlyError(e) : null);
    if (!e) setGroupId((data as string) ?? null);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!profile?.class_year) {
        setLoading(false);
        return;
      }
      load();
    }, [profile?.class_year, load]),
  );

  if (loading) return <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;
  if (error && !groupId) return <View style={styles.screen}><LoadFailed message={error} onRetry={load} /></View>;
  if (!profile?.class_year || !groupId)
    return (
      <View style={[styles.screen, { padding: space(6) }]}>
        <Empty title="Add your class year" body="Your graduating class gets its own private page. Only students with the same class year can see it." />
        <Button title="Add class year" onPress={() => router.push('/settings/edit-profile')} />
      </View>
    );
  return <GroupPage groupId={groupId} />;
}
