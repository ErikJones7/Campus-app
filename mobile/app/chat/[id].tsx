import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { LibraryThumb } from '@/components/LibraryThumb';
import { GroupAvatar } from '@/components/Pages';
import { Text, TextInput } from '@/components/Text';
import { ActionSheet, Button, Confirm, ErrorText, Icon, icons, LoadFailed, type SheetAction } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import {
  loadChat, loadMembers, loadMessages, markChatRead, respondRequest, sendMessage, subscribeChat, unsendMessage, type Outgoing,
} from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { useSignedUrls, signedUrls } from '@/lib/images';
import { fileSizeLabel, MAX_VIDEO, pickFile, pickFromLibrary, takeWithCamera, videoPoster } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/market';
import type { ChatMember, Message } from '@/lib/types';
import { goBack } from '@/lib/nav';

type ChatInfo = Awaited<ReturnType<typeof loadChat>>;

// One conversation: newest messages at the bottom, live updates, typing, seen receipts and message requests.
export default function ChatScreen() {
  const { id, listing } = useLocalSearchParams<{ id: string; listing?: string }>();
  const { profile } = useSession();
  const me = profile!.id;
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<ChatInfo>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [more, setMore] = useState(true);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Message | null>(null);
  const [confirmUnsend, setConfirmUnsend] = useState<Message | null>(null);
  const [attach, setAttach] = useState(false);
  // What you picked waits here until you tap Send.
  const [staged, setStaged] = useState<Outgoing | null>(null);
  // The listing you tapped "Message seller" on goes along with your first message.
  const [about, setAbout] = useState<string | null>(listing ?? null);
  const outbox = useRef(new Map<string, Outgoing>());
  const live = useRef<ReturnType<typeof subscribeChat> | null>(null);

  const refreshMembers = useCallback(async () => setMembers(await loadMembers(id)), [id]);

  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setError(null);
        const [c, m, msgs] = await Promise.all([loadChat(id), loadMembers(id), loadMessages(id)]);
        if (!alive) return;
        setChat(c);
        setMembers(m);
        setMessages(msgs);
        setMore(msgs.length >= 40);
        markChatRead(id);
      } catch (e) {
        if (alive) setError(friendlyError(e));
      }
    })();
    live.current = subscribeChat(id, me, {
      message: (m) => {
        setMessages((cur) => {
          if (!cur) return cur;
          if (cur.some((x) => x.id === m.id)) return cur;
          return [m, ...cur];
        });
        if (m.sender_id !== me) {
          setTyping((t) => { const n = { ...t }; delete n[m.sender_id ?? '']; return n; });
          markChatRead(id);
        }
      },
      gone: (mid) => setMessages((cur) => cur?.filter((x) => x.id !== mid) ?? cur),
      members: () => { refreshMembers(); },
      typing: (uid) => setTyping((t) => ({ ...t, [uid]: Date.now() })),
    });
    return () => {
      alive = false;
      live.current?.close();
    };
  }, [id, me, refreshMembers, tries]);

  // Typing dots fade out 4 seconds after the last keystroke we heard about.
  useEffect(() => {
    const t = setInterval(() => {
      setTyping((cur) => {
        const now = Date.now();
        const next = Object.fromEntries(Object.entries(cur).filter(([, at]) => now - at < 4000));
        return Object.keys(next).length === Object.keys(cur).length ? cur : next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const mine = members.find((m) => m.user_id === me);
  const others = members.filter((m) => m.user_id !== me);
  const isRequest = mine?.status === 'request';
  const nameOf = useCallback((uid: string | null) => members.find((m) => m.user_id === uid)?.profile?.display_name ?? 'Student', [members]);

  const title = !chat ? '' :
    chat?.kind === 'direct' ? others[0]?.profile?.display_name ?? 'Chat' : chat?.kind === 'page' ? chat.group?.name ?? 'Page chat' : chat?.title || others.map((o) => o.profile?.display_name.split(' ')[0]).slice(0, 3).join(', ') || 'Group chat';

  // "Seen" under your newest message in a direct chat (the other person can turn this off).
  const seenId = useMemo(() => {
    if (chat?.kind !== 'direct' || !messages?.length) return null;
    const other = others[0];
    if (!other?.seen_at) return null;
    const lastMine = messages.find((m) => m.sender_id === me && !m.pending);
    if (!lastMine) return null;
    return new Date(other.seen_at) >= new Date(lastMine.created_at) ? lastMine.id : null;
  }, [chat, messages, others, me]);

  async function loadOlder() {
    if (!more || !messages?.length) return;
    const older = await loadMessages(id, messages[messages.length - 1].created_at);
    setMore(older.length >= 40);
    setMessages((cur) => [...(cur ?? []), ...older.filter((o) => !cur?.some((c) => c.id === o.id))]);
  }

  async function send(out: Outgoing) {
    const tempId = `tmp-${Date.now()}`;
    outbox.current.set(tempId, out);
    const temp: Message = {
      id: tempId, chat_id: id, sender_id: me, body: out.body ?? null, image_paths: [], video_path: null, video_poster_path: null,
      file_path: null, file_name: out.file?.name ?? null, file_size: out.file?.size ?? null, listing_id: out.listingId ?? null, created_at: new Date().toISOString(), pending: 'sending',
    };
    setMessages((cur) => [temp, ...(cur ?? [])]);
    setError(null);
    try {
      const saved = await sendMessage(id, me, out);
      setMessages((cur) => {
        const rest = (cur ?? []).filter((m) => m.id !== tempId && m.id !== saved.id);
        return [saved, ...rest];
      });
      outbox.current.delete(tempId);
    } catch (e) {
      setMessages((cur) => cur?.map((m) => (m.id === tempId ? { ...m, pending: 'failed' } : m)) ?? cur);
      setError(friendlyError(e));
    }
  }

  function drop(mid: string) {
    outbox.current.delete(mid);
    setMessages((cur) => cur?.filter((x) => x.id !== mid) ?? cur);
    setError(null);
  }
  function resend(mid: string) {
    const out = outbox.current.get(mid);
    if (!out) return;
    drop(mid);
    send(out);
  }

  const canSend = !!text.trim() || !!staged;
  function sendNow() {
    const body = text.trim();
    if (!canSend) return;
    setText('');
    setStaged(null);
    setAbout(null);
    send({ ...staged, body: body || undefined, listingId: about });
  }

  async function picking(fn: () => Promise<void>) {
    setAttach(false);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const m = (e as Error)?.message;
      setError(m === 'camera_permission' ? 'Allow camera access in Settings to take a photo.' : m === 'file_type' ? 'You can send PDFs, Word, PowerPoint, Excel and text files.' : friendlyError(e));
    }
  }

  const addPhotos = () => picking(async () => {
    const picked = await pickFromLibrary({ images: true, video: true, multiple: 10 });
    const vids = picked.filter((p) => p.kind === 'video');
    if (vids.length) return stageVideo(vids[0]);
    if (picked.length) setStaged({ images: picked.map((p) => ({ uri: p.uri, mimeType: p.mimeType })) });
  });
  const addCamera = () => picking(async () => {
    const p = await takeWithCamera({ video: true });
    if (!p) return;
    if (p.kind === 'video') return stageVideo(p);
    setStaged({ images: [{ uri: p.uri, mimeType: p.mimeType }] });
  });
  async function stageVideo(p: { uri: string; mimeType?: string | null; duration?: number | null }) {
    if (p.duration && p.duration > 61000) return setError('Videos can be up to 60 seconds.');
    const size = (await fetch(p.uri).then((r) => r.blob()).catch(() => null))?.size ?? 0;
    if (size > MAX_VIDEO) return setError('That video is too big. Try a shorter clip.');
    const poster = await videoPoster(p.uri).catch(() => null);
    setStaged({ video: { uri: p.uri, mimeType: p.mimeType, poster } });
  }
  const addFile = () => picking(async () => {
    const f = await pickFile();
    if (f) setStaged({ file: f });
  });

  async function answerRequest(accept: boolean) {
    const { error: e } = await respondRequest(id, accept);
    if (e) return setError(friendlyError(e));
    if (!accept) return goBack();
    refreshMembers();
  }
  async function blockSender() {
    const other = others[0];
    if (!other) return;
    await supabase.from('blocks').insert({ blocker_id: me, blocked_id: other.user_id });
    await respondRequest(id, false);
    goBack();
  }

  async function doUnsend(m: Message) {
    setConfirmUnsend(null);
    const { error: e } = await unsendMessage(m.id);
    if (e) return setError(friendlyError(e));
    setMessages((cur) => cur?.filter((x) => x.id !== m.id) ?? cur);
    live.current?.sendUnsend(m.id);
  }

  const actions: SheetAction[] = [];
  if (sheet) {
    if (sheet.body) actions.push({ label: 'Copy text', onPress: () => Clipboard.setStringAsync(sheet.body ?? '') });
    if (sheet.sender_id === me && !sheet.pending) actions.push({ label: 'Unsend', destructive: true, onPress: () => setConfirmUnsend(sheet) });
    if (sheet.pending === 'failed') actions.push({ label: 'Send again', onPress: () => resend(sheet.id) }, { label: 'Remove', destructive: true, onPress: () => drop(sheet.id) });
    if (sheet.sender_id !== me) actions.push({ label: 'Report message', destructive: true, onPress: () => router.push({ pathname: '/report', params: { type: 'message', id: sheet.id } }) });
  }

  const typers = Object.keys(typing).map((u) => nameOf(u).split(' ')[0]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Pressable
              onPress={() => (chat?.kind === 'direct' && others[0] ? router.push({ pathname: '/user/[id]', params: { id: others[0].user_id } }) : router.push({ pathname: '/chat/info', params: { id } }))}
              accessibilityRole="button"
              accessibilityLabel={chat ? `${title}, chat details` : 'Chat'}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}
            >
              {chat?.kind === 'page' && chat.group ? (
                <GroupAvatar group={chat.group} size={28} />
              ) : chat?.kind === 'direct' ? (
                <Avatar path={others[0]?.profile?.avatar_path} name={others[0]?.profile?.display_name} size={28} />
              ) : !chat ? null : (
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={icons.friends} size={16} color={colors.primary} />
                </View>
              )}
              <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', color: colors.text, maxWidth: 200 }}>{title}</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Chat details" onPress={() => router.push({ pathname: '/chat/info', params: { id } })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.more} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      {messages === null && error ? (
        <View style={{ flex: 1, justifyContent: 'center' }}><LoadFailed message={error} onRetry={() => setTries((n) => n + 1)} /></View>
      ) : messages === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <FlatList
          inverted
          data={messages ?? []}
          keyExtractor={(m) => m.id}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          contentContainerStyle={{ paddingHorizontal: space(3), paddingVertical: space(3) }}
          ListHeaderComponent={
            typers.length ? (
              <Text style={{ color: colors.muted, fontSize: 14, paddingVertical: space(1), paddingLeft: space(1) }} accessibilityLiveRegion="polite">
                {typers.length === 1 ? `${typers[0]} is typing…` : `${typers.slice(0, 2).join(' and ')} are typing…`}
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            !more ? (
              <Text style={{ color: colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: space(4) }}>
                {chat?.kind === 'direct' ? 'This is the start of your chat.' : 'This is the start of the group.'}
              </Text>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            const list = messages ?? [];
            const older = list[index + 1];
            const newer = list[index - 1];
            const isMine = item.sender_id === me;
            const firstOfRun = !older || older.sender_id !== item.sender_id || gap(older, item);
            const lastOfRun = !newer || newer.sender_id !== item.sender_id || gap(item, newer);
            const showTime = !older || gap(older, item);
            return (
              <View>
                {showTime ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginVertical: space(3) }}>{stamp(item.created_at)}</Text> : null}
                <Bubble
                  m={item}
                  mine={isMine}
                  showName={chat?.kind !== 'direct' && !isMine && firstOfRun}
                  showAvatar={chat?.kind !== 'direct' && !isMine && lastOfRun}
                  sender={members.find((x) => x.user_id === item.sender_id)?.profile ?? null}
                  onLongPress={() => setSheet(item)}
                />
                {item.id === seenId ? <Text style={{ alignSelf: 'flex-end', color: colors.muted, fontSize: 12, marginTop: 2, marginRight: space(1) }}>Seen</Text> : null}
                {item.pending === 'failed' ? (
                  <Pressable accessibilityRole="button" onPress={() => resend(item.id)} onLongPress={() => setSheet(item)} style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ color: colors.danger, fontSize: 14, fontWeight: '600' }}>Not sent. Tap to send again.</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}
      {messages !== null && error ? <View style={{ paddingHorizontal: space(4) }}><ErrorText>{error}</ErrorText></View> : null}
      {!isRequest && about ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingTop: space(2) }}>
          <View style={{ flex: 1 }}>
            <ListingCard id={about} />
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Goes with your first message</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Don't attach this listing" onPress={() => setAbout(null)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.close} size={16} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
      {staged ? <Staged out={staged} onRemove={() => setStaged(null)} /> : null}
      {isRequest ? (
        <View style={{ padding: space(4), paddingBottom: space(4) + insets.bottom, borderTopWidth: 1, borderTopColor: colors.line, gap: space(3) }}>
          <Text style={{ color: colors.text, fontSize: 15, textAlign: 'center' }}>
            {nameOf(others[0]?.user_id ?? null)} wants to message you. They won't know you've seen this unless you accept.
          </Text>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button title="Block" kind="ghost" onPress={blockSender} style={{ flex: 1 }} />
            <Button title="Delete" kind="secondary" onPress={() => answerRequest(false)} style={{ flex: 1 }} />
            <Button title="Accept" onPress={() => answerRequest(true)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space(2), paddingHorizontal: space(3), paddingTop: space(2), paddingBottom: space(2) + insets.bottom, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg }}>
          <Pressable onPress={() => setAttach(true)} accessibilityRole="button" accessibilityLabel="Add photo, video or file" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.plus} color={colors.primary} />
          </Pressable>
          <Pressable onPress={addPhotos} accessibilityRole="button" accessibilityLabel="Add a photo or video" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <LibraryThumb size={24} />
          </Pressable>
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (v) live.current?.sendTyping();
            }}
            placeholder={staged ? 'Add a message…' : 'Message…'}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={2000}
            accessibilityLabel="Message"
            style={{ flex: 1, minHeight: 40, maxHeight: 140, fontSize: 16, color: colors.text, backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: space(4), paddingTop: 10, paddingBottom: 10, outlineWidth: 0 }}
          />
          <Pressable
            onPress={sendNow}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: canSend ? colors.primary : 'transparent' }}
          >
            <Icon name={icons.send} size={20} color={canSend ? colors.primaryText : colors.muted} />
          </Pressable>
        </View>
      )}
      <ActionSheet
        visible={attach}
        onClose={() => setAttach(false)}
        actions={[
          { label: 'Photo or video from library', onPress: addPhotos },
          { label: 'Take a photo or video', onPress: addCamera },
          { label: 'File (up to 10 MB)', onPress: addFile },
        ]}
      />
      <ActionSheet visible={!!sheet} onClose={() => setSheet(null)} actions={actions} />
      <Confirm
        visible={!!confirmUnsend}
        title="Unsend this message?"
        body="It will be removed for everyone in the chat."
        confirmLabel="Unsend"
        destructive
        onConfirm={() => confirmUnsend && doUnsend(confirmUnsend)}
        onCancel={() => setConfirmUnsend(null)}
      />
    </KeyboardAvoidingView>
  );
}

// What's about to be sent, shown above the text box.
function Staged({ out, onRemove }: { out: Outgoing; onRemove: () => void }) {
  const photos = out.images ? out.images.map((i) => i.uri) : out.video?.poster ? [out.video.poster] : [];
  const what = out.images ? `${out.images.length} ${out.images.length === 1 ? 'photo' : 'photos'}` : out.video ? 'Video' : out.file?.name ?? 'File';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingTop: space(2) }}>
      <ScrollView horizontal contentContainerStyle={{ alignItems: 'center', gap: space(2) }} style={{ flex: 1 }}>
        {photos.map((u, i) => <Image key={u} source={{ uri: u }} accessibilityLabel={`${what}, ${i + 1} ready to send`} style={{ width: 72, height: 90, borderRadius: 10, backgroundColor: colors.surface }} contentFit="cover" />)}
        {!photos.length ? <Icon name={icons.file} color={colors.primary} /> : null}
        {!out.images ? <Text numberOfLines={1} style={{ color: colors.text, maxWidth: 220 }}>{what}</Text> : null}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${what}`} onPress={onRemove} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.close} size={16} color={colors.muted} />
      </Pressable>
    </View>
  );
}

function gap(a: Message, b: Message) {
  return Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) > 15 * 60 * 1000;
}

function stamp(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return time;
  const days = (today.getTime() - d.getTime()) / 86400000;
  if (days < 6) return `${d.toLocaleDateString([], { weekday: 'long' })} ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

function Bubble({ m, mine, showName, showAvatar, sender, onLongPress }: {
  m: Message; mine: boolean; showName: boolean; showAvatar: boolean;
  sender: ChatMember['profile'] | null; onLongPress: () => void;
}) {
  const hasMedia = m.image_paths.length > 0 || !!m.video_path;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: 2, gap: space(2) }}>
      {!mine ? <View style={{ width: 28 }}>{showAvatar ? <Avatar path={sender?.avatar_path} name={sender?.display_name} size={28} /> : null}</View> : null}
      <Pressable onLongPress={onLongPress} delayLongPress={350} accessibilityHint="Hold for options" style={{ maxWidth: '78%', opacity: m.pending === 'sending' ? 0.6 : 1 }}>
        {showName ? <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 2, marginLeft: space(3) }}>{sender?.display_name ?? 'Student'}</Text> : null}
        {m.listing_id ? <ListingCard id={m.listing_id} onLongPress={onLongPress} /> : null}
        {hasMedia ? <ChatMedia m={m} onLongPress={onLongPress} /> : null}
        {m.file_path || (m.pending && m.file_name) ? <ChatFile m={m} mine={mine} onLongPress={onLongPress} /> : null}
        {m.body ? (
          <View style={{ backgroundColor: mine ? colors.primary : colors.surface, borderRadius: 20, paddingHorizontal: space(3.5), paddingVertical: space(2), marginTop: hasMedia ? 2 : 0 }}>
            <Text selectable style={{ color: mine ? colors.primaryText : colors.text, fontSize: 16, lineHeight: 21 }}>{m.body}</Text>
          </View>
        ) : null}
        {m.pending === 'sending' && !m.body && !m.file_name ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: space(4) }}><ActivityIndicator color={colors.primary} /></View>
        ) : null}
      </Pressable>
    </View>
  );
}

// Photos, videos and files take taps of their own, so each one passes a long press on to the message menu.
function ChatMedia({ m, onLongPress }: { m: Message; onLongPress: () => void }) {
  const urls = useSignedUrls('chat-media', m.video_path ? [m.video_poster_path] : m.image_paths);
  const [playing, setPlaying] = useState(false);
  if (m.video_path) {
    return (
      <View style={{ width: 220, aspectRatio: 9 / 16, maxHeight: 360, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' }}>
        {playing ? (
          <ChatVideo path={m.video_path} />
        ) : (
          <Pressable onPress={() => setPlaying(true)} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="button" accessibilityLabel="Play video" accessibilityHint="Hold for options" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {urls[0] ? <Image source={{ uri: urls[0] }} style={{ position: 'absolute', inset: 0 } as never} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.play} color="#fff" size={26} />
            </View>
          </Pressable>
        )}
      </View>
    );
  }
  const n = m.image_paths.length;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2, width: n === 1 ? 240 : 242, borderRadius: 16, overflow: 'hidden' }}>
      {m.image_paths.map((p, i) => (
        <Pressable key={p} onPress={() => urls[i] && WebBrowser.openBrowserAsync(urls[i]!)} onLongPress={onLongPress} delayLongPress={350} accessibilityHint="Hold for options" accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${n}`}>
          <Image
            source={urls[i] ? { uri: urls[i]! } : undefined}
            style={{ width: n === 1 ? 240 : 120, height: n === 1 ? 300 : 120, backgroundColor: colors.surface }}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        </Pressable>
      ))}
    </View>
  );
}

function ChatVideo({ path }: { path: string }) {
  const [url] = useSignedUrls('chat-media', [path]);
  return url ? <LoadedVideo url={url} /> : <ActivityIndicator color="#fff" style={{ flex: 1 }} />;
}
function LoadedVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => { p.loop = false; p.play(); });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}

function ChatFile({ m, mine, onLongPress }: { m: Message; mine: boolean; onLongPress: () => void }) {
  async function open() {
    if (!m.file_path) return;
    const [url] = await signedUrls('chat-media', [m.file_path]);
    if (url) await WebBrowser.openBrowserAsync(url);
  }
  return (
    <Pressable
      onPress={open}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityHint="Hold for options"
      accessibilityRole="button"
      accessibilityLabel={`Open file ${m.file_name ?? ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: 16, backgroundColor: mine ? colors.primarySoft : colors.surface, marginBottom: 2, minWidth: 200 }}
    >
      <Icon name={icons.file} color={colors.primary} />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '600', fontSize: 15 }}>{m.file_name ?? 'File'}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>{fileSizeLabel(m.file_size)}</Text>
      </View>
    </Pressable>
  );
}

// The listing a "Message seller" chat started from.
function ListingCard({ id, onLongPress }: { id: string; onLongPress?: () => void }) {
  const [l, setL] = useState<{ title: string; price_cents: number | null; image_paths: string[]; status: string } | null>(null);
  useEffect(() => {
    supabase.from('listings').select('title, price_cents, image_paths, status').eq('id', id).maybeSingle().then(({ data }) => setL(data as never));
  }, [id]);
  const [url] = useSignedUrls('post-images', l?.image_paths?.slice(0, 1) ?? []);
  if (!l) return null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/market/[id]', params: { id } })}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`Listing: ${l.title}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(2), borderRadius: radius + 4, borderWidth: 1, borderColor: colors.border, marginBottom: 2, backgroundColor: colors.card, minWidth: 220 }}
    >
      {url ? <Image source={{ uri: url }} style={{ width: 48, height: 48, borderRadius: 8 }} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surface }} />}
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '600', fontSize: 15 }}>{l.title}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>{l.status === 'sold' ? 'Sold' : formatPrice(l.price_cents)}</Text>
      </View>
    </Pressable>
  );
}
