import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ProfileView } from '@/components/ProfileHeader';
import { Button, Icon, icons, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

// Your own profile, the last tab on the right.
export default function MyProfile() {
  const navigation = useNavigation();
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

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: profile?.display_name ?? 'Profile',
      headerRight: () => (
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: space(2) }} onPress={() => router.push('/settings')}>
          <Icon name={icons.gear} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation, profile?.display_name]);

  if (!profile) return null;
  return (
    <View style={styles.screen}>
      <ProfileView
        p={profile}
        schoolName={school?.name}
        refreshKey={key}
        actions={<Button title="Edit profile" kind="secondary" onPress={() => router.push('/settings/edit-profile')} style={{ minHeight: 36, paddingHorizontal: space(4), borderRadius: 999 }} />}
        notice={
          toVerify ? (
            <Button title={`Verify ${toVerify} teammate award${toVerify === 1 ? '' : 's'}`} kind="accent" onPress={() => router.push('/verify-honors')} style={{ marginTop: space(3), minHeight: 40 }} />
          ) : null
        }
      />
    </View>
  );
}
