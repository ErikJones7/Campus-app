import { router, Tabs, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text } from '@/components/Text';
import { Icon, icons } from '@/components/ui';
import { APP_NAME } from '@/constants/config';
import { colors, fonts, space } from '@/constants/theme';
import { isModerator, useSession } from '@/lib/session';
import { unreadChats } from '@/lib/chat';
import { waitingForMods } from '@/lib/moderation';
import { unreadNotifications } from '@/lib/notifications';
import { setAppBadge } from '@/lib/push';
import { supabase } from '@/lib/supabase';

function Wordmark() {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={APP_NAME} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent }} />
      <Text style={{ fontFamily: fonts.display[700], fontSize: 22, lineHeight: 26, color: colors.primary }}>{APP_NAME.toLowerCase()}</Text>
    </View>
  );
}

function HeaderIcon({ icon, label, count, onPress }: { icon: typeof icons.home; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} new` : label}
      onPress={onPress}
      style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={colors.text} />
      {count ? (
        <View style={{ position: 'absolute', top: 5, right: 1, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.accentText, fontSize: 11, fontWeight: '700' }}>{count > 9 ? '9+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// Six tabs, each with a short name under its icon: Home, your graduating class, Sports, Clubs, Courses, and
// your profile on the far right.
// Top left: Events and Marketplace. Top right: notifications, messages (and moderation for ambassadors).
// Friend requests live under the bell and on your profile.
export default function TabLayout() {
  const { profile, mfaVerified } = useSession();
  const [bell, setBell] = useState(0);
  const [inbox, setInbox] = useState(0);
  const [queue, setQueue] = useState(0);
  const yearLabel = profile?.class_year ? `Class of '${String(profile.class_year).slice(2)}` : 'My class';

  const refresh = useCallback(async () => {
    if (!profile) return;
    const [b, m, q] = await Promise.all([unreadNotifications(), unreadChats(), isModerator(profile) && mfaVerified ? waitingForMods() : 0]);
    setQueue(q);
    setBell(b);
    setInbox(m);
    setAppBadge(b + m);
  }, [profile, mfaVerified]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Counts update live while the app is open.
  useEffect(() => {
    if (!profile) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (t) clearTimeout(t);
      t = setTimeout(refresh, 400);
    };
    const ch = supabase
      .channel(`badges-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, soon)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, soon)
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      supabase.removeChannel(ch);
    };
  }, [profile, refresh]);

  const tabIcon = (outline: typeof icons.home, fill: typeof icons.home) =>
    ({ color, focused }: { color: unknown; focused: boolean }) => <Icon name={focused ? fill : outline} size={25} color={String(color)} />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { color: colors.text, fontFamily: fonts.display[700], fontSize: 20 },
        headerTitleAlign: 'center',
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontFamily: fonts.text[600], fontSize: 11 },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarStyle: { backgroundColor: colors.tabBar, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        headerLeft: () => (
          <View style={{ flexDirection: 'row', marginLeft: space(2) }}>
            <HeaderIcon icon={icons.calendar} label="Events" onPress={() => router.push('/events')} />
            <HeaderIcon icon={icons.bag} label="Marketplace" onPress={() => router.push('/market')} />
          </View>
        ),
        headerRight: () => (
          <View style={{ flexDirection: 'row', marginRight: space(2) }}>
            {isModerator(profile) ? <HeaderIcon icon={icons.shield} label="Moderation" count={queue} onPress={() => router.push('/moderation')} /> : null}
            <HeaderIcon icon={icons.bell} label="Notifications" count={bell} onPress={() => router.push('/notifications')} />
            <HeaderIcon icon={icons.message} label="Messages" count={inbox} onPress={() => router.push('/messages')} />
          </View>
        ),
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', headerTitle: () => <Wordmark />, tabBarAccessibilityLabel: 'Home', tabBarIcon: tabIcon(icons.home, icons.homeFill) }} />
      <Tabs.Screen name="year" options={{ title: yearLabel, tabBarLabel: profile?.class_year ? `'${String(profile.class_year).slice(2)}` : 'My year', tabBarAccessibilityLabel: yearLabel, tabBarIcon: tabIcon(icons.grad, icons.gradFill) }} />
      <Tabs.Screen name="sports" options={{ title: 'Sports', tabBarAccessibilityLabel: 'Sports', tabBarIcon: tabIcon(icons.sports, icons.sportsFill) }} />
      <Tabs.Screen name="clubs" options={{ title: 'Clubs', tabBarAccessibilityLabel: 'Clubs', tabBarIcon: tabIcon(icons.clubs, icons.clubsFill) }} />
      <Tabs.Screen name="classes" options={{ title: 'Courses', tabBarAccessibilityLabel: 'Courses', tabBarIcon: tabIcon(icons.classes, icons.classesFill) }} />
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
