import { uploadImage } from './images';
import { supabase } from './supabase';
import type { Story, StoryAudience, StoryOwner } from './types';

const STORY_SELECT =
  '*, author:profiles!stories_author_id_fkey(id, display_name, avatar_path, handle), group:groups!stories_group_id_fkey(id, name, kind, code, avatar_path, verified)';

export type StoryScope = 'campus' | 'friends';

// Stories for one Home rail, grouped into one bubble per person or page, newest bubble first.
export async function loadStoryRail(scope: StoryScope, meId?: string): Promise<StoryOwner[]> {
  const { data: rows, error } = await supabase.rpc('story_feed', { p_scope: scope });
  if (error) throw error;
  const ids = ((rows ?? []) as { id: string }[]).map((r) => r.id);
  if (!ids.length) return [];
  const { data, error: e2 } = await supabase.from('stories').select(STORY_SELECT).in('id', ids).order('created_at');
  if (e2) throw e2;
  const owners = new Map<string, StoryOwner>();
  for (const s of (data ?? []) as unknown as Story[]) {
    const key = s.group_id ? `g:${s.group_id}` : `u:${s.author_id}`;
    let o = owners.get(key);
    if (!o) {
      o = {
        key,
        name: s.group ? (s.group.kind === 'year' ? s.group.name : s.group.name) : s.author?.display_name ?? 'Student',
        avatar_path: s.group ? s.group.avatar_path : s.author?.avatar_path ?? null,
        group: s.group ?? null,
        author: s.group ? null : s.author ?? null,
        stories: [],
        latest: s.created_at,
      };
      owners.set(key, o);
    }
    o.stories.push(s);
    o.latest = s.created_at;
  }
  const list = [...owners.values()].sort((a, b) => b.latest.localeCompare(a.latest));
  // Your own stories always come first in the Friends rail.
  if (meId) list.sort((a, b) => Number(b.key === `u:${meId}`) - Number(a.key === `u:${meId}`));
  return list;
}

export async function postStory(opts: {
  schoolId: string;
  userId: string;
  uri: string;
  mimeType?: string | null;
  caption: string;
  audience: StoryAudience;
  groupId?: string | null;
}) {
  const path = await uploadImage('post-images', opts.schoolId, opts.userId, opts.uri, opts.mimeType);
  const { error } = await supabase.from('stories').insert({
    author_id: opts.userId,
    image_path: path,
    caption: opts.caption.trim() || null,
    audience: opts.groupId ? 'campus' : opts.audience,
    group_id: opts.groupId ?? null,
  });
  if (error) {
    await supabase.storage.from('post-images').remove([path]);
    throw error;
  }
}

export async function deleteStory(story: Story) {
  const { error } = await supabase.from('stories').delete().eq('id', story.id);
  if (error) throw error;
  // The photo is only removable by its uploader; page leaders deleting someone else's story leave it to expire.
  await supabase.storage.from('post-images').remove([story.image_path]);
}

// Stories the person has already opened, so their bubble ring can go quiet. Kept in memory for the session.
const seen = new Set<string>();
export const markSeen = (id: string) => seen.add(id);
export const allSeen = (o: StoryOwner) => o.stories.every((s) => seen.has(s.id));

// The viewer reads the rail it was opened from, without loading it again.
let lastRail: StoryOwner[] = [];
export const setOpenRail = (r: StoryOwner[]) => {
  lastRail = r;
};
export const openRail = () => lastRail;

export function timeAgoShort(iso: string) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`;
}
