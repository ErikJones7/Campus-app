import { supabase } from './supabase';
import type { Post } from './types';

export const POST_SELECT =
  '*, author:profiles!posts_author_id_fkey(id, display_name, avatar_path, role, class_year, handle), group:groups!posts_group_id_fkey(id, name, kind, avatar_path, verified), event:events!posts_event_id_fkey(id, title, starts_at, location, canceled), game:games!posts_game_id_fkey(id, team_id, opponent, starts_at, location, home_away, status, our_score, their_score, updated_at, team:groups!games_team_id_fkey(id, name))';

export type Timeline = 'campus' | 'friends' | 'following';
export type FeedScope = { authorId?: string; groupId?: string; timeline?: Timeline; mediaOnly?: boolean };
// One post by id, or null if it's gone or not visible to you.
export async function loadPost(id: string) {
  const { data, error } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const post = data as unknown as Post;
  return { post, ...(await myReactions([id])) };
}

export type FeedPage = { posts: Post[]; liked: Set<string>; reposted: Set<string>; cursor: string | null; more: boolean };

const PAGE = 20;

async function myReactions(ids: string[]) {
  const liked = new Set<string>();
  const reposted = new Set<string>();
  if (ids.length) {
    const [l, r] = await Promise.all([
      supabase.from('post_likes').select('post_id').in('post_id', ids),
      supabase.from('post_reposts').select('post_id, user_id').in('post_id', ids),
    ]);
    const { data: u } = await supabase.auth.getUser();
    l.data?.forEach((x) => liked.add(x.post_id));
    r.data?.forEach((x) => x.user_id === u.user?.id && reposted.add(x.post_id));
  }
  return { liked, reposted };
}

export async function loadPosts(opts: FeedScope & { before?: string | null } = {}): Promise<FeedPage> {
  if (opts.timeline) return loadTimeline(opts.timeline, opts.before ?? null);
  let q = supabase.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(PAGE);
  if (opts.authorId) q = q.eq('author_id', opts.authorId);
  if (opts.groupId) q = q.eq('group_id', opts.groupId);
  if (opts.mediaOnly) q = q.or('image_paths.neq.{},video_path.not.is.null');
  if (opts.before) q = q.lt('created_at', opts.before);
  const { data, error } = await q;
  if (error) throw error;
  const posts = (data ?? []) as unknown as Post[];
  const r = await myReactions(posts.map((p) => p.id));
  return { posts, ...r, cursor: posts.at(-1)?.created_at ?? null, more: posts.length === PAGE };
}

// Campus: school-wide posts plus team and club posts. Friends: friends' posts and reposts.
// Following: posts on the teams and clubs you follow or belong to.
export async function loadTimeline(scope: Timeline, before: string | null): Promise<FeedPage> {
  const { data: rows, error } = await supabase.rpc('timeline', { p_scope: scope, p_before: before, p_limit: PAGE });
  if (error) throw error;
  const items = (rows ?? []) as { post_id: string; reposted_by: string | null; sort_at: string }[];
  if (!items.length) return { posts: [], liked: new Set(), reposted: new Set(), cursor: null, more: false };
  const reposterIds = [...new Set(items.map((i) => i.reposted_by).filter(Boolean))] as string[];
  const [{ data: postRows, error: e2 }, { data: people }] = await Promise.all([
    supabase.from('posts').select(POST_SELECT).in('id', items.map((i) => i.post_id)),
    reposterIds.length ? supabase.from('profiles').select('id, display_name').in('id', reposterIds) : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
  ]);
  if (e2) throw e2;
  const byId = new Map(((postRows ?? []) as unknown as Post[]).map((p) => [p.id, p]));
  const names = new Map((people ?? []).map((p) => [p.id, p]));
  const posts = items
    .map((i) => {
      const p = byId.get(i.post_id);
      return p ? { ...p, reposted_by: i.reposted_by ? names.get(i.reposted_by) ?? null : null } : null;
    })
    .filter(Boolean) as Post[];
  const r = await myReactions(posts.map((p) => p.id));
  return { posts, ...r, cursor: items.at(-1)!.sort_at, more: items.length === PAGE };
}
