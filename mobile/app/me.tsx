import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Feed } from '@/components/Feed';
import { ProfileHeader } from '@/components/ProfileHeader';
import { Button, Icon, icons, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function Me() {
  const { profile, school, refreshProfile } = useSession();
  const [toVerify, setToVerify] = useState(0);
  const [key, setKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      refreshProfile();
      setKey((k) => k + 1);
      supabase.rpc('honors_to_verify').then(({ data }) => setToVerify((data ?? []).length));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!profile) return null;
  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Profile',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Settings" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }} onPress={() => router.push('/settings')}>
              <Icon name={icons.gear} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <Feed
        authorId={profile.id}
        showGroup
        emptyTitle="You haven't posted yet"
        header={
          <ProfileHeader p={profile} schoolName={school?.name} refreshKey={key}>
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
              <Button title="Edit profile" kind="secondary" onPress={() => router.push('/settings/edit-profile')} style={{ flex: 1 }} />
              <Button title="Awards" kind="secondary" onPress={() => router.push('/settings/honors')} style={{ flex: 1 }} />
            </View>
            {toVerify ? (
              <Button title={`Verify ${toVerify} teammate award${toVerify === 1 ? '' : 's'}`} onPress={() => router.push('/verify-honors')} style={{ marginTop: space(2) }} />
            ) : null}
            {isModerator(profile) ? <Button title="Moderation" kind="ghost" onPress={() => router.push('/moderation')} style={{ marginTop: space(1) }} /> : null}
          </ProfileHeader>
        }
      />
    </View>
  );
}
