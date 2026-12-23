import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, useSegments, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { FamiljenGrotesk_400Regular, FamiljenGrotesk_500Medium, FamiljenGrotesk_600SemiBold, FamiljenGrotesk_700Bold } from '@expo-google-fonts/familjen-grotesk';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Pressable, Text as RNText, useColorScheme, View } from 'react-native';
import { LaunchSplash } from '@/components/LaunchSplash';
import { Icon, icons, LoadFailed } from '@/components/ui';
import { warmUpPicker } from '@/lib/media';
import { registerForPush, setUpPushHandling } from '@/lib/push';
import { colors, dark, fonts, light } from '@/constants/theme';
import { AppearanceProvider } from '@/lib/appearance';
import { SessionProvider, useSession } from '@/lib/session';

// Shown if a screen crashes. Colors come from the phone's setting because the app's own theme may not have loaded.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const p = useColorScheme() === 'dark' ? dark : light;
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
      <RNText style={{ color: p.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>This screen didn't open</RNText>
      <RNText style={{ color: p.muted, fontSize: 16, textAlign: 'center' }}>Check your internet, then try again. Nothing you saved is lost.</RNText>
      <Pressable accessibilityRole="button" onPress={retry} style={{ backgroundColor: p.primary, borderRadius: 14, minHeight: 48, paddingHorizontal: 24, justifyContent: 'center', marginTop: 8 }}>
        <RNText style={{ color: p.primaryText, fontSize: 16, fontWeight: '600' }}>Try again</RNText>
      </Pressable>
    </View>
  );
}

// A link or notification opens its screen on top of Home, so there's always something to go back to.
export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => warmUpPicker(), []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SessionProvider>
      <AppearanceProvider>
        {(scheme) => {
          const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
          const theme = { ...base, colors: { ...base.colors, background: colors.bg, card: colors.bg, text: colors.text, border: colors.line, primary: colors.primary } };
          return (
            <ThemeProvider value={theme} key={scheme}>
              <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
              <RootStack />
            </ThemeProvider>
          );
        }}
      </AppearanceProvider>
    </SessionProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const { loading, session, profile, offline, retry } = useSession();
  // Bundled fonts (no network). If loading fails the app still opens in the system font.
  const [fontsLoaded, fontError] = useFonts({
    Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold,
    FamiljenGrotesk_400Regular, FamiljenGrotesk_500Medium, FamiljenGrotesk_600SemiBold, FamiljenGrotesk_700Bold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  const noConnection = !loading && offline && !profile;
  const appReady = !loading && fontsReady && (noConnection || !(session && !profile));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!appReady ? null : noConnection ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <LoadFailed message="Check your internet. This opens by itself once you're back online." onRetry={retry} />
        </View>
      ) : <AppStack />}
      <LaunchSplash ready={appReady} fontsReady={fontsReady} />
    </View>
  );
}

function AppStack() {
  const { session, profile, needsCode } = useSession();
  const signedIn = !!session && !!profile;
  const banned = signedIn && !!profile!.banned_at;
  const ready = signedIn && profile!.onboarded && !banned && !needsCode;

  // Keep people on the right screen when their sign-in state changes.
  const segments = useSegments();
  useEffect(() => {
    const here = segments[0] as string | undefined;
    if (signedIn && needsCode && here !== 'mfa-verify') router.replace('/mfa-verify');
    else if (banned && !needsCode && here !== 'banned' && here !== 'contact') router.replace('/banned');
    else if (ready && (here === 'banned' || here === 'mfa-verify' || here === '(auth)' || here === 'onboarding')) router.replace('/');
  }, [signedIn, needsCode, ready, banned, segments]);

  // Push: open the right screen when a notification is tapped, and register this phone once signed in.
  useEffect(() => {
    if (!ready) return;
    let stop: (() => void) | undefined;
    setUpPushHandling().then((s) => (stop = s)).catch(() => {});
    registerForPush(true).catch(() => {});
    return () => stop?.();
  }, [ready]);

  return (
    <Stack screenOptions={({ navigation }) => ({
      // Opened straight from a link or a notification there is nothing to go back to, so offer Home.
      headerLeft: navigation.canGoBack() || !ready ? undefined : () => (
        <Pressable accessibilityRole="button" accessibilityLabel="Go to Home" onPress={() => router.replace('/(tabs)')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icons.home} color={colors.primary} />
        </Pressable>
      ),
      headerBackTitle: 'Back', headerTintColor: colors.primary, headerTitleStyle: { color: colors.text, fontFamily: fonts.text[600], fontSize: 17 }, headerStyle: { backgroundColor: colors.bg }, headerShadowVisible: false,
    })}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="compose" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="report" options={{ presentation: 'modal', title: 'Report' }} />
        <Stack.Screen name="post/[id]" options={{ title: 'Post' }} />
        <Stack.Screen name="user/[id]" options={{ title: 'Profile' }} />
        <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
        <Stack.Screen name="settings/edit-profile" options={{ title: 'Edit profile' }} />
        <Stack.Screen name="settings/blocked" options={{ title: 'Blocked people' }} />
        <Stack.Screen name="settings/appearance" options={{ title: 'Appearance' }} />
        <Stack.Screen name="friends" options={{ title: 'Friends' }} />
        <Stack.Screen name="settings/delete-account" options={{ title: 'Delete account' }} />
        <Stack.Screen name="settings/honors" options={{ title: 'Awards and championships' }} />
        <Stack.Screen name="settings/class-year" options={{ title: 'Correct class year', presentation: 'modal' }} />
        <Stack.Screen name="story/view" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="story/new" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="group/event" options={{ presentation: 'modal', title: 'Event' }} />
        <Stack.Screen name="moderation" options={{ title: 'Moderation' }} />
        <Stack.Screen name="verify-honors" options={{ title: 'Verify awards' }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="group/new" options={{ presentation: 'modal', title: 'New page' }} />
        <Stack.Screen name="group/edit" options={{ presentation: 'modal', title: 'Edit page' }} />
        <Stack.Screen name="group/merge" options={{ title: 'Merge page' }} />
        <Stack.Screen name="group/lead" options={{ presentation: 'modal', title: 'Leader request' }} />
        <Stack.Screen name="group/member-title" options={{ presentation: 'modal', title: 'Title' }} />
        <Stack.Screen name="game/[id]" options={{ title: 'Game' }} />
        <Stack.Screen name="post/edit" options={{ presentation: 'modal', title: 'Edit post' }} />
        <Stack.Screen name="game/edit" options={{ presentation: 'modal', title: 'Game' }} />
        <Stack.Screen name="messages/index" options={{ title: 'Messages' }} />
        <Stack.Screen name="messages/new" options={{ presentation: 'modal', title: 'New message' }} />
        <Stack.Screen name="chat/[id]" options={{ title: '' }} />
        <Stack.Screen name="chat/info" options={{ title: 'Chat details' }} />
        <Stack.Screen name="market/index" options={{ title: 'Marketplace' }} />
        <Stack.Screen name="market/[id]" options={{ title: '' }} />
        <Stack.Screen name="market/sell" options={{ presentation: 'modal', title: 'Sell something' }} />
        <Stack.Screen name="events/index" options={{ title: 'Events' }} />
        <Stack.Screen name="event/[id]" options={{ title: '' }} />
        <Stack.Screen name="event/scan" options={{ title: 'Scan tickets' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="settings/two-step" options={{ title: 'Two-step sign-in' }} />
        <Stack.Screen name="settings/devices" options={{ title: 'Signed-in devices' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && needsCode}>
        <Stack.Screen name="mfa-verify" options={{ title: 'Enter your code', headerBackVisible: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !ready && !banned && !needsCode}>
        <Stack.Screen name="onboarding" options={{ title: 'Set up your profile', headerBackVisible: false }} />
      </Stack.Protected>
      <Stack.Protected guard={banned && !needsCode}>
        <Stack.Screen name="banned" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !banned && !needsCode}>
        <Stack.Screen name="crop" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Screen name="contact" options={{ title: 'Contact us' }} />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}
