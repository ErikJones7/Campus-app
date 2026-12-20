import { supabase } from './supabase';
import type { Game, Group, GroupKind, Membership } from './types';

export const GROUP_SELECT = 'id, school_id, kind, name, code, sport, description, avatar_path, banner_path, class_year, verified, source, posting, member_count, hidden, merged_into, created_by, created_at';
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
    .select('group_id, user_id, role, title, joined_at, group:groups(id, name, kind, sport, code, verified, avatar_path)')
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
    .select('group_id, user_id, role, title, joined_at, profile:profiles(id, display_name, avatar_path, class_year)')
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
