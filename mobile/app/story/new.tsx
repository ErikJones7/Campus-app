import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraMode, type CameraType } from 'expo-camera';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, TextInput as RNTextInput, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useRotationGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { BASE_SIZE, fontFamily, OverlayLabel, pillInk, pillPadding, STORY_COLORS, STORY_FONTS, StoryCanvas, useStoryFonts, wrapWidth, type Overlay } from '@/components/StoryCanvas';
import { categoryForKind, plainTemplate, TEMPLATE_CATEGORIES, TemplateArt, templateInk, TEMPLATES, templateTexts, type TemplateCategory } from '@/components/StoryTemplates';
import { Text } from '@/components/Text';
import { Confirm, Icon, icons, useDiscardGuard } from '@/components/ui';
import { fonts } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { myMemberships, runsPage } from '@/lib/groups';
import { centerCrop, cropPhoto, MAX_VIDEO, pickFromLibrary, useLatestPhoto, videoPoster } from '@/lib/media';
import { useSession } from '@/lib/session';
import { postStory, type StoryMedia } from '@/lib/stories';
import type { Membership, StoryAudience } from '@/lib/types';
import { goBack } from '@/lib/nav';

// Stories: the camera opens first. Bottom left opens your camera roll or the templates.
// After choosing a photo, video or template you add text (fonts, colors, drag, twist, pinch).
// Only on the last step do you choose who sees it.

const BG = '#000';
const INK = '#fff';
type Step = 'capture' | 'edit' | 'share';
type Media = (StoryMedia & { previewUri?: string }) | null;

export default function NewStory() {
  const params = useLocalSearchParams<{ audience?: StoryAudience; group?: string }>();
  const { profile, school } = useSession();
  const insets = useSafeAreaInsets();
  const { width: sw, height: sh } = useWindowDimensions();
  const fontsReady = useStoryFonts();
  const [step, setStep] = useState<Step>('capture');
  const [media, setMedia] = useState<Media>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [pages, setPages] = useState<Membership[]>([]);
  const [asGroup, setAsGroup] = useState<string | null>(params.group ?? null);
  const [audience, setAudience] = useState<StoryAudience>(params.audience === 'campus' ? 'campus' : 'friends');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The pages this student runs. If they can't load, the last step says so instead of leaving them out.
  const [pagesFailed, setPagesFailed] = useState(false);
  const loadPages = useCallback(() => {
    if (!profile) return;
    setPagesFailed(false);
    myMemberships(profile.id)
      .then((m) => setPages(m.filter((x) => runsPage(x) && x.group && x.group.kind !== 'class')))
      .catch(() => setPagesFailed(true));
  }, [profile]);
  useEffect(() => { loadPages(); }, [loadPages]);
  const guard = useDiscardGuard(!!media, 'Your story will be lost.');

  const page = pages.find((p) => p.group_id === asGroup)?.group ?? null;
  const posterName = page?.name ?? profile?.display_name ?? '';
  // The canvas: as large a 9:16 story as fits between the top and bottom bars.
  const fit = (bars: number) => Math.min(sw, ((sh - insets.top - insets.bottom - bars) * 9) / 16);
  const cw = fit(140);
  const ch = (cw * 16) / 9;
  const camera = fit(214); // the camera step has taller bars

  function close() {
    if (router.canGoBack()) goBack();
    else router.replace('/');
  }

  async function choose(m: Media) {
    setError(null);
    if (m?.kind === 'template') {
      // The template's words become ordinary text, so they can be changed, moved or removed.
      setOverlays(templateTexts(m.template, posterName).map((t, i) => ({ id: `t${i}-${Math.random().toString(36).slice(2, 7)}`, bg: false, x: 0.5, rotation: 0, ...t })));
      m = { ...m, template: plainTemplate(m.template) };
    }
    setMedia(m);
    setStep('edit');
  }

  async function fromLibrary() {
    setError(null);
    try {
      const [p] = await pickFromLibrary({ video: true });
      if (!p) return;
      if (p.kind === 'video') {
        if ((p.duration ?? 0) > 61_000) return setError('Videos can be up to 60 seconds.');
        const size = await fileSize(p.uri);
        if (size > MAX_VIDEO) return setError('That video is too large. Try a shorter one.');
        const poster = await videoPoster(p.uri);
        return choose({ kind: 'video', uri: p.uri, mimeType: p.mimeType, posterUri: poster });
      }
      const c = await cropPhoto(p, 'story');
      if (c) choose({ kind: 'image', uri: c.uri, mimeType: 'image/jpeg' });
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function share() {
    if (!media || !profile || !school) return;
    setBusy(true);
    setError(null);
    try {
      await postStory({ schoolId: school.id, userId: profile.id, media, overlays, audience, groupId: asGroup });
      guard.leave(close);
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: BG, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <StatusBar barStyle="light-content" />
      {step === 'capture' ? (
        <CaptureStep
          width={camera}
          height={(camera * 16) / 9}
          forName={page?.name}
          onClose={close}
          onLibrary={fromLibrary}
          onTemplates={() => setTemplatesOpen(true)}
          onPhoto={async (p) => {
            try {
              const c = await centerCrop(p, 'story');
              choose({ kind: 'image', uri: c.uri, mimeType: 'image/jpeg' });
            } catch (e) {
              setError(friendlyError(e));
            }
          }}
          onVideo={async (uri) => {
            try {
              const poster = await videoPoster(uri);
              choose({ kind: 'video', uri, mimeType: 'video/mp4', posterUri: poster });
            } catch (e) {
              setError(friendlyError(e));
            }
          }}
          error={error}
        />
      ) : (
        <EditStep
          width={cw}
          height={ch}
          media={media!}
          posterName={posterName}
          overlays={overlays}
          setOverlays={setOverlays}
          fontsReady={fontsReady}
          onBack={() => {
            setStep('capture');
            setMedia(null);
            setOverlays([]);
          }}
          onNext={() => setStep('share')}
        />
      )}

      <TemplatePicker
        visible={templatesOpen}
        initial={categoryForKind(page?.kind)}
        name={posterName}
        onClose={() => setTemplatesOpen(false)}
        onPick={(id) => {
          setTemplatesOpen(false);
          choose({ kind: 'template', template: id });
        }}
      />

      <ShareSheet
        visible={step === 'share'}
        pages={pages}
        asGroup={asGroup}
        setAsGroup={setAsGroup}
        audience={audience}
        setAudience={setAudience}
        busy={busy}
        error={error}
        pagesFailed={pagesFailed}
        onRetryPages={loadPages}
        profileName={profile?.display_name ?? 'You'}
        profileAvatar={profile?.avatar_path ?? null}
        onBack={() => setStep('edit')}
        onShare={share}
      />
      {guard.dialog}
    </View>
  );
}

async function fileSize(uri: string) {
  try {
    const r = await fetch(uri);
    const b = await r.blob();
    return b.size;
  } catch {
    return 0;
  }
}

// ---------- Step 1: camera ----------
function CaptureStep({
  width,
  height,
  forName,
  onClose,
  onLibrary,
  onTemplates,
  onPhoto,
  onVideo,
  error,
}: {
  width: number;
  height: number;
  forName?: string;
  onClose: () => void;
  onLibrary: () => void;
  onTemplates: () => void;
  onPhoto: (p: { uri: string; width: number; height: number }) => void;
  onVideo: (uri: string) => void;
  error: string | null;
}) {
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const cam = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('back');
  const [mode, setMode] = useState<CameraMode>('picture');
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const latest = useLatestPhoto();

  // Ask for the camera as soon as the screen opens, so it's live by the time you look.
  useEffect(() => {
    if (camPerm && !camPerm.granted && camPerm.canAskAgain) requestCam();
  }, [camPerm, requestCam]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  async function shoot() {
    if (!cam.current || !ready) return;
    if (mode === 'picture') {
      const p = await cam.current.takePictureAsync({ quality: 0.85, skipProcessing: false });
      if (p) onPhoto({ uri: p.uri, width: p.width, height: p.height });
      return;
    }
    if (recording) {
      cam.current.stopRecording();
      return;
    }
    if (!micPerm?.granted) {
      const r = await requestMic();
      if (!r.granted) return;
    }
    setSeconds(0);
    setRecording(true);
    const res = await cam.current.recordAsync({ maxDuration: 60 });
    setRecording(false);
    if (res?.uri) onVideo(res.uri);
  }

  const granted = !!camPerm?.granted;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icons.close} color={INK} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text accessibilityRole="header" style={{ color: INK, fontFamily: fonts.text[600], fontSize: 16 }}>New story</Text>
          {forName ? <Text numberOfLines={1} style={{ color: '#bbb', fontSize: 13 }}>for {forName}</Text> : null}
        </View>
        <View style={{ width: 44 }} />
      </View>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width, height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }}>
          {granted ? (
            <CameraView ref={cam} style={{ position: 'absolute', inset: 0 }} facing={facing} mirror={facing === 'front'} mode={mode} onCameraReady={() => setReady(true)} mute={false} />
          ) : (
            <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
              <Icon name={icons.camera} size={36} color="#aaa" />
              <Text style={{ color: '#ddd', textAlign: 'center', fontSize: 15, lineHeight: 21 }}>
                {camPerm && !camPerm.canAskAgain
                  ? 'Camera access is off. Turn it on in Settings, or pick from your camera roll or a template below.'
                  : 'Allow camera access to take a photo or video. You can also pick from your camera roll or a template.'}
              </Text>
              {camPerm?.canAskAgain !== false ? (
                <Pressable accessibilityRole="button" onPress={requestCam} style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: INK, justifyContent: 'center' }}>
                  <Text style={{ color: '#000', fontFamily: fonts.text[600] }}>Allow camera</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          {recording ? (
            <View style={{ position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: '#E5484D', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: INK, fontFamily: fonts.text[600], fontVariant: ['tabular-nums'] }}>{`0:${String(seconds).padStart(2, '0')} / 1:00`}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {error ? <Text style={{ color: '#FFB4A8', textAlign: 'center', marginTop: 6 }}>{error}</Text> : null}

      {granted ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: 8 }}>
          {(['picture', 'video'] as const).map((m) => (
            <Pressable key={m} accessibilityRole="button" accessibilityState={{ selected: mode === m }} disabled={recording} onPress={() => setMode(m)} style={{ minHeight: 32, justifyContent: 'center' }}>
              <Text style={{ color: mode === m ? '#F2994A' : '#bbb', fontFamily: fonts.text[600], fontSize: 14 }}>{m === 'picture' ? 'Photo' : 'Video'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ height: 96, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, width: 110 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Camera roll" onPress={onLibrary} style={{ width: 44, height: 44, borderRadius: 10, borderWidth: 2, borderColor: INK, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            {latest.uri ? <Image source={{ uri: latest.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name={icons.photo} color={INK} size={22} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Templates" onPress={onTemplates} style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: '#222', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: INK, fontFamily: fonts.display[700], fontSize: 16 }}>Aa</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'picture' ? 'Take photo' : recording ? 'Stop recording' : 'Record video'}
          disabled={!granted || !ready}
          onPress={shoot}
          style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 4, borderColor: INK, alignItems: 'center', justifyContent: 'center', opacity: granted ? 1 : 0.4 }}
        >
          <View style={{ width: recording ? 28 : 58, height: recording ? 28 : 58, borderRadius: recording ? 6 : 29, backgroundColor: mode === 'video' ? '#E5484D' : INK }} />
        </Pressable>
        <View style={{ width: 110, alignItems: 'flex-end' }}>
          {granted ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Flip camera" disabled={recording} onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#222', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.repost} color={INK} size={22} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

// ---------- Step 2: text ----------
function EditStep({
  width,
  height,
  media,
  posterName,
  overlays,
  setOverlays,
  fontsReady,
  onBack,
  onNext,
}: {
  width: number;
  height: number;
  media: NonNullable<Media>;
  posterName: string;
  overlays: Overlay[];
  setOverlays: (o: Overlay[]) => void;
  fontsReady: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const [editing, setEditing] = useState<Overlay | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [startOver, setStartOver] = useState(false);

  function addText() {
    const onTemplate = media.kind === 'template';
    // Start new text in the first spot that has none yet.
    const free = [0.4, 0.22, 0.72, 0.86, 0.12, 0.58].find((y) => !overlays.some((o) => Math.abs(o.y - y) < 0.1)) ?? 0.4;
    setEditing({
      id: Math.random().toString(36).slice(2), text: '', font: 'grotesk',
      color: onTemplate ? templateInk(media.template) : '#FFFFFF', bg: false,
      x: 0.5, y: free, size: BASE_SIZE, rotation: 0,
    });
  }
  function saveEditing() {
    if (!editing) return;
    const rest = overlays.filter((o) => o.id !== editing.id);
    // Very long text shrinks so all of it stays on the story. The lines still break in the same place.
    const most = Math.min(0.3, 1.5 / (textLines(editing.text) * 1.2));
    const done = { ...editing, size: Math.min(editing.size, most), y: Math.min(0.92, Math.max(0.08, editing.y)) };
    if (textLines(done.text) > 5) done.y = Math.min(0.55, Math.max(0.48, done.y));
    setOverlays(editing.text.trim() ? [...rest, done] : rest);
    setSelectedId(editing.text.trim() ? editing.id : null);
    setEditing(null);
  }
  function update(id: string, patch: Partial<Overlay>) {
    setOverlays(overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Start over" onPress={() => (overlays.length ? setStartOver(true) : onBack())} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icons.close} color={INK} />
        </Pressable>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width, height, borderRadius: 16, overflow: 'hidden' }}>
          <StoryCanvas
            width={width}
            imageUri={media.kind === 'image' ? media.uri : null}
            videoUri={media.kind === 'video' ? media.uri : null}
            posterUri={media.kind === 'video' ? media.posterUri : null}
            template={media.kind === 'template' ? media.template : null}
            templateName={posterName}
            overlays={[]}
            muted
          />
          {fontsReady
            ? [...overlays.filter((o) => o.id !== selectedId), ...overlays.filter((o) => o.id === selectedId)]
                .filter((o) => o.id !== editing?.id)
                .map((o) => (
                  <EditableText
                    key={o.id}
                    o={o}
                    width={width}
                    height={height}
                    selected={o.id === selectedId}
                    onChange={(p) => update(o.id, p)}
                    onSelect={() => setSelectedId(o.id)}
                    onEdit={() => setEditing(overlays.find((x) => x.id === o.id) ?? o)}
                    onDeselect={() => setSelectedId(null)}
                  />
                ))
            : null}
          {/* Side bar: tools sit on the right edge of the story, within thumb reach. */}
          <View style={{ position: 'absolute', top: 12, right: 10, gap: 12, alignItems: 'center' }} pointerEvents="box-none">
            <Pressable accessibilityRole="button" accessibilityLabel="Add text" onPress={() => { setSelectedId(null); addText(); }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: INK, fontFamily: fonts.display[700], fontSize: 18 }}>Aa</Text>
            </Pressable>
          </View>
        </View>
      </View>
      <View style={{ height: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <Text style={{ color: '#aaa', fontSize: 13, flex: 1 }}>{selectedId ? 'Two fingers anywhere to resize or rotate. Tap the text to edit.' : overlays.length ? 'Tap text to select it.' : 'Tap Aa to add text, or go on without it.'}</Text>
        <Pressable accessibilityRole="button" onPress={onNext} style={{ minHeight: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: INK, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: '#000', fontFamily: fonts.text[700], fontSize: 16 }}>Next</Text>
          <Icon name={icons.chevron} color="#000" size={18} />
        </Pressable>
      </View>

      <Confirm visible={startOver} title="Start over?" body="This picture and its text will be lost." confirmLabel="Start over" cancelLabel="Keep editing" destructive onCancel={() => setStartOver(false)} onConfirm={() => { setStartOver(false); onBack(); }} />
      <TextEditor
        value={editing}
        onChange={setEditing}
        onDone={saveEditing}
        onDelete={() => {
          if (editing) setOverlays(overlays.filter((o) => o.id !== editing.id));
          setEditing(null);
        }}
      />
    </View>
  );
}

// About how many lines this text takes at its wrap width (roughly 19 characters a line).
function textLines(t: string) {
  return t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 19)), 0);
}

// One text on the story. Tap it to select it: a box appears, then drag it, or use two fingers
// anywhere on the story to resize and rotate it. Tap the selected text again to edit it; tap
// anywhere else to put the box away.
function EditableText({ o, width, height, selected, onChange, onSelect, onEdit, onDeselect }: {
  o: Overlay; width: number; height: number; selected: boolean;
  onChange: (p: Partial<Overlay>) => void; onSelect: () => void; onEdit: () => void; onDeselect: () => void;
}) {
  const x = useSharedValue(o.x * width);
  const y = useSharedValue(o.y * height);
  const size = useSharedValue(o.size);
  const rot = useSharedValue(o.rotation);
  const box = useSharedValue({ w: 0, h: 0 });
  const start = useSharedValue({ x: 0, y: 0, size: 0, rot: 0 });

  const commit = (nx: number, ny: number, ns: number, nr: number) => onChange({ x: nx, y: ny, size: ns, rotation: nr });

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      start.value = { ...start.value, x: x.value, y: y.value };
    },
    onActivate: () => {
      'worklet';
      if (!selected) runOnJS(onSelect)();
    },
    onUpdate: (e) => {
      'worklet';
      x.value = Math.min(width, Math.max(0, start.value.x + e.translationX));
      y.value = Math.min(height, Math.max(0, start.value.y + e.translationY));
    },
    onDeactivate: () => {
      'worklet';
      runOnJS(commit)(x.value / width, y.value / height, size.value, rot.value);
    },
  });
  const pinch = usePinchGesture({
    onBegin: () => {
      'worklet';
      start.value = { ...start.value, size: size.value };
    },
    onUpdate: (e) => {
      'worklet';
      size.value = Math.min(0.3, Math.max(0.03, start.value.size * e.scale));
    },
    onDeactivate: () => {
      'worklet';
      runOnJS(commit)(x.value / width, y.value / height, size.value, rot.value);
    },
  });
  const rotate = useRotationGesture({
    onBegin: () => {
      'worklet';
      start.value = { ...start.value, rot: rot.value };
    },
    onUpdate: (e) => {
      'worklet';
      rot.value = start.value.rot + e.rotation;
    },
    onDeactivate: () => {
      'worklet';
      runOnJS(commit)(x.value / width, y.value / height, size.value, rot.value);
    },
  });
  // Unselected: a tap selects. Selected: the whole story listens, so two fingers work anywhere.
  const tapText = useTapGesture({
    onDeactivate: () => {
      'worklet';
      runOnJS(onSelect)();
    },
  });
  const tapLayer = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      // Was the tap on the selected text (allowing for its size and a little slack)?
      const k = size.value / o.size;
      const dx = e.x - x.value;
      const dy = e.y - y.value;
      const c = Math.cos(-rot.value);
      const sn = Math.sin(-rot.value);
      const lx = dx * c - dy * sn;
      const ly = dx * sn + dy * c;
      const hit = Math.abs(lx) <= (box.value.w * k) / 2 + 16 && Math.abs(ly) <= (box.value.h * k) / 2 + 16;
      runOnJS(hit ? onEdit : onDeselect)();
    },
  });
  const textGesture = useSimultaneousGestures(pan, tapText);
  const layerGesture = useSimultaneousGestures(pan, pinch, rotate, tapLayer);

  // The same wrap width as the posted story, plus room for the selection box.
  const wrap = wrapWidth(o.size * width) + 2 * 9.5;
  const style = useAnimatedStyle(() => ({
    position: 'absolute',
    left: x.value - wrap / 2,
    top: y.value,
    transform: [{ translateY: '-50%' }, { rotate: `${rot.value}rad` }],
  }));
  const textScale = useAnimatedStyle(() => ({ transform: [{ scale: size.value / o.size }] }));
  // The box stays a thin line however big the text gets.
  const boxStyle = useAnimatedStyle(() => ({ borderWidth: 1.5 / (size.value / o.size) }));

  const label = (
    <Animated.View style={[style, { width: wrap, alignItems: 'center' }]} pointerEvents={selected ? 'none' : 'auto'} accessible accessibilityRole="button" accessibilityLabel={`Text: ${o.text}. ${selected ? 'Selected.' : 'Tap to select.'}`}>
      <Animated.View style={textScale}>
        <Animated.View
          onLayout={(e) => (box.value = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          style={[{ padding: 8, borderRadius: 8, borderStyle: 'dashed', borderColor: selected ? 'rgba(255,255,255,0.95)' : 'transparent' }, selected ? boxStyle : { borderWidth: 1.5 }]}
        >
          <OverlayLabel o={o} fontSize={o.size * width} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );

  if (!selected) return <GestureDetector gesture={textGesture}>{label}</GestureDetector>;
  return (
    <>
      {label}
      <GestureDetector gesture={layerGesture}>
        <View style={StyleSheet.absoluteFill} accessible accessibilityRole="button" accessibilityLabel="Selected text. Tap it to edit, or tap elsewhere to finish." accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={onEdit} />
      </GestureDetector>
    </>
  );
}

function TextEditor({ value, onChange, onDone, onDelete }: { value: Overlay | null; onChange: (o: Overlay) => void; onDone: () => void; onDelete: () => void }) {
  const insets = useSafeAreaInsets();
  const { width: sw } = useWindowDimensions();
  if (!value) return null;
  const set = (p: Partial<Overlay>) => onChange({ ...value, ...p });
  // Typed at the width it will have on the story, so the lines break in the same places.
  const wrap = Math.min(338, sw - 40);
  const fontSize = wrap / wrapWidth(1);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDone}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)' }}>
        <View style={{ height: 56 + insets.top, paddingTop: insets.top, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete text" onPress={onDelete} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.trash} color={INK} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={value.bg ? 'Remove background' : 'Add background'} onPress={() => set({ bg: !value.bg })} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: '#666', justifyContent: 'center' }}>
            <Text style={{ color: INK, fontFamily: fonts.text[600] }}>{value.bg ? 'Plain' : 'Highlight'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onDone} style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}>
            <Text style={{ color: '#F2994A', fontFamily: fonts.text[700], fontSize: 16 }}>Done</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}>
          <View style={value.bg ? { backgroundColor: value.color, borderRadius: fontSize * 0.35, paddingHorizontal: pillPadding(fontSize), paddingVertical: fontSize * 0.15 } : undefined}>
            <RNTextInput
              value={value.text}
              onChangeText={(t) => set({ text: t })}
              autoFocus
              multiline
              rows={Platform.OS === 'web' ? textLines(value.text) + 1 : undefined}
              maxLength={200}
              placeholder="Type something"
              placeholderTextColor="rgba(255,255,255,0.6)"
              accessibilityLabel="Story text"
              style={{
                color: value.bg ? pillInk(value.color) : value.color,
                fontFamily: fontFamily(value.font),
                fontSize,
                lineHeight: fontSize * 1.2,
                textAlign: 'center',
                width: value.bg ? wrap - 2 * pillPadding(fontSize) : wrap,
                padding: 0,
                outlineWidth: 0,
                outlineStyle: 'none',
                // Dark text gets a soft light glow so it stays readable over the dimmed editor.
                ...(!value.bg && pillInk(value.color) === '#FFFFFF' ? { textShadowColor: 'rgba(255,255,255,0.85)', textShadowRadius: 10 } : null),
              } as object}
            />
          </View>
          {value.text.length > 150 ? <Text accessibilityLiveRegion="polite" style={{ color: value.text.length >= 200 ? '#FFB4A8' : '#ccc', marginTop: 10, fontSize: 14 }}>{value.text.length >= 200 ? 'That’s the limit: 200 characters' : `${200 - value.text.length} left`}</Text> : null}
        </View>
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 10, alignItems: 'center' }} keyboardShouldPersistTaps="always">
          {STORY_FONTS.map((f) => (
            <Pressable
              key={f.key}
              accessibilityRole="button"
              accessibilityLabel={`${f.label} font`}
              accessibilityState={{ selected: value.font === f.key }}
              onPress={() => set({ font: f.key })}
              style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: value.font === f.key ? INK : 'rgba(255,255,255,0.15)' }}
            >
              <Text style={{ fontFamily: f.family, fontSize: 16, color: value.font === f.key ? '#000' : INK }}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 12, alignItems: 'center' }} keyboardShouldPersistTaps="always">
          {STORY_COLORS.map(({ value: c, name }) => (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityState={{ selected: value.color === c }}
              onPress={() => set({ color: c })}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: value.color === c ? 3 : 2, borderColor: value.color === c ? '#F2994A' : INK }}
            />
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Templates ----------
function TemplatePicker({ visible, initial, name, onClose, onPick }: { visible: boolean; initial: TemplateCategory; name: string; onClose: () => void; onPick: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [cat, setCat] = useState<TemplateCategory>(initial);
  useEffect(() => setCat(initial), [initial, visible]);
  const list = useMemo(() => TEMPLATES.filter((t) => t.category === cat), [cat]);
  const tw = Math.min(160, (Math.min(width, 560) - 48) / 3);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent>
      <View style={{ flex: 1, backgroundColor: '#0B0F0D', paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close templates" onPress={onClose} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.close} color={INK} />
          </Pressable>
          <Text accessibilityRole="header" style={{ color: INK, fontFamily: fonts.text[600], fontSize: 16 }}>
            Templates
          </Text>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
          {TEMPLATE_CATEGORIES.map((c) => (
            <Pressable key={c.key} accessibilityRole="tab" accessibilityState={{ selected: cat === c.key }} onPress={() => setCat(c.key)} style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', backgroundColor: cat === c.key ? INK : 'rgba(255,255,255,0.12)' }}>
              <Text style={{ color: cat === c.key ? '#000' : INK, fontFamily: fonts.text[600] }}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 24, justifyContent: 'center' }}>
          {list.map((t) => (
            <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`${t.label} template`} onPress={() => onPick(t.id)} style={{ borderRadius: 10, overflow: 'hidden' }}>
              <TemplateArt id={t.id} name={name} width={tw} />
              <Text style={{ color: '#ccc', fontSize: 12, textAlign: 'center', paddingVertical: 4 }}>{t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ---------- Step 3: who sees it ----------
function ShareSheet({
  visible,
  pages,
  asGroup,
  setAsGroup,
  audience,
  setAudience,
  busy,
  error,
  pagesFailed,
  onRetryPages,
  profileName,
  profileAvatar,
  onBack,
  onShare,
}: {
  visible: boolean;
  pages: Membership[];
  asGroup: string | null;
  setAsGroup: (g: string | null) => void;
  audience: StoryAudience;
  setAudience: (a: StoryAudience) => void;
  busy: boolean;
  error: string | null;
  pagesFailed: boolean;
  onRetryPages: () => void;
  profileName: string;
  profileAvatar: string | null;
  onBack: () => void;
  onShare: () => void;
}) {
  const insets = useSafeAreaInsets();
  const row = (selected: boolean) => ({
    minHeight: 56,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: selected ? 'rgba(242,153,74,0.18)' : 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: selected ? '#F2994A' : 'transparent',
  });
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!busy) onBack(); }}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} disabled={busy} onPress={onBack} accessibilityLabel="Back to editing" />
      <View style={{ backgroundColor: '#141A17', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: insets.bottom + 20, gap: 10 }} pointerEvents={busy ? 'none' : 'auto'}>
        {pagesFailed ? (
          <Pressable accessibilityRole="button" onPress={onRetryPages} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: '#FFB4A8' }}>Couldn’t load the pages you run. Tap to try again.</Text>
          </Pressable>
        ) : null}
        {pages.length ? (
          <>
            <Text style={{ color: '#aaa', fontSize: 13 }}>Post as</Text>
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: !asGroup }} onPress={() => setAsGroup(null)} style={row(!asGroup)}>
              <Avatar path={profileAvatar} name={profileName} size={32} />
              <Text style={{ color: INK, fontFamily: fonts.text[600], fontSize: 15 }}>{profileName}</Text>
            </Pressable>
            {pages.map((p) => (
              <Pressable key={p.group_id} accessibilityRole="radio" accessibilityState={{ checked: asGroup === p.group_id }} onPress={() => setAsGroup(p.group_id)} style={row(asGroup === p.group_id)}>
                <GroupAvatar group={p.group!} size={32} round />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: INK, fontFamily: fonts.text[600], fontSize: 15 }}>{p.group!.name}</Text>
                  <Text style={{ color: '#aaa', fontSize: 12 }}>{p.group!.kind === 'year' ? 'Official story · only your class year sees it' : 'Official story · everyone at your school'}</Text>
                </View>
              </Pressable>
            ))}
          </>
        ) : null}
        {!asGroup ? (
          <>
            <Text style={{ color: '#aaa', fontSize: 13, marginTop: pages.length ? 6 : 0 }}>Who can see it</Text>
            {(
              [
                ['friends', 'Friends', 'Only your friends'],
                ['campus', 'Whole campus', 'Everyone at your school'],
              ] as const
            ).map(([k, label, sub]) => (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: audience === k }} onPress={() => setAudience(k)} style={row(audience === k)}>
                <Icon name={k === 'friends' ? icons.friends : icons.grad} color={INK} size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: INK, fontFamily: fonts.text[600], fontSize: 15 }}>{label}</Text>
                  <Text style={{ color: '#aaa', fontSize: 12 }}>{sub}</Text>
                </View>
              </Pressable>
            ))}
          </>
        ) : null}
        {error ? <Text style={{ color: '#FFB4A8' }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={onShare} disabled={busy} style={{ minHeight: 52, borderRadius: 26, backgroundColor: '#F2994A', alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
          {busy ? <View style={{ flexDirection: 'row', gap: 10 }}><ActivityIndicator color="#1A1208" /><Text accessibilityLiveRegion="polite" style={{ color: '#1A1208', fontFamily: fonts.text[700], fontSize: 16 }}>Sharing…</Text></View> : <Text style={{ color: '#1A1208', fontFamily: fonts.text[700], fontSize: 16 }}>Share story</Text>}
        </Pressable>
      </View>
    </Modal>
  );
}
