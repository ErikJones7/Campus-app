import { router, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Feed } from '@/components/Feed';
import { ProfileHeader } from '@/components/ProfileHeader';
import { Button, Icon, icons, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useSession } from '@/lib/session';

export default function Me() {
  const { profile, school } = useSession();
  const nav = useNavigation();
  useLayoutEffect(() => {
    nav.setOptions({
      headerRight: () => (
        <Pressable accessibilityLabel="Settings" hitSlop={12} onPress={() => router.push('/settings')} style={{ marginRight: space(4) }}>
          <Icon name={icons.gear} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [nav]);
  if (!profile) return null;
  return (
    <View style={styles.screen}>
      <Feed
        authorId={profile.id}
        emptyTitle="You haven't posted yet"
        header={
          <View>
            <ProfileHeader p={profile} schoolName={school?.name} />
            <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), marginBottom: space(4) }}>
              <Button title="Edit profile" kind="secondary" onPress={() => router.push('/settings/edit-profile')} style={{ flex: 1 }} />
              <Button title="Settings" kind="secondary" onPress={() => router.push('/settings')} style={{ flex: 1 }} />
            </View>
          </View>
        }
      />
    </View>
  );
}
