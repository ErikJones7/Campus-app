import { supabase } from './supabase';
import type { ClubEvent, Game, Group, GroupKind, Membership } from './types';

export const GROUP_SELECT = 'id, school_id, kind, name, code, sport, description, avatar_path, banner_path, class_year, verified, source, posting, member_count, follower_count, hidden, merged_into, created_by, created_at';
export const GAME_SELECT = '*, team:groups!games_team_id_fkey(id, name, sport)';

export const KIND_LABEL: Record<GroupKind, { one: string; many: string }> = {
  class: { one: 'Class', many: 'Classes' },
  club: { one: 'Club', many: 'Clubs' },
  team: { one: 'Team', many: 'Teams' },
  year: { one: 'Graduating class', many: 'Graduating classes' },
};

export async function listGroups(kind: GroupKind, search = '') {
  let q = supabase.from('groups').select(GROUP_SELECT).eq('kind', kind).is('merged_into', null).order('name').limit(200);
  const s = search.trim().replace(/[%,()]/g, '');
  if (s) q = q.or(`name.ilike.%${s}%,code.ilike.%${s}%,sport.ilike.%${s}%`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Group[];
}

export async function myMemberships(userId: string) {
  const { data, error } = await supabase
    .from('group_members')
    .select('group_id, user_id, role, title, joined_at, story_manager, group:groups(id, name, kind, sport, code, verified, avatar_path)')
    .eq('user_id', userId);
  if (error) throw error;
  return ((data ?? []) as unknown as Membership[]).filter((m) => m.group);
}

export async function loadGroup(id: string) {
  const { data, error } = await supabase.from('groups').select(GROUP_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Group | null;
}

export async function loadMembers(groupId: string) {
  const { data, error } = await supabase
    .from('group_members')
    .select('group_id, user_id, role, title, joined_at, story_manager, profile:profiles(id, display_name, avatar_path, class_year)')
    .eq('group_id', groupId)
    .order('role', { ascending: true })
    .order('joined_at');
  if (error) throw error;
  return ((data ?? []) as unknown as Membership[]).filter((m) => m.profile);
}

export async function loadGames(opts: { teamId?: string; upcoming?: boolean; results?: boolean; limit?: number }) {
  let q = supabase.from('games').select(GAME_SELECT).limit(opts.limit ?? 50);
  if (opts.teamId) q = q.eq('team_id', opts.teamId);
  const now = new Date();
  if (opts.upcoming) q = q.gte('starts_at', new Date(now.getTime() - 3 * 3600 * 1000).toISOString()).in('status', ['scheduled', 'live', 'postponed']).order('starts_at');
  else if (opts.results) q = q.in('status', ['final', 'live']).order('starts_at', { ascending: false });
  else q = q.order('starts_at', { ascending: true });
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Game[];
}

export function gameResult(g: Game): 'W' | 'L' | 'T' | null {
  if (g.status !== 'final' || g.our_score == null || g.their_score == null) return null;
  return g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'T';
}

export function formatGameTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const EVENT_SELECT = '*, group:groups!events_group_id_fkey(id, name, avatar_path, kind, code)';

// The current school week: Sunday 00:00 through the next Sunday 00:00, local time.
export function schoolWeek(now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

export async function loadWeekGames(teamIds?: string[]) {
  const { start, end } = schoolWeek();
  let q = supabase.from('games').select(GAME_SELECT).gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()).order('starts_at');
  if (teamIds) q = q.in('team_id', teamIds.length ? teamIds : ['00000000-0000-0000-0000-000000000000']);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Game[];
}

export async function loadEvents(opts: { groupId?: string; week?: boolean; upcoming?: boolean; limit?: number }) {
  let q = supabase.from('events').select(EVENT_SELECT).order('starts_at').limit(opts.limit ?? 100);
  if (opts.groupId) q = q.eq('group_id', opts.groupId);
  if (opts.week) {
    const { start, end } = schoolWeek();
    q = q.gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString());
  } else if (opts.upcoming) {
    q = q.gte('starts_at', new Date(Date.now() - 3 * 3600 * 1000).toISOString());
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as ClubEvent[];
}

export async function myFollows() {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return new Set<string>();
  const { data, error } = await supabase.from('group_follows').select('group_id').eq('user_id', u.user.id);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.group_id as string));
}

export async function setFollow(groupId: string, follow: boolean) {
  const { error } = await supabase.rpc(follow ? 'follow_group' : 'unfollow_group', { p_group: groupId });
  if (error) throw error;
}

export const ROLE_LABEL: Record<'leader' | 'manager' | 'member', string> = { leader: 'Leader', manager: 'Social media manager', member: 'Member' };

export function weekdayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (same(d, today)) return 'Today';
  if (same(d, tomorrow)) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// Who can post stories as a page: its social media managers, and leaders who made themselves one.
export function isStoryManager(m: Pick<Membership, 'role' | 'story_manager'> | null | undefined) {
  return !!m && (m.role === 'manager' || (m.role === 'leader' && !!m.story_manager));
}
