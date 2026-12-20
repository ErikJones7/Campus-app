import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StatusBar, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar, VerifiedMark } from '@/components/Pages';
import { StoryCanvas, useStoryFonts } from '@/components/StoryCanvas';
import { Text } from '@/components/Text';
import { ActionSheet, Confirm, Icon, icons } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useSignedUrls } from '@/lib/images';
import { isModerator, useSession } from '@/lib/session';
import { deleteStory, markSeen, openRail, timeAgoShort } from '@/lib/stories';
import type { Story } from '@/lib/types';

const DURATION = 10_000;
// The viewer is always dark, like every story viewer, whatever the app theme.
const INK = '#FFFFFF';
const BG = '#0B0F0D';

export default function StoryViewer() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const { width: sw, height: sh } = useWindowDimensions();
  useStoryFonts();
  const [rail, setRail] = useState(() => openRail());
  const [ownerIx, setOwnerIx] = useState(() => Math.max(0, openRail().findIndex((o) => o.key === key)));
  const [storyIx, setStoryIx] = useState(0);
  const [held, setHeld] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [screenReader, setScreenReader] = useState(false);

  const owner = rail[ownerIx];
  const story = owner?.stories[storyIx];
  const paused = held || menu || confirm || screenReader;

  // Progress runs on the UI thread so the bar moves smoothly; it restarts on every new story.
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const remaining = useRef(DURATION);
  const move = useRef<{ dir: 1 | -1; newPerson: boolean } | null>(null);
  const enterX = useSharedValue(0);
  const enterO = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  // With a screen reader on, stories wait for you instead of auto-advancing.
  // (The web build can't detect screen readers and always answers yes, so it's skipped there.)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => sub.remove();
  }, []);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  const next = useCallback(() => {
    if (!owner) return close();
    move.current = { dir: 1, newPerson: false };
    if (storyIx < owner.stories.length - 1) setStoryIx(storyIx + 1);
    else if (ownerIx < rail.length - 1) {
      move.current = { dir: 1, newPerson: true };
      setOwnerIx(ownerIx + 1);
      setStoryIx(0);
    } else close();
  }, [owner, storyIx, ownerIx, rail.length, close]);

  function prev() {
    move.current = { dir: -1, newPerson: false };
    if (storyIx > 0) setStoryIx(storyIx - 1);
    else if (ownerIx > 0) {
      move.current = { dir: -1, newPerson: true };
      setOwnerIx(ownerIx - 1);
      setStoryIx(rail[ownerIx - 1].stories.length - 1);
    } else restart();
  }

  function run(fromStart: boolean) {
    if (fromStart) {
      cancelAnimation(progress);
      progress.value = 0;
      remaining.current = DURATION;
    }
    progress.value = withTiming(1, { duration: remaining.current, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(next)();
    });
  }
  function restart() {
    run(true);
  }

  // New story: reset the bar to empty and start it again, with a quick slide in from the side you
  // tapped (a bigger slide when moving to the next person's stories).
  useEffect(() => {
    if (!story) return;
    const m = move.current;
    move.current = null;
    if (m) {
      enterX.value = reduceMotion ? 0 : m.dir * Math.min(sw, ((sh - insets.top - insets.bottom) * 9) / 16) * (m.newPerson ? 0.3 : 0.06);
      enterO.value = m.newPerson ? 0.2 : 0.55;
      enterX.value = withTiming(0, { duration: m.newPerson ? 240 : 170, easing: Easing.out(Easing.cubic) });
      enterO.value = withTiming(1, { duration: m.newPerson ? 240 : 170 });
    }
    markSeen(story.id);
    cancelAnimation(progress);
    progress.value = 0;
    remaining.current = DURATION;
    if (!paused) run(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  // Pause and resume without losing your place.
  useEffect(() => {
    if (!story) return;
    if (paused) {
      cancelAnimation(progress);
      remaining.current = Math.max(0, (1 - progress.value) * DURATION);
    } else if (progress.value < 1) run(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  // Swipe down to close; the story shrinks with your finger.
  const swipe = usePanGesture({
    activeOffsetY: 12,
    failOffsetX: [-24, 24],
    onActivate: () => {
      'worklet';
      runOnJS(setHeld)(true);
    },
    onUpdate: (e) => {
      'worklet';
      dragY.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) {
        runOnJS(close)();
      } else {
        dragY.value = withTiming(0, { duration: 180 });
        runOnJS(setHeld)(false);
      }
    },
  });

  const frameStyle = useAnimatedStyle(() => {
    const s = 1 - Math.min(dragY.value / 1600, 0.25);
    return { transform: [{ translateY: dragY.value }, { scale: s }], borderRadius: dragY.value > 0 ? 16 : 0 };
  });
  const enterStyle = useAnimatedStyle(() => ({ opacity: enterO.value, transform: [{ translateX: enterX.value }] }));
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const mine = story && profile && story.author_id === profile.id;
  const canDelete = !!(mine || isModerator(profile));
  const actions = useMemo(() => {
    const a = [];
    if (!mine && story) a.push({ label: 'Report story', onPress: () => router.push({ pathname: '/report', params: { type: 'story', id: story.id } }) });
    if (canDelete) a.push({ label: 'Delete story', destructive: true, onPress: () => setConfirm(true) });
    return a;
  }, [mine, canDelete, story]);

  async function remove() {
    setConfirm(false);
    if (!story) return;
    try {
      await deleteStory(story);
      const left = owner.stories.filter((s) => s.id !== story.id);
      if (!left.length) {
        const r = rail.filter((_, i) => i !== ownerIx);
        if (!r.length) return close();
        setRail(r);
        setOwnerIx(Math.min(ownerIx, r.length - 1));
        setStoryIx(0);
      } else {
        setRail(rail.map((o, i) => (i === ownerIx ? { ...o, stories: left } : o)));
        setStoryIx(Math.min(storyIx, left.length - 1));
      }
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (!owner || !story) {
    return (
      <View style={{ flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: INK, fontSize: 16 }}>This story is no longer available.</Text>
        <Pressable accessibilityRole="button" onPress={close} style={{ marginTop: 16, padding: 12 }}>
          <Text style={{ color: INK, fontWeight: '700' }}>Close</Text>
        </Pressable>
      </View>
    );
  }

  const posterName = owner.group ? owner.group.name : owner.author?.display_name ?? owner.name;
  // Fit a 9:16 story on the screen, letterboxed on wide screens.
  const cw = Math.min(sw, ((sh - insets.top - insets.bottom) * 9) / 16);

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar barStyle="light-content" />
      <GestureDetector gesture={swipe}>
        <Animated.View style={[{ flex: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, frameStyle]}>
          <Animated.View style={enterStyle}>
            <StoryFrame story={story} width={cw} playing={!paused} templateName={posterName} posterName={posterName} />
          </Animated.View>

          {/* Tap the left side to go back a story, the right side to go forward. Hold anywhere to pause. */}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous story" style={{ flex: 1 }} onPress={prev} delayLongPress={200} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} />
            <Pressable accessibilityRole="button" accessibilityLabel="Next story" style={{ flex: 1 }} onPress={next} delayLongPress={200} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} />
          </View>

          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, paddingHorizontal: 10 }} pointerEvents="box-none">
            <View style={{ flexDirection: 'row', gap: 4 }} accessible accessibilityLabel={`Story ${storyIx + 1} of ${owner.stories.length}`}>
              {owner.stories.map((s, i) => (
                <View key={s.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' }}>
                  {i < storyIx ? <View style={{ height: 3, width: '100%', backgroundColor: INK }} /> : i === storyIx ? <Animated.View style={[{ height: 3, backgroundColor: INK }, barStyle]} /> : null}
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 10 }} pointerEvents="box-none">
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Open ${posterName}`}
                onPress={() => {
                  close();
                  router.push(owner.group ? `/group/${owner.group.id}` : `/user/${story.author_id}`);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}
              >
                {owner.group ? <GroupAvatar group={owner.group} size={34} round /> : <Avatar path={owner.avatar_path} name={posterName} size={34} />}
                <View style={{ flexShrink: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text numberOfLines={1} style={{ color: INK, fontWeight: '700', fontSize: 15 }}>
                      {posterName}
                    </Text>
                    {owner.group?.verified ? <VerifiedMark size={14} /> : null}
                    <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14 }}> {timeAgoShort(story.created_at)}</Text>
                  </View>
                  {owner.group && story.author ? (
                    <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>
                      Posted by {story.author.display_name}
                    </Text>
                  ) : !owner.group ? (
                    <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>{story.audience === 'campus' ? 'Whole campus' : 'Friends'}</Text>
                  ) : null}
                </View>
              </Pressable>
              <View style={{ flex: 1 }} pointerEvents="none" />
              {actions.length ? (
                <Pressable accessibilityRole="button" accessibilityLabel="More options" onPress={() => setMenu(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={icons.more} color={INK} />
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Close stories" onPress={close} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icons.close} color={INK} />
              </Pressable>
            </View>
          </View>

          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }} pointerEvents="none">
            {story.caption ? (
              <View style={{ alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, maxWidth: 520 }}>
                <Text style={{ color: INK, fontSize: 17, lineHeight: 23, textAlign: 'center' }}>{story.caption}</Text>
              </View>
            ) : null}
            {error ? <Text style={{ color: '#FFB4A8', textAlign: 'center', marginTop: 8 }}>{error}</Text> : null}
          </View>
        </Animated.View>
      </GestureDetector>

      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm visible={confirm} title="Delete this story?" body="It disappears for everyone right away." confirmLabel="Delete" destructive onCancel={() => setConfirm(false)} onConfirm={remove} />
    </View>
  );
}

function StoryFrame({ story, width, playing, templateName, posterName }: { story: Story; width: number; playing: boolean; templateName: string; posterName: string }) {
  const isVideo = story.media_type === 'video';
  const [img] = useSignedUrls('post-images', [isVideo ? story.poster_path : story.image_path]);
  const [vid] = useSignedUrls('post-videos', [isVideo ? story.image_path : null]);
  const texts = (story.overlays ?? []).map((o) => o.text).join('. ');
  const label = `${isVideo ? 'Video' : story.media_type === 'template' ? 'Story' : 'Photo'} story from ${posterName}${texts ? `: ${texts}` : ''}`;
  return (
    <StoryCanvas
      key={story.id}
      width={width}
      imageUri={isVideo ? null : img}
      videoUri={isVideo ? vid : null}
      posterUri={isVideo ? img : null}
      template={story.media_type === 'template' ? story.template : null}
      templateName={templateName}
      overlays={story.overlays ?? []}
      playing={playing}
      label={label}
    />
  );
}
