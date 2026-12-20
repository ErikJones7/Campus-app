import { POST_SELECT } from '@/components/PostCard';
import { supabase } from './supabase';
import type { Post } from './types';

export type FeedScope = { authorId?: string; groupId?: string; schoolFeed?: boolean };

export async function loadPosts(opts: FeedScope & { before?: string; limit?: number } = {}) {
  let q = supabase.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(opts.limit ?? 20);
  if (opts.authorId) q = q.eq('author_id', opts.authorId);
  if (opts.groupId) q = q.eq('group_id', opts.groupId);
  if (opts.schoolFeed) q = q.is('group_id', null);
  if (opts.before) q = q.lt('created_at', opts.before);
  const { data, error } = await q;
  if (error) throw error;
  const posts = (data ?? []) as unknown as Post[];
  const liked = new Set<string>();
  if (posts.length) {
    const { data: likes } = await supabase.from('post_likes').select('post_id').in('post_id', posts.map((p) => p.id));
    likes?.forEach((l) => liked.add(l.post_id));
  }
  return { posts, liked };
}
