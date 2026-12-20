import { Tabs } from 'expo-router';
import { Icon, icons } from '@/components/ui';
import { colors } from '@/constants/theme';
import { isModerator, useSession } from '@/lib/session';

export default function TabLayout() {
  const { profile, school } = useSession();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { color: colors.text } }}>
      <Tabs.Screen
        name="index"
        options={{ title: school?.short_name || school?.name || 'Home', tabBarLabel: 'Home', tabBarIcon: ({ color }) => <Icon name={icons.home} color={String(color)} /> }}
      />
      <Tabs.Screen
        name="suggestions"
        options={{ title: 'Suggestions', tabBarIcon: ({ color }) => <Icon name={icons.bulb} color={String(color)} /> }}
      />
      <Tabs.Screen
        name="moderation"
        options={{ title: 'Moderation', href: isModerator(profile) ? undefined : null, tabBarIcon: ({ color }) => <Icon name={icons.shield} color={String(color)} /> }}
      />
      <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: ({ color }) => <Icon name={icons.person} color={String(color)} /> }} />
    </Tabs>
  );
}
