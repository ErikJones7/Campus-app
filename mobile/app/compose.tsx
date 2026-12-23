import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { SharedCard } from '@/components/SharedCard';
import { Text, TextInput } from '@/components/Text';
import { Chip, ErrorText, Icon, icons, useDiscardGuard, type IconName } from '@/components/ui';
import { colors, fonts, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadGame, myMemberships } from '@/lib/groups';
import { uploadImage, uploadMedia, type Bucket } from '@/lib/images';
import { cropPhoto, fileSizeLabel, MAX_VIDEO, pickFile, pickFromLibrary, takeWithCamera, useLatestPhoto, videoPoster, type PickedFile } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Group, Post, PostKind } from '@/lib/types';
import { goBack } from '@/lib/nav';

type Attach =
  | { kind: 'images'; items: { uri: string; aspect: number }[] }
  | { kind: 'video'; uri: string; mimeType?: string | null; poster: string }
  | { kind: 'file'; file: PickedFile }
  | null;

type Target = { id: string | null; name: string; kind: Group['kind'] | null; officer: boolean; friends?: boolean; group?: Pick<Group, 'id' | 'name' | 'kind' | 'code' | 'avatar_path' | 'verified'> | null };

// New post. The attach toolbar sits right above the keyboard, within thumb reach.
export default function Compose() {
  const { profile, school } = useSession();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ groupId?: string; groupName?: string; groupKind?: Group['kind']; leader?: string; eventId?: string; gameId?: string }>();
  const campus: Target = { id: null, name: school?.short_name || school?.name || 'Campus', kind: null, officer: false };
  const friendsOnly: Target = { id: null, name: 'Friends', kind: null, officer: false, friends: true };
  const same = (a: Target, b: Target) => a.id === b.id && !!a.friends === !!b.friends;
  const [target, setTarget] = useState<Target>(params.groupId ? { id: params.groupId, name: params.groupName ?? 'Page', kind: params.groupKind ?? null, officer: !!params.leader } : campus);
  const [targets, setTargets] = useState<Target[]>([]);
  const [chooser, setChooser] = useState(false);
  const [kind, setKind] = useState<PostKind>('post');
  const [body, setBody] = useState('');
  const [attach, setAttach] = useState<Attach>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [about, setAbout] = useState<Pick<Post, 'event' | 'game'> | null>(null);
  const latest = useLatestPhoto();
  const dirty = !!body.trim() || !!attach;
  const { dialog, leave } = useDiscardGuard(dirty && !busy, "Your post hasn't been shared yet.");

  // Opened from an event or a game: that goes along as a card with its real date and place.
  useEffect(() => {
    if (params.eventId) {
      supabase.from('events').select('id, title, starts_at, location, canceled').eq('id', params.eventId).maybeSingle().then(({ data }) => data && setAbout({ event: data as unknown as Post['event'] }));
    } else if (params.gameId) loadGame(params.gameId).then((g) => g && setAbout({ game: g as unknown as Post['game'] })).catch(() => {});
  }, [params.eventId, params.gameId]);

  // Everywhere you can post: the whole campus, your class year, and every page you're on.
  useEffect(() => {
    if (!profile) return;
    (async () => {
      const mine = await myMemberships(profile.id);
      const list: Target[] = mine
        .filter((m) => m.group && m.group.kind !== 'year')
        .map((m) => ({ id: m.group_id, name: m.group!.name, kind: m.group!.kind, officer: m.role !== 'member', group: m.group }));
      if (profile.class_year) {
        const { data } = await supabase.from('groups').select('id, name, kind, code, avatar_path, verified').eq('school_id', profile.school_id).eq('kind', 'year').eq('class_year', profile.class_year).maybeSingle();
        if (data) list.unshift({ id: data.id, name: data.name, kind: 'year', officer: mine.some((m) => m.group_id === data.id && m.role !== 'member'), group: data });
      }
      setTargets(list);
    })().catch(() => {});
  }, [profile]);

  const kinds: { key: PostKind; label: string }[] = [{ key: 'post', label: 'Post' }];
  if (target.kind === 'class' || target.kind === 'year') kinds.push({ key: 'question', label: 'Question' }, { key: 'note', label: 'Notes' });
  if (target.id && target.officer) kinds.push({ key: 'announcement', label: 'Announcement' });
  useEffect(() => {
    if (!kinds.some((k) => k.key === kind)) setKind('post');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const pageOf = target.group ?? targets.find((t) => t.id === target.id)?.group;
  const images = attach?.kind === 'images' ? attach.items : [];
  const canAddPhoto = !attach || (attach.kind === 'images' && images.length < 4);

  async function guarded(label: string, fn: () => Promise<void>) {
    setError(null);
    setOpening(label);
    try {
      await fn();
    } catch (e) {
      const m = (e as Error)?.message;
      setError(m === 'camera_permission' ? 'Allow camera access in Settings to take a photo.' : m === 'file_too_big' ? 'Files can be up to 10 MB.' : m === 'file_type' ? 'You can attach PDFs, Word, PowerPoint, Excel and text files.' : friendlyError(e));
    } finally {
      setOpening(null);
    }
  }

  async function addPhotos(list: { uri: string; width?: number; height?: number }[]) {
    const out = [...images];
    const total = Math.min(4, images.length + list.length);
    for (const [i, p] of list.entries()) {
      if (out.length >= 4) break;
      const c = await cropPhoto(p, 'post', { aspect: out[0]?.aspect, title: total > 1 ? `Photo ${images.length + i + 1} of ${total}` : undefined });
      if (c) out.push({ uri: c.uri, aspect: out[0]?.aspect ?? c.width / c.height });
    }
    if (out.length) setAttach({ kind: 'images', items: out });
  }

  const pickPhotos = () =>
    guarded('photo', async () => {
      const picked = await pickFromLibrary({ multiple: 4 - images.length });
      await addPhotos(picked);
    });
  const camera = () =>
    guarded('camera', async () => {
      const p = await takeWithCamera();
      if (p) await addPhotos([p]);
    });
  const pickVideo = () =>
    guarded('video', async () => {
      const [v] = await pickFromLibrary({ images: false, video: true });
      if (!v) return;
      if ((v.duration ?? 0) > 61_000) throw new Error('Videos can be up to 60 seconds.');
      const blob = await (await fetch(v.uri)).blob();
      if (blob.size > MAX_VIDEO) throw new Error('That video is too large. Try a shorter one.');
      setAttach({ kind: 'video', uri: v.uri, mimeType: v.mimeType, poster: await videoPoster(v.uri) });
    });
  const attachFile = () =>
    guarded('file', async () => {
      const f = await pickFile();
      if (f) setAttach({ kind: 'file', file: f });
    });

  const empty = !dirty && !about;

  async function post() {
    setError(null);
    if (empty) return setError('Write something or attach something.');
    setBusy(true);
    const uploaded: { bucket: Bucket; path: string }[] = [];
    const up = async (bucket: Bucket, uri: string, type?: string | null, aspect?: number) => {
      const path = await uploadMedia(bucket, profile!.school_id, profile!.id, uri, type, aspect);
      uploaded.push({ bucket, path });
      return path;
    };
    try {
      const row: Record<string, unknown> = { body: body.trim(), image_paths: [], group_id: target.id, kind, audience: target.friends ? 'friends' : 'campus', event_id: about?.event?.id ?? null, game_id: about?.game?.id ?? null };
      if (attach?.kind === 'images') {
        const paths: string[] = [];
        for (const img of attach.items) paths.push(await up('post-images', img.uri, 'image/jpeg', img.aspect));
        row.image_paths = paths;
      } else if (attach?.kind === 'video') {
        row.video_path = await up('post-videos', attach.uri, attach.mimeType || 'video/mp4');
        row.video_poster_path = await uploadImage('post-images', profile!.school_id, profile!.id, attach.poster, 'image/jpeg').then((p) => (uploaded.push({ bucket: 'post-images', path: p }), p));
      } else if (attach?.kind === 'file') {
        row.file_path = await up('post-files', attach.file.uri, attach.file.mimeType);
        row.file_name = attach.file.name;
        row.file_size = attach.file.size || null;
      }
      const { error } = await supabase.from('posts').insert(row);
      if (error) throw error;
      leave(goBack);
    } catch (e) {
      for (const u of uploaded) await supabase.storage.from(u.bucket).remove([u.path]);
      setError(e instanceof Error && !('code' in e) ? e.message : friendlyError(e));
      setBusy(false);
    }
  }

  // Announcements speak for the page and notify people; every other post is from you.
  const asPage = kind === 'announcement' && !!target.id;
  const from = asPage
    ? `From ${target.name}. ${target.kind === 'year' ? 'Everyone in the class' : 'Everyone who follows or belongs to it'} gets a notification.`
    : target.id && target.officer ? 'From you, not the page. Pick Announcement to speak for the page.' : null;
  const placeholder = kind === 'question' ? 'Do we have a test tomorrow?' : kind === 'note' ? 'Share notes. Attach a photo or a PDF.' : target.id ? 'Write something…' : 'What’s happening?';
  const tools: { key: string; label: string; icon: IconName; onPress: () => void; disabled: boolean; thumb?: string | null }[] = [
    { key: 'photo', label: 'Add photos', icon: icons.photo, onPress: pickPhotos, disabled: !canAddPhoto, thumb: latest.uri },
    { key: 'camera', label: 'Take a photo', icon: icons.camera, onPress: camera, disabled: !canAddPhoto || Platform.OS === 'web' },
    { key: 'video', label: 'Add a video', icon: icons.video, onPress: pickVideo, disabled: !!attach },
    { key: 'file', label: 'Attach a file', icon: icons.file, onPress: attachFile, disabled: !!attach },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(3) }}>
        <Pressable accessibilityRole="button" onPress={goBack} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: space(1) }}>
          <Text style={{ color: colors.text, fontSize: 16 }}>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: empty || busy }}
          onPress={post}
          disabled={empty || busy}
          style={{ minHeight: 38, minWidth: 76, paddingHorizontal: space(5), borderRadius: 999, backgroundColor: colors.primary, opacity: empty ? 0.45 : 1, alignItems: 'center', justifyContent: 'center' }}
        >
          {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={{ color: colors.primaryText, fontFamily: fonts.text[700], fontSize: 15 }}>Post</Text>}
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space(4), paddingTop: space(2) }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          {asPage && pageOf ? <GroupAvatar group={pageOf} size={42} round /> : <Avatar path={profile?.avatar_path} name={profile?.display_name} size={42} />}
          <View style={{ flex: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Posting to ${target.name}. Change`}
              onPress={() => setChooser(true)}
              style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: space(3), minHeight: 32, marginBottom: space(2) }}
            >
              <Text style={{ color: colors.primary, fontSize: 13, fontFamily: fonts.text[600] }}>{target.id ? target.name : target.friends ? 'Friends only' : `${target.name} · everyone`}</Text>
              <Icon name={icons.chevronDown} size={16} color={colors.primary} />
            </Pressable>
            {kinds.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) }}>
                {kinds.map((k) => (
                  <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
                ))}
              </View>
            ) : null}
            {from ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: space(2) }}>{from}</Text> : null}
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={placeholder}
              placeholderTextColor={colors.muted}
              accessibilityLabel="Post text"
              multiline
              maxLength={5000}
              autoFocus
              style={{ fontSize: 19, lineHeight: 26, color: colors.text, minHeight: 100, textAlignVertical: 'top', paddingTop: 0, outlineWidth: 0, outlineStyle: 'none' } as object}
            />
            {about ? <SharedCard event={about.event} game={about.game} link={false} /> : null}
            <Attachment attach={attach} onRemove={(i) => (attach?.kind === 'images' && attach.items.length > 1 && i !== undefined ? setAttach({ kind: 'images', items: attach.items.filter((_, j) => j !== i) }) : setAttach(null))} />
            <ErrorText>{error}</ErrorText>
          </View>
        </View>
      </ScrollView>

      {/* Attach toolbar: pinned above the keyboard. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(2), paddingTop: space(1), paddingBottom: Math.max(space(1), insets.bottom), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg }}>
        {tools.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityState={{ disabled: t.disabled, busy: opening === t.key }}
            onPress={t.onPress}
            disabled={t.disabled || !!opening}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: t.disabled ? 0.35 : 1 }}
          >
            {opening === t.key ? (
              <ActivityIndicator color={colors.primary} />
            ) : t.thumb ? (
              <Image source={{ uri: t.thumb }} style={{ width: 30, height: 30, borderRadius: 7, borderWidth: 1.5, borderColor: colors.primary }} contentFit="cover" />
            ) : (
              <Icon name={t.icon} color={colors.primary} />
            )}
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Text style={{ color: body.length > 4800 ? colors.warning : colors.muted, fontSize: 13, fontVariant: ['tabular-nums'], paddingRight: space(2) }}>{body.length ? `${body.length} / 5000` : ''}</Text>
      </View>

      <Modal visible={chooser} transparent animationType="slide" onRequestClose={() => setChooser(false)}>
        <Pressable style={{ flex: 1, backgroundColor: colors.overlay }} onPress={() => setChooser(false)} accessibilityLabel="Close" />
        <View style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + space(4), maxHeight: '70%' }}>
          <Text style={{ textAlign: 'center', color: colors.muted, paddingVertical: space(3), fontSize: 13 }}>Post to</Text>
          <ScrollView>
            {[campus, friendsOnly, ...targets].map((t) => (
              <Pressable
                key={t.id ?? (t.friends ? 'friends' : 'campus')}
                accessibilityRole="radio"
                accessibilityState={{ checked: same(target, t) }}
                onPress={() => {
                  setTarget(t);
                  setChooser(false);
                }}
                style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(5) }}
              >
                {t.group ? <GroupAvatar group={t.group} size={36} round /> : <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={t.friends ? icons.friends : icons.megaphone} size={20} color={colors.primary} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontFamily: fonts.text[600], fontSize: 15 }}>{t.name}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{t.id ? (t.kind === 'year' ? 'Only your class year' : 'Shows on the page and the Following tab') : t.friends ? 'Only your friends, in their Friends tab' : 'Everyone at your school'}</Text>
                </View>
                {same(target, t) ? <Icon name={icons.check} color={colors.primary} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
      {dialog}
    </KeyboardAvoidingView>
  );
}

function Attachment({ attach, onRemove }: { attach: Attach; onRemove: (i?: number) => void }) {
  if (!attach) return null;
  const remove = (label: string, i?: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onRemove(i)} style={{ position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icons.close} size={14} color="#fff" />
    </Pressable>
  );
  if (attach.kind === 'images') {
    const one = attach.items.length === 1;
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space(3) }}>
        {attach.items.map((img, i) => (
          <View key={img.uri} style={{ width: one ? '80%' : '48%', aspectRatio: img.aspect }}>
            <Image source={{ uri: img.uri }} accessibilityLabel={`Selected photo ${i + 1}`} style={{ width: '100%', height: '100%', borderRadius: radius }} />
            {remove('Remove photo', i)}
          </View>
        ))}
      </View>
    );
  }
  if (attach.kind === 'video') {
    return (
      <View style={{ width: '80%', aspectRatio: 4 / 5, marginTop: space(3) }}>
        <Image source={{ uri: attach.poster }} accessibilityLabel="Selected video" style={{ width: '100%', height: '100%', borderRadius: radius, backgroundColor: '#000' }} contentFit="cover" />
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.play} color="#fff" />
          </View>
        </View>
        {remove('Remove video')}
      </View>
    );
  }
  return (
    <View style={{ marginTop: space(3), flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
      <Icon name={icons.file} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontFamily: fonts.text[600] }}>
          {attach.file.name}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{fileSizeLabel(attach.file.size)}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Remove file" onPress={() => onRemove()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.close} size={16} color={colors.muted} />
      </Pressable>
    </View>
  );
}
