import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// Phone push notifications (sent by Expo's free push service).
// They need an EAS project id, which you get once by running `npx eas-cli@latest init` in mobile/.
// Expo Go on Android can't receive push at all, so we skip it there; the in-app bell still works.

let myToken: string | null = null;

function projectId(): string | null {
  return (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId ?? null;
}

export function pushSupported() {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false;
  return !!projectId();
}

// Show banners while the app is open, and open the right screen when a notification is tapped.
export async function setUpPushHandling() {
  if (Platform.OS === 'web') return () => {};
  const N = await import('expo-notifications');
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
  });
  const open = (url: unknown) => {
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
  };
  const last = N.getLastNotificationResponse();
  if (last) open(last.notification.request.content.data?.url);
  const sub = N.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data?.url));
  return () => sub.remove();
}

// Asks for permission (only when called from a tap) and saves this phone's push token.
export async function registerForPush(ask: boolean): Promise<'on' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  const N = await import('expo-notifications');
  const Device = await import('expo-device');
  if (!Device.isDevice) return 'unsupported';
  if (Platform.OS === 'android') {
    await N.setNotificationChannelAsync('default', { name: 'Notifications', importance: N.AndroidImportance.DEFAULT });
  }
  let perm = await N.getPermissionsAsync();
  if (!perm.granted && ask && perm.canAskAgain) perm = await N.requestPermissionsAsync();
  if (!perm.granted) return 'denied';
  const { data } = await N.getExpoPushTokenAsync({ projectId: projectId()! });
  myToken = data;
  await supabase.rpc('register_push_token', { p_token: data, p_platform: Platform.OS });
  return 'on';
}

// Called on sign-out so this phone stops getting someone else's notifications.
export async function unregisterPush() {
  if (!myToken) return;
  await supabase.rpc('unregister_push_token', { p_token: myToken });
  myToken = null;
}

export async function setAppBadge(n: number) {
  if (Platform.OS === 'web') return;
  try {
    const N = await import('expo-notifications');
    await N.setBadgeCountAsync(n);
  } catch {
    // Badges aren't available everywhere (Expo Go on Android); that's fine.
  }
}
