import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image as RNImage, Pressable, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import { fonts } from '@/constants/theme';
import { cropInput, finishCrop, SHAPES, TALL, WIDE } from '@/lib/media';
import { goBack } from '@/lib/nav';

// Frame the photo inside the exact shape it will be shown in: tall for stories,
// round for profile pictures, wide for banners, and your choice for posts. Drag to move, pinch to zoom.
export default function Crop() {
  const { n } = useLocalSearchParams<{ n: string }>();
  const id = Number(n);
  const input = useMemo(() => cropInput(id), [id]);
  const { width: sw, height: sh } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ w: number; h: number } | null>(input?.width && input?.height ? { w: input.width, h: input.height } : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!input) {
      goBack();
      return;
    }
    if (!size) RNImage.getSize(input.uri, (w, h) => setSize({ w, h }), () => setSize({ w: 1000, h: 1000 }));
    // If the screen is closed without choosing, the waiting caller gets "nothing".
    return () => finishCrop(id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kindOf = SHAPES[input?.shape ?? 'post'];
  // A post's first photo picks the shape; the rest of that post follows it.
  const original = size ? Math.min(WIDE, Math.max(TALL, size.w / size.h)) : 1;
  const [picked, setPicked] = useState<'original' | 'square' | 'tall'>('original');
  const choose = input?.shape === 'post' && !input.opts.aspect;
  const shape = { ...kindOf, aspect: input?.opts.aspect ?? (choose ? (picked === 'original' ? original : picked === 'square' ? 1 : TALL) : kindOf.aspect) };
  // Largest frame of the right shape that fits between the top and bottom bars.
  const availW = Math.min(sw, 520) - 32;
  const availH = sh - insets.top - insets.bottom - (choose ? 236 : 180);
  let fw = availW;
  let fh = fw / shape.aspect;
  if (fh > availH) {
    fh = availH;
    fw = fh * shape.aspect;
  }
  const base = size ? Math.max(fw / size.w, fh / size.h) : 1;

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const iw = size ? size.w * base : fw;
  const ih = size ? size.h * base : fh;

  const clamp = (v: number, s: number, img: number, frame: number) => {
    'worklet';
    const max = Math.max(0, (img * s - frame) / 2);
    return Math.min(max, Math.max(-max, v));
  };

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      startX.value = tx.value;
      startY.value = ty.value;
    },
    onUpdate: (e) => {
      'worklet';
      tx.value = clamp(startX.value + e.translationX, scale.value, iw, fw);
      ty.value = clamp(startY.value + e.translationY, scale.value, ih, fh);
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      scale.value = Math.min(5, Math.max(1, savedScale.value * e.scale));
      tx.value = clamp(tx.value, scale.value, iw, fw);
      ty.value = clamp(ty.value, scale.value, ih, fh);
    },
    onDeactivate: () => {
      'worklet';
      savedScale.value = scale.value;
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const imgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  function zoom(by: number) {
    const next = Math.min(5, Math.max(1, scale.value * by));
    scale.value = withTiming(next, { duration: 150 });
    savedScale.value = next;
    tx.value = withTiming(clamp(tx.value, next, iw, fw));
    ty.value = withTiming(clamp(ty.value, next, ih, fh));
  }

  async function done() {
    if (!input || !size) return;
    setBusy(true);
    try {
      const s = base * scale.value;
      const shownW = size.w * s;
      const shownH = size.h * s;
      const originX = Math.max(0, ((shownW - fw) / 2 - tx.value) / s);
      const originY = Math.max(0, ((shownH - fh) / 2 - ty.value) / s);
      const width = Math.min(size.w - originX, fw / s);
      const height = Math.min(size.h - originY, fh / s);
      const ctx = ImageManipulator.manipulate(input.uri);
      ctx.crop({ originX: Math.round(originX), originY: Math.round(originY), width: Math.round(width), height: Math.round(height) });
      if (width > shape.maxWidth) ctx.resize({ width: shape.maxWidth });
      const img = await ctx.renderAsync();
      const out = await img.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
      // Close this screen first, so the next photo's crop screen isn't the one that gets closed.
      goBack();
      finishCrop(id, { uri: out.uri, width: out.width, height: out.height });
    } catch {
      setBusy(false);
    }
  }

  function pickShape(k: typeof picked) {
    setPicked(k);
    scale.value = 1;
    savedScale.value = 1;
    tx.value = 0;
    ty.value = 0;
  }

  const bar = { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, paddingHorizontal: 16, height: 56 };
  const textBtn = { color: '#fff', fontFamily: fonts.text[600], fontSize: 16 };

  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={bar}>
        <Pressable accessibilityRole="button" onPress={goBack} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={textBtn}>Cancel</Text>
        </Pressable>
        <Text style={{ color: '#fff', fontFamily: fonts.text[600], fontSize: 16 }} accessibilityRole="header">
          {input?.opts.title ?? shape.label}
        </Text>
        <Pressable accessibilityRole="button" onPress={done} disabled={busy || !size} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={[textBtn, { color: '#F2994A' }]}>Done</Text>}
        </Pressable>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {size ? (
          <GestureDetector gesture={gesture}>
            <View
              accessible
              accessibilityLabel={`Photo framed as ${shape.label.toLowerCase()}. Drag to move, pinch to zoom.`}
              style={{ width: fw, height: fh, overflow: 'hidden', borderRadius: shape.round ? fw / 2 : 4, backgroundColor: '#111' }}
            >
              <Animated.View style={[{ position: 'absolute', left: (fw - iw) / 2, top: (fh - ih) / 2, width: iw, height: ih }, imgStyle]}>
                <Image source={{ uri: input!.uri }} style={{ width: '100%', height: '100%' }} contentFit="fill" accessibilityIgnoresInvertColors />
              </Animated.View>
              {/* Rule-of-thirds guide */}
              <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', borderRadius: shape.round ? fw / 2 : 4 }} />
            </View>
          </GestureDetector>
        ) : (
          <ActivityIndicator color="#fff" />
        )}
      </View>
      {choose ? (
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, height: 56, alignItems: 'center' }}>
          {([['original', 'Original'], ['square', 'Square'], ['tall', 'Tall']] as const).map(([k, label]) => (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: picked === k }} onPress={() => pickShape(k)} style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', borderWidth: 1, borderColor: picked === k ? '#fff' : '#555', backgroundColor: picked === k ? '#fff' : 'transparent' }}>
              <Text style={{ color: picked === k ? '#000' : '#fff', fontFamily: fonts.text[600], fontSize: 15 }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={[bar, { justifyContent: 'center', gap: 24 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => zoom(1 / 1.25)} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#555', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 22 }}>−</Text>
        </Pressable>
        <Text style={{ color: '#bbb', fontSize: 13 }}>Drag to move · pinch to zoom</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => zoom(1.25)} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#555', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 22 }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}
