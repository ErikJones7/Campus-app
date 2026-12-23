// send-push: called by the database (dispatch_push trigger) for each new or updated notification.
// Checks the person's notification settings and quiet hours, then sends to their phones through
// Expo's free push service. Message pushes never include what the message says.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

type Row = Record<string, any>;

function minutesIn(tz: string, d = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    return h * 60 + m;
  } catch {
    return null;
  }
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function inQuietHours(s: Row | null) {
  if (!s?.quiet_start || !s?.quiet_end) return false;
  const now = minutesIn(s.time_zone ?? 'America/New_York');
  if (now == null) return false;
  const a = toMin(s.quiet_start), b = toMin(s.quiet_end);
  return a <= b ? now >= a && now < b : now >= a || now < b;
}

async function groupName(n: Row): Promise<string> {
  return (await db.from('groups').select('name').eq('id', n.group_id).single()).data?.name ?? 'Your page';
}

async function compose(n: Row): Promise<{ title: string; body: string; url: string } | null> {
  const actor = n.actor_id ? (await db.from('profiles').select('display_name').eq('id', n.actor_id).single()).data?.display_name ?? 'Someone' : 'Someone';
  const others = n.count > 1 ? ` and ${n.count - 1} other${n.count - 1 === 1 ? '' : 's'}` : '';
  switch (n.kind) {
    case 'friend_request': return { title: 'Friend request', body: `${actor} sent you a friend request`, url: '/notifications' };
    case 'friend_accept': return { title: 'New friend', body: `${actor} accepted your friend request`, url: `/user/${n.actor_id}` };
    case 'reply': return { title: 'New reply', body: `${actor} replied to your post`, url: `/post/${n.post_id}` };
    case 'like': return { title: 'New like', body: `${actor}${others} liked your post`, url: `/post/${n.post_id}` };
    case 'mention': return { title: 'Mention', body: `${actor} mentioned you`, url: `/post/${n.post_id}` };
    case 'message': {
      const { data: c } = await db.from('chats').select('kind, title, group:groups(name)').eq('id', n.chat_id).single();
      const where = c?.kind === 'page' ? (c as any).group?.name : c?.kind === 'group' ? c?.title || 'Group chat' : null;
      const count = n.count > 1 ? `${n.count} new messages` : 'New message';
      return { title: where ?? actor, body: where ? `${actor}: ${count.toLowerCase()}` : count, url: `/chat/${n.chat_id}` };
    }
    case 'event_reminder': {
      const { data: e } = await db.from('events').select('title, location').eq('id', n.event_id).single();
      if (!e) return null;
      return { title: e.title, body: `Starts in about an hour${e.location ? ` at ${e.location}` : ''}`, url: `/event/${n.event_id}` };
    }
    case 'page_post': {
      const { data: g } = await db.from('groups').select('name').eq('id', n.group_id).single();
      return { title: g?.name ?? 'Page update', body: 'Posted an announcement', url: `/post/${n.post_id}` };
    }
    case 'score': {
      const { data: g } = await db.from('games').select('opponent, status, our_score, their_score, team:groups!games_team_id_fkey(name)').eq('id', n.game_id).single();
      if (!g) return null;
      const team = (g as any).team?.name ?? 'Our team';
      const score = `${g.our_score ?? 0}-${g.their_score ?? 0}`;
      return { title: team, body: g.status === 'final' ? `Final: ${score} vs ${g.opponent}` : `Live: ${score} vs ${g.opponent}`, url: `/group/${n.group_id}?tab=schedule` };
    }
    case 'event_canceled': {
      const { data: e } = await db.from('events').select('title').eq('id', n.event_id).single();
      return e ? { title: e.title, body: 'This event is canceled', url: `/event/${n.event_id}` } : null;
    }
    case 'mod_report': return { title: 'Moderation', body: n.count > 1 ? `${n.count} new reports to review` : 'New report to review', url: '/moderation' };
    case 'mod_request': {
      const name = await groupName(n);
      return n.detail === 'leader'
        ? { title: name, body: 'Someone is asking to lead this page', url: '/moderation?tab=leaders' }
        : { title: name, body: 'New page to verify', url: '/moderation?tab=pages' };
    }
    case 'content_hidden': return { title: 'A moderator took something down', body: 'Something you shared broke the Community Guidelines', url: '/notifications' };
    case 'report_result': return { title: 'Thanks for your report', body: n.detail === 'actioned' ? 'A moderator took it down' : "A moderator looked and it doesn't break the rules", url: '/notifications' };
    case 'leader_request': {
      const body = n.detail === 'approved' ? 'You now run this page' : n.detail === 'handed_over' ? `${actor} handed this page to you` : "Your request to lead this page wasn't approved";
      return { title: await groupName(n), body, url: `/group/${n.group_id}` };
    }
    case 'join_request': {
      if (n.detail === 'asked') return { title: await groupName(n), body: `${actor}${others} asked to join`, url: `/group/${n.group_id}?tab=members` };
      return { title: await groupName(n), body: n.detail === 'approved' ? "You're on the roster" : "Your request to join wasn't approved", url: `/group/${n.group_id}` };
    }
    case 'game_check': {
      const { data: g } = await db.from('games').select('opponent, status').eq('id', n.game_id).single();
      if (!g || g.status !== 'live') return null;
      return { title: 'Is this game over?', body: `${await groupName(n)} vs ${g.opponent} is still marked live`, url: `/game/edit?team=${n.group_id}&id=${n.game_id}` };
    }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const { data: secret } = await db.from('app_config').select('value').eq('key', 'push_secret').single();
  if (!secret?.value || req.headers.get('x-push-secret') !== secret.value) return new Response('forbidden', { status: 403 });

  const { notification_id } = await req.json().catch(() => ({}));
  if (!notification_id) return new Response('bad request', { status: 400 });
  const { data: n } = await db.from('notifications').select('*').eq('id', notification_id).single();
  if (!n || n.read_at) return Response.json({ skipped: 'gone_or_read' });

  const { data: s } = await db.from('notification_settings').select('*').eq('user_id', n.user_id).maybeSingle();
  if (s && (!s.push_enabled || (s.off_kinds ?? []).includes(n.kind))) return Response.json({ skipped: 'off' });
  if (inQuietHours(s)) return Response.json({ skipped: 'quiet_hours' });

  const { data: tokens } = await db.from('push_tokens').select('token').eq('user_id', n.user_id);
  if (!tokens?.length) return Response.json({ skipped: 'no_tokens' });
  const msg = await compose(n);
  if (!msg) return Response.json({ skipped: 'nothing_to_say' });

  const { count: badge } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', n.user_id).is('read_at', null);
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(tokens.map((t) => ({
      to: t.token, title: msg.title, body: msg.body, sound: 'default', badge: badge ?? undefined,
      data: { url: msg.url, notification_id: n.id }, channelId: 'default',
      ...(n.kind === 'message' ? { threadId: `chat-${n.chat_id}` } : {}),
    }))),
  });
  const out = await res.json().catch(() => ({}));
  // Forget phones that uninstalled the app or turned notifications off.
  const tickets = Array.isArray(out?.data) ? out.data : [];
  const dead = tickets.map((t: Row, i: number) => (t?.details?.error === 'DeviceNotRegistered' ? tokens[i].token : null)).filter(Boolean);
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  return Response.json({ sent: tokens.length, status: res.status, removed: dead.length });
});
