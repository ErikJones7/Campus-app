import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StatusBar, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar, VerifiedMark } from '@/components/Pages';
import { Text } from '@/components/Text';
import { ActionSheet, Confirm, Icon, icons } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useSignedUrls } from '@/lib/images';
import { isModerator, useSession } from '@/lib/session';
import { deleteStory, markSeen, openRail, timeAgoShort } from '@/lib/stories';

const SECONDS = 5;
// The viewer is always dark, like every story viewer, whatever the app theme.
const INK = '#FFFFFF';
const BG = '#0B0F0D';

export default function StoryViewer() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [rail, setRail] = useState(() => openRail());
  const [ownerIx, setOwnerIx] = useState(() => Math.max(0, openRail().findIndex((o) => o.key === key)));
  const [storyIx, setStoryIx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const started = useRef(Date.now());

  const owner = rail[ownerIx];
  const story = owner?.stories[storyIx];
  const [url] = useSignedUrls('post-images', [story?.image_path]);

  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then((on) => on && setPaused(true));
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  useEffect(() => {
    if (!story) return;
    markSeen(story.id);
    started.current = Date.now();
    setProgress(0);
  }, [story]);

  // Advance every few seconds unless paused (menu open, finger down, or a screen reader running).
  useEffect(() => {
    if (!story || paused || menu || confirm) return;
    const base = progress;
    started.current = Date.now();
    const t = setInterval(() => {
      const p = base + (Date.now() - started.current) / (SECONDS * 1000);
      if (p >= 1) {
        clearInterval(t);
        next();
      } else setProgress(p);
    }, 50);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story, paused, menu, confirm]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }
  function next() {
    if (!owner) return close();
    if (storyIx < owner.stories.length - 1) setStoryIx(storyIx + 1);
    else if (ownerIx < rail.length - 1) {
      setOwnerIx(ownerIx + 1);
      setStoryIx(0);
    } else close();
  }
  function prev() {
    if (storyIx > 0) setStoryIx(storyIx - 1);
    else if (ownerIx > 0) {
      setOwnerIx(ownerIx - 1);
      setStoryIx(rail[ownerIx - 1].stories.length - 1);
    } else setProgress(0);
  }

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
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar barStyle="light-content" />
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          contentFit="contain"
          transition={reduceMotion ? 0 : 150}
          accessibilityLabel={story.caption ? `Story photo: ${story.caption}` : `Story photo from ${posterName}`}
        />
      ) : null}

      {/* Tap left for back, right for next; hold to pause. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous" style={{ flex: 1 }} onPress={prev} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} />
        <Pressable accessibilityRole="button" accessibilityLabel="Next" style={{ flex: 2 }} onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} />
      </View>

      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10 }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', gap: 4 }} accessible accessibilityLabel={`Story ${storyIx + 1} of ${owner.stories.length}`}>
          {owner.stories.map((s, i) => (
            <View key={s.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' }}>
              <View style={{ height: 3, backgroundColor: INK, width: `${i < storyIx ? 100 : i === storyIx ? Math.round(progress * 100) : 0}%` }} />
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
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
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

      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm visible={confirm} title="Delete this story?" body="It disappears for everyone right away." confirmLabel="Delete" destructive onCancel={() => setConfirm(false)} onConfirm={remove} />
    </View>
  );
}
