import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '@/components/Text';
import { APP_NAME } from '@/constants/config';
import { colors, fonts } from '@/constants/theme';

// Launch screen: a blank page in the student's own theme, the logo fades in, and once the
// app has loaded the whole thing fades away to reveal Home.
export function LaunchSplash({ ready, fontsReady }: { ready: boolean; fontsReady: boolean }) {
  const [gone, setGone] = useState(false);
  const logo = useSharedValue(0);
  const cover = useSharedValue(1);
  const shownAt = useRef<number | null>(null);

  // Swap the native splash (plain background) for this one as soon as it's on screen.
  const onLayout = () => SplashScreen.hideAsync().catch(() => {});

  useEffect(() => {
    if (!fontsReady || shownAt.current) return;
    shownAt.current = Date.now();
    logo.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) });
  }, [fontsReady, logo]);

  useEffect(() => {
    if (!ready || !fontsReady) return;
    // Let the logo finish appearing before fading out, so it never flashes.
    const wait = Math.max(0, 700 - (Date.now() - (shownAt.current ?? Date.now())));
    const t = setTimeout(() => {
      cover.value = withTiming(0, { duration: 350, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) runOnJS(setGone)(true);
      });
    }, wait);
    return () => clearTimeout(t);
  }, [ready, fontsReady, cover]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.value, transform: [{ scale: 0.96 + logo.value * 0.04 }] }));

  if (gone) return null;
  return (
    <Animated.View onLayout={onLayout} pointerEvents={ready ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', zIndex: 100 }, coverStyle]}>
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, logoStyle]} accessible accessibilityLabel={`${APP_NAME} is loading`}>
        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: colors.accent }} />
        <Text style={{ fontFamily: fonts.display[700], fontSize: 40, lineHeight: 46, color: colors.primary }}>{APP_NAME.toLowerCase()}</Text>
      </Animated.View>
    </Animated.View>
  );
}
