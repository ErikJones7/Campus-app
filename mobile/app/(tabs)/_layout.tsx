import { router, Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Icon, icons } from '@/components/ui';
import { colors, fonts, space } from '@/constants/theme';
import { isModerator, useSession } from '@/lib/session';

// Five tabs (Apple's guidelines suggest 3 to 5). Profile sits top-left, moderation top-right.
export default function TabLayout() {
  const { profile, school } = useSession();
  const yearLabel = profile?.class_year ? `Class of '${String(profile.class_year).slice(2)}` : 'My Class';
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { color: colors.text, fontFamily: fonts.text[600], fontSize: 17 },
        headerTitleAlign: 'center',
        tabBarStyle: { backgroundColor: colors.tabBar, borderTopWidth: 0 },
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarLabelStyle: { fontFamily: fonts.text[600], fontSize: 11 },
        headerLeft: () => (
          <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/me')} style={{ marginLeft: space(4), minWidth: 44, minHeight: 44, justifyContent: 'center' }} hitSlop={6}>
            <Avatar path={profile?.avatar_path} name={profile?.display_name} size={32} />
          </Pressable>
        ),
        headerRight: () =>
          isModerator(profile) ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Moderation" onPress={() => router.push('/moderation')} style={{ marginRight: space(3), minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }} hitSlop={6}>
              <Icon name={icons.shield} color={colors.primary} />
            </Pressable>
          ) : (
            <View style={{ width: space(4) }} />
          ),
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: school?.short_name || school?.name || 'Home', headerTitle: '', tabBarLabel: 'Home', tabBarIcon: ({ color }) => <Icon name={icons.home} color={String(color)} /> }}
      />
      <Tabs.Screen name="sports" options={{ title: 'Sports', tabBarIcon: ({ color }) => <Icon name={icons.sports} color={String(color)} /> }} />
      <Tabs.Screen name="clubs" options={{ title: 'Clubs', tabBarIcon: ({ color }) => <Icon name={icons.clubs} color={String(color)} /> }} />
      <Tabs.Screen name="classes" options={{ title: 'Classes', tabBarIcon: ({ color }) => <Icon name={icons.classes} color={String(color)} /> }} />
      <Tabs.Screen name="year" options={{ title: yearLabel, tabBarLabel: yearLabel, tabBarIcon: ({ color }) => <Icon name={icons.grad} color={String(color)} /> }} />
    </Tabs>
  );
}
