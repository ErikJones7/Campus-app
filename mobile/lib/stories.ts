import type { Overlay } from '@/components/StoryCanvas';
import { type Bucket, uploadImage, uploadMedia } from './images';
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
        name: s.group ? s.group.name : s.author?.display_name ?? 'Student',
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

export type StoryMedia =
  | { kind: 'image'; uri: string; mimeType?: string | null }
  | { kind: 'video'; uri: string; mimeType?: string | null; posterUri: string }
  | { kind: 'template'; template: string };

export async function postStory(opts: {
  schoolId: string;
  userId: string;
  media: StoryMedia;
  overlays: Overlay[];
  audience: StoryAudience;
  groupId?: string | null;
}) {
  const uploaded: { bucket: Bucket; path: string }[] = [];
  try {
    let image_path: string | null = null;
    let poster_path: string | null = null;
    if (opts.media.kind === 'image') {
      image_path = await uploadImage('post-images', opts.schoolId, opts.userId, opts.media.uri, opts.media.mimeType);
      uploaded.push({ bucket: 'post-images', path: image_path });
    } else if (opts.media.kind === 'video') {
      image_path = await uploadMedia('post-videos', opts.schoolId, opts.userId, opts.media.uri, opts.media.mimeType || 'video/mp4');
      uploaded.push({ bucket: 'post-videos', path: image_path });
      poster_path = await uploadImage('post-images', opts.schoolId, opts.userId, opts.media.posterUri, 'image/jpeg');
      uploaded.push({ bucket: 'post-images', path: poster_path });
    }
    const { error } = await supabase.from('stories').insert({
      author_id: opts.userId,
      media_type: opts.media.kind,
      image_path,
      poster_path,
      template: opts.media.kind === 'template' ? opts.media.template : null,
      overlays: opts.overlays.filter((o) => o.text.trim()).map((o) => ({ ...o, text: o.text.trim() })),
      audience: opts.groupId ? 'campus' : opts.audience,
      group_id: opts.groupId ?? null,
    });
    if (error) throw error;
  } catch (e) {
    for (const u of uploaded) await supabase.storage.from(u.bucket).remove([u.path]);
    throw e;
  }
}

export async function deleteStory(story: Story) {
  const { error } = await supabase.from('stories').delete().eq('id', story.id);
  if (error) throw error;
  // Files are only removable by their uploader; a moderator deleting someone else's story leaves them to expire.
  if (story.media_type === 'video' && story.image_path) await supabase.storage.from('post-videos').remove([story.image_path]);
  else if (story.image_path) await supabase.storage.from('post-images').remove([story.image_path]);
  if (story.poster_path) await supabase.storage.from('post-images').remove([story.poster_path]);
}

// Tells the poster you saw their story, and likes or unlikes it when `liked` is given.
export const viewStory = (id: string, liked?: boolean) => supabase.rpc('view_story', { p_story: id, p_liked: liked ?? null });

export async function likedStory(id: string) {
  const { data } = await supabase.from('story_views').select('liked').eq('story_id', id).maybeSingle();
  return !!data?.liked;
}

export type StoryViewerRow = { user_id: string; display_name: string; handle: string | null; avatar_path: string | null; liked: boolean; viewed_at: string };
export async function storyViewers(id: string) {
  const { data, error } = await supabase.rpc('story_viewers', { p_story: id });
  if (error) throw error;
  return (data ?? []) as StoryViewerRow[];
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
