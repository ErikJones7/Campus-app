import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, FlatList, Keyboard, Modal, Platform, Pressable, StatusBar, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar, VerifiedMark } from '@/components/Pages';
import { StoryCanvas, useStoryFonts } from '@/components/StoryCanvas';
import { Text, TextInput } from '@/components/Text';
import { ActionSheet, Confirm, Icon, icons } from '@/components/ui';
import { colors } from '@/constants/theme';
import { openDirectChat, sendMessage } from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { myMemberships, runsPage } from '@/lib/groups';
import { useSignedUrls } from '@/lib/images';
import { isModerator, useSession } from '@/lib/session';
import { deleteStory, likedStory, markSeen, openRail, storyViewers, timeAgoShort, viewStory, type StoryViewerRow } from '@/lib/stories';
import type { Story } from '@/lib/types';
import { goBack } from '@/lib/nav';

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
  const [runs, setRuns] = useState<Set<string>>(new Set());
  const [liked, setLiked] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerRow[] | null>(null);
  const [showViewers, setShowViewers] = useState(false);
  const [reply, setReply] = useState('');
  const [typing, setTyping] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const paused = held || menu || confirm || screenReader || showViewers || typing;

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
    if (router.canGoBack()) goBack();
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
  // The people running a page look after its stories together, whoever posted them.
  const runsIt = !!(story?.group_id && runs.has(story.group_id));
  const canDelete = !!(mine || runsIt || isModerator(profile));
  const seesViewers = !!(mine || runsIt);

  useEffect(() => {
    if (profile) myMemberships(profile.id).then((m) => setRuns(new Set(m.filter(runsPage).map((x) => x.group_id)))).catch(() => {});
  }, [profile]);

  useEffect(() => {
    if (!story) return;
    setLiked(false);
    setViewers(null);
    setReply('');
    setNote(null);
    setError(null);
    if (seesViewers) storyViewers(story.id).then(setViewers).catch(() => {});
    if (!mine) {
      (async () => {
        await viewStory(story.id);
        setLiked(await likedStory(story.id));
      })().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, seesViewers]);

  async function toggleLike() {
    if (!story) return;
    const on = !liked;
    setLiked(on);
    const { error: e } = await viewStory(story.id, on);
    if (e) { setLiked(!on); setError(friendlyError(e)); }
  }

  async function sendReply() {
    const body = reply.trim();
    if (!body || !story || !profile) return;
    setReply('');
    Keyboard.dismiss();
    try {
      const chat = await openDirectChat(story.author_id);
      await sendMessage(chat, profile.id, { body: `Reply to your story: ${body}` });
      setNote('Sent as a message');
    } catch (e) {
      setReply(body);
      setError(friendlyError(e));
    }
  }
  const actions = useMemo(() => {
    const a = [];
    if (!mine && story) a.push({ label: 'Report story', onPress: () => router.push({ pathname: '/report', params: { type: 'story', id: story.id } }) });
    if (canDelete) a.push({ label: mine || runsIt ? 'Delete story' : 'Delete story (moderator)', destructive: true, onPress: () => setConfirm(true) });
    return a;
  }, [mine, runsIt, canDelete, story]);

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

          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingHorizontal: 16, gap: 10 }} pointerEvents="box-none">
            {story.caption ? (
              <View pointerEvents="none" style={{ alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, maxWidth: 520 }}>
                <Text style={{ color: INK, fontSize: 17, lineHeight: 23, textAlign: 'center' }}>{story.caption}</Text>
              </View>
            ) : null}
            {error ? <Text style={{ color: '#FFB4A8', textAlign: 'center', marginTop: 8 }}>{error}</Text> : null}
            {note ? <Text accessibilityLiveRegion="polite" style={{ color: INK, textAlign: 'center' }}>{note}</Text> : null}
            {seesViewers ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowViewers(true)}
                style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)' }}>
                <Icon name={icons.person} size={18} color={INK} />
                <Text style={{ color: INK, fontWeight: '600' }}>
                  {viewers ? `${viewers.length} ${viewers.length === 1 ? 'view' : 'views'}${viewers.some((v) => v.liked) ? ` · ${viewers.filter((v) => v.liked).length} liked it` : ''}` : 'Views'}
                </Text>
              </Pressable>
            ) : null}
            {!mine ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', width: '100%', maxWidth: 520 }}>
                <TextInput
                  value={reply}
                  onChangeText={setReply}
                  onFocus={() => setTyping(true)}
                  onBlur={() => setTyping(false)}
                  onSubmitEditing={sendReply}
                  returnKeyType="send"
                  maxLength={500}
                  placeholder={`Reply to ${story.author?.display_name.split(' ')[0] ?? 'them'}…`}
                  placeholderTextColor="rgba(255,255,255,0.8)"
                  accessibilityLabel={`Reply to ${story.author?.display_name ?? 'this story'} in a message`}
                  style={{ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(0,0,0,0.45)', color: INK, fontSize: 16, paddingHorizontal: 16, outlineWidth: 0 }}
                />
                {reply.trim() ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Send reply" onPress={sendReply} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={icons.send} color={INK} />
                  </Pressable>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={liked ? 'Unlike this story' : 'Like this story'} accessibilityState={{ selected: liked }} onPress={toggleLike} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={liked ? icons.heartFill : icons.heart} size={26} color={liked ? '#FF6B6B' : INK} />
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </GestureDetector>

      <Modal visible={showViewers} transparent animationType="slide" onRequestClose={() => setShowViewers(false)}>
        <Pressable style={{ flex: 1, backgroundColor: colors.overlay }} onPress={() => setShowViewers(false)} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 16, maxHeight: '60%' }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700', fontSize: 17, padding: 16 }}>Seen by {viewers?.length ?? 0}</Text>
          <FlatList
            data={viewers ?? []}
            keyExtractor={(v) => v.user_id}
            ListEmptyComponent={<Text style={{ color: colors.muted, paddingHorizontal: 16, paddingBottom: 16 }}>No one yet. Views show up here for as long as the story is up.</Text>}
            renderItem={({ item: v }) => (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${v.display_name}${v.liked ? ', liked it' : ''}`}
                onPress={() => { setShowViewers(false); close(); router.push(`/user/${v.user_id}`); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 }}>
                <Avatar path={v.avatar_path} name={v.display_name} size={40} />
                <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' }}>{v.display_name}</Text>
                {v.liked ? <Icon name={icons.heartFill} size={18} color={colors.danger} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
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
