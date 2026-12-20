import { router, Tabs, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text } from '@/components/Text';
import { Icon, icons } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, fonts, space } from '@/constants/theme';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

function Wordmark() {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={APP_NAME} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent }} />
      <Text style={{ fontFamily: fonts.display[700], fontSize: 22, lineHeight: 26, color: colors.primary }}>{APP_NAME.toLowerCase()}</Text>
    </View>
  );
}

// Six tabs, icons only: Home, your graduating class, Sports, Clubs, Classes, and your profile on the far right.
// Friend requests (and moderation for ambassadors) sit top right.
export default function TabLayout() {
  const { profile } = useSession();
  const [requests, setRequests] = useState(0);
  const yearLabel = profile?.class_year ? `Class of '${String(profile.class_year).slice(2)}` : 'My class';

  useFocusEffect(
    useCallback(() => {
      if (!profile) return;
      supabase
        .from('friend_requests')
        .select('from_id', { count: 'exact', head: true })
        .eq('to_id', profile.id)
        .then(({ count }) => setRequests(count ?? 0));
    }, [profile]),
  );

  const tabIcon = (outline: typeof icons.home, fill: typeof icons.home) =>
    ({ color, focused }: { color: unknown; focused: boolean }) => <Icon name={focused ? fill : outline} size={25} color={String(color)} />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { color: colors.text, fontFamily: fonts.display[700], fontSize: 20 },
        headerTitleAlign: 'center',
        tabBarShowLabel: false,
        tabBarStyle: { backgroundColor: colors.tabBar, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        headerRight: () => (
          <View style={{ flexDirection: 'row', marginRight: space(2) }}>
            {isModerator(profile) ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Moderation" onPress={() => router.push('/moderation')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icons.shield} color={colors.text} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={requests ? `Friends, ${requests} new request${requests === 1 ? '' : 's'}` : 'Friends'}
              onPress={() => router.push('/friends')}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.friends} color={colors.text} />
              {requests ? (
                <View style={{ position: 'absolute', top: 6, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.accentText, fontSize: 11, fontWeight: '700' }}>{requests > 9 ? '9+' : requests}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        ),
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', headerTitle: () => <Wordmark />, tabBarAccessibilityLabel: 'Home', tabBarIcon: tabIcon(icons.home, icons.homeFill) }} />
      <Tabs.Screen name="year" options={{ title: yearLabel, tabBarAccessibilityLabel: yearLabel, tabBarIcon: tabIcon(icons.grad, icons.gradFill) }} />
      <Tabs.Screen name="sports" options={{ title: 'Sports', tabBarAccessibilityLabel: 'Sports', tabBarIcon: tabIcon(icons.sports, icons.sportsFill) }} />
      <Tabs.Screen name="clubs" options={{ title: 'Clubs', tabBarAccessibilityLabel: 'Clubs', tabBarIcon: tabIcon(icons.clubs, icons.clubsFill) }} />
      <Tabs.Screen name="classes" options={{ title: 'Classes', tabBarAccessibilityLabel: 'Classes', tabBarIcon: tabIcon(icons.classes, icons.classesFill) }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarAccessibilityLabel: 'Your profile',
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <View style={{ padding: 1.5, borderRadius: 99, borderWidth: 1.5, borderColor: focused ? colors.tabActive : 'transparent' }}>
              <Avatar path={profile?.avatar_path} name={profile?.display_name} size={24} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}
