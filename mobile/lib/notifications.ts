import { supabase } from './supabase';
import type { AppNotification, NotificationKind } from './types';

export const NOTIFICATION_SELECT =
  'id, kind, actor_id, post_id, chat_id, event_id, group_id, game_id, count, detail, created_at, read_at, ' +
  'actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_path, handle), ' +
  'group:groups(id, name, avatar_path, kind), event:events(id, title, starts_at, location), ' +
  'game:games(id, opponent, status, our_score, their_score)';

// Messages have their own inbox, so the bell leaves them out.
export async function loadNotifications(before?: string | null) {
  let q = supabase.from('notifications').select(NOTIFICATION_SELECT).neq('kind', 'message').order('created_at', { ascending: false }).limit(50);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as AppNotification[];
}

export async function unreadNotifications() {
  const { data } = await supabase.rpc('unread_notification_count');
  return (data as number) ?? 0;
}

export const markAllRead = () => supabase.rpc('mark_notifications_read');

// What you can switch off in Settings > Notifications.
export const KIND_SETTINGS: { key: NotificationKind; label: string; hint: string }[] = [
  { key: 'message', label: 'Messages', hint: 'New messages and message requests' },
  { key: 'friend_request', label: 'Friend requests', hint: 'Someone adds you' },
  { key: 'friend_accept', label: 'Accepted requests', hint: 'Someone accepts your friend request' },
  { key: 'reply', label: 'Replies', hint: 'Replies to your posts' },
  { key: 'mention', label: 'Mentions', hint: 'Someone @mentions you' },
  { key: 'like', label: 'Likes', hint: 'Likes on your posts' },
  { key: 'page_post', label: 'Page announcements', hint: 'From teams and clubs you follow or are in' },
  { key: 'score', label: 'Live scores', hint: 'Score updates for teams you follow' },
  { key: 'event_reminder', label: 'Event reminders', hint: 'An hour before events you are going to' },
  { key: 'event_canceled', label: 'Canceled events', hint: 'An event you said you would go to is canceled' },
  { key: 'join_request', label: 'Roster requests', hint: 'Requests to join your team, and answers to yours' },
];
// Only moderators get these.
export const MOD_KIND_SETTINGS: typeof KIND_SETTINGS = [
  { key: 'mod_report', label: 'New reports', hint: 'Something was reported or flagged at your school' },
  { key: 'mod_request', label: 'Pages and leaders', hint: 'A new page to verify, or someone asking to lead one' },
];

export type NotificationSettings = {
  push_enabled: boolean;
  off_kinds: NotificationKind[];
  quiet_start: string | null;
  quiet_end: string | null;
  time_zone: string;
};

export async function loadSettings(userId: string): Promise<NotificationSettings> {
  const { data } = await supabase.from('notification_settings').select('push_enabled, off_kinds, quiet_start, quiet_end, time_zone').eq('user_id', userId).maybeSingle();
  return (data as NotificationSettings | null) ?? { push_enabled: true, off_kinds: [], quiet_start: null, quiet_end: null, time_zone: localZone() };
}

export async function saveSettings(userId: string, s: NotificationSettings) {
  const { error } = await supabase.from('notification_settings').upsert({ user_id: userId, ...s, time_zone: localZone() });
  if (error) throw error;
}

export function localZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  } catch {
    return 'America/New_York';
  }
}
