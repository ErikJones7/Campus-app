import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { colors } from '@/constants/theme';
import { SessionProvider, useSession } from '@/lib/session';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.primary } };

export default function RootLayout() {
  return (
    <SessionProvider>
      <ThemeProvider value={theme}>
        <StatusBar style="dark" />
        <RootStack />
      </ThemeProvider>
    </SessionProvider>
  );
}

function RootStack() {
  const { loading, session, profile } = useSession();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading || (session && !profile)) return null;

  const signedIn = !!session && !!profile;
  const ready = signedIn && profile!.onboarded && !profile!.banned_at;

  return (
    <Stack screenOptions={{ headerBackTitle: 'Back', headerTintColor: colors.primary, headerTitleStyle: { color: colors.text } }}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="compose" options={{ presentation: 'modal', title: 'New post' }} />
        <Stack.Screen name="new-suggestion" options={{ presentation: 'modal', title: 'New suggestion' }} />
        <Stack.Screen name="report" options={{ presentation: 'modal', title: 'Report' }} />
        <Stack.Screen name="post/[id]" options={{ title: 'Post' }} />
        <Stack.Screen name="suggestion/[id]" options={{ title: 'Suggestion' }} />
        <Stack.Screen name="user/[id]" options={{ title: 'Profile' }} />
        <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
        <Stack.Screen name="settings/edit-profile" options={{ title: 'Edit profile' }} />
        <Stack.Screen name="settings/blocked" options={{ title: 'Blocked people' }} />
        <Stack.Screen name="settings/delete-account" options={{ title: 'Delete account' }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !ready}>
        <Stack.Screen name="onboarding" options={{ title: 'Set up your profile', headerBackVisible: false }} />
      </Stack.Protected>
      <Stack.Screen name="contact" options={{ title: 'Contact us' }} />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}
