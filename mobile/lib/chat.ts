import type { RealtimeChannel } from '@supabase/supabase-js';
import { uploadChatMedia } from './images';
import { supabase } from './supabase';
import type { ChatMember, ChatSummary, Message } from './types';

export const MESSAGE_SELECT =
  'id, chat_id, sender_id, body, image_paths, video_path, video_poster_path, file_path, file_name, file_size, listing_id, created_at';

export async function loadChats(status: 'active' | 'request' = 'active') {
  const { data, error } = await supabase.rpc('my_chats', { p_status: status });
  if (error) throw error;
  return (data ?? []) as ChatSummary[];
}

export async function unreadChats() {
  const { data } = await supabase.rpc('unread_chat_count');
  return (data as number) ?? 0;
}

export async function openDirectChat(userId: string, listingId?: string) {
  const { data, error } = await supabase.rpc('start_direct_chat', { p_user: userId, p_listing: listingId ?? null });
  if (error) throw error;
  return data as string;
}

export async function createGroupChat(title: string, members: string[]) {
  const { data, error } = await supabase.rpc('create_group_chat', { p_title: title, p_members: members });
  if (error) throw error;
  return data as string;
}

export async function loadChat(chatId: string) {
  const { data, error } = await supabase
    .from('chats')
    .select('id, kind, title, group_id, created_by, group:groups(id, name, avatar_path, kind, code)')
    .eq('id', chatId)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as { id: string; kind: 'direct' | 'group' | 'page'; title: string | null; group_id: string | null; created_by: string | null; group: { id: string; name: string; avatar_path: string | null; kind: 'class' | 'club' | 'team' | 'year'; code: string | null } | null } | null;
}

export async function loadMembers(chatId: string) {
  const { data, error } = await supabase
    .from('chat_members')
    .select('chat_id, user_id, role, status, last_read_at, seen_at, muted, profile:profiles(id, display_name, avatar_path, handle)')
    .eq('chat_id', chatId)
    .neq('status', 'left');
  if (error) throw error;
  return (data ?? []) as unknown as ChatMember[];
}

export async function loadMessages(chatId: string, before?: string | null, limit = 40) {
  let q = supabase.from('messages').select(MESSAGE_SELECT).eq('chat_id', chatId).order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Message[];
}

export type Outgoing = {
  body?: string;
  images?: { uri: string; mimeType?: string | null }[];
  video?: { uri: string; mimeType?: string | null; poster?: string | null };
  file?: { uri: string; name: string; size: number; mimeType: string };
  listingId?: string | null;
};

export async function sendMessage(chatId: string, userId: string, out: Outgoing) {
  const image_paths: string[] = [];
  for (const im of out.images ?? []) image_paths.push(await uploadChatMedia(chatId, userId, im.uri, im.mimeType ?? 'image/jpeg'));
  let video_path: string | null = null;
  let video_poster_path: string | null = null;
  if (out.video) {
    video_path = await uploadChatMedia(chatId, userId, out.video.uri, out.video.mimeType ?? 'video/mp4');
    if (out.video.poster) video_poster_path = await uploadChatMedia(chatId, userId, out.video.poster, 'image/jpeg');
  }
  let file_path: string | null = null;
  if (out.file) file_path = await uploadChatMedia(chatId, userId, out.file.uri, out.file.mimeType);
  const { data, error } = await supabase
    .from('messages')
    .insert({
      chat_id: chatId,
      body: out.body?.trim() || null,
      image_paths,
      video_path,
      video_poster_path,
      file_path,
      file_name: out.file?.name ?? null,
      file_size: out.file?.size ?? null,
      listing_id: out.listingId ?? null,
    })
    .select(MESSAGE_SELECT)
    .single();
  if (error) throw error;
  return data as Message;
}

export const markChatRead = (chatId: string) => supabase.rpc('mark_chat_read', { p_chat: chatId });
export const unsendMessage = (id: string) => supabase.rpc('unsend_message', { p_message: id });
export const respondRequest = (chatId: string, accept: boolean) => supabase.rpc('respond_chat_request', { p_chat: chatId, p_accept: accept });
export const leaveChat = (chatId: string) => supabase.rpc('leave_chat', { p_chat: chatId });
export const muteChat = (chatId: string, muted: boolean) => supabase.rpc('mute_chat', { p_chat: chatId, p_muted: muted });
export const renameChat = (chatId: string, title: string) => supabase.rpc('rename_group_chat', { p_chat: chatId, p_title: title });
export const addMembers = (chatId: string, members: string[]) => supabase.rpc('add_chat_members', { p_chat: chatId, p_members: members });
export const setPageChat = (groupId: string, on: boolean) => supabase.rpc('set_page_chat', { p_group: groupId, p_on: on });

// Live updates for one chat: new messages, unsends, seen receipts, and who is typing.
// Typing goes over a private channel that only chat members can join.
export function subscribeChat(
  chatId: string,
  meId: string,
  on: { message: (m: Message) => void; gone: (id: string) => void; members: () => void; typing: (userId: string) => void },
) {
  const db: RealtimeChannel = supabase
    .channel(`db-chat-${chatId}-${Math.random().toString(36).slice(2, 7)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `chat_id=eq.${chatId}` }, (p) =>
      on.message(p.new as Message),
    )
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `chat_id=eq.${chatId}` }, (p) => {
      const m = p.new as Message & { deleted_at?: string | null; hidden?: boolean };
      if (m.deleted_at || m.hidden) on.gone(m.id);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members', filter: `chat_id=eq.${chatId}` }, () => on.members())
    .subscribe();

  const typing: RealtimeChannel = supabase.channel(`chat:${chatId}`, { config: { private: true, broadcast: { self: false } } });
  typing.on('broadcast', { event: 'typing' }, (p) => {
    const who = (p.payload as { user?: string })?.user;
    if (who && who !== meId) on.typing(who);
  });
  // Unsent messages can't come through the database feed (nobody may read them any more), so the
  // sender announces them here too.
  typing.on('broadcast', { event: 'unsend' }, (p) => {
    const id = (p.payload as { id?: string })?.id;
    if (id) on.gone(id);
  });
  typing.subscribe();

  let last = 0;
  return {
    sendTyping() {
      const now = Date.now();
      if (now - last < 2500) return;
      last = now;
      typing.send({ type: 'broadcast', event: 'typing', payload: { user: meId } });
    },
    sendUnsend(id: string) {
      typing.send({ type: 'broadcast', event: 'unsend', payload: { id } });
    },
    close() {
      supabase.removeChannel(db);
      supabase.removeChannel(typing);
    },
  };
}

export function chatName(c: Pick<ChatSummary, 'kind' | 'title' | 'group_name' | 'other_name'>) {
  if (c.kind === 'direct') return c.other_name ?? 'Student';
  if (c.kind === 'page') return c.group_name ?? 'Page chat';
  return c.title || 'Group chat';
}

export function lastLine(c: ChatSummary, meId: string) {
  const mine = c.last_sender === meId;
  const prefix = mine ? 'You: ' : '';
  switch (c.last_kind) {
    case null: return c.kind === 'direct' ? 'Say hi' : 'No messages yet';
    case 'unsent': return mine ? 'You unsent a message' : 'Message unsent';
    case 'photo': return `${prefix}Sent a photo`;
    case 'video': return `${prefix}Sent a video`;
    case 'file': return `${prefix}Sent a file`;
    default: return `${prefix}${c.last_body ?? ''}`;
  }
}
