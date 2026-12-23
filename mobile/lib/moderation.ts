import { supabase } from './supabase';

export type TargetType = 'post' | 'comment' | 'suggestion' | 'profile' | 'group' | 'honor' | 'story' | 'message' | 'listing' | 'event';

export type QueueItem = {
  target_type: TargetType;
  target_id: string;
  school_id: string;
  school_name: string | null;
  report_count: number;
  reasons: string[];
  details: string[];
  last_reported: string;
  preview: string | null;
  hidden: boolean;
  anonymous: boolean;
  author_id: string | null;
  author_name: string | null;
  author_handle: string | null;
  author_role: string | null;
  author_banned: boolean | null;
  author_muted_until: string | null;
  author_hidden: number;
  author_mutes: number;
  posted_at: string | null;
  post_id: string | null;
  bucket: string | null;
  images: string[];
};

export type LogEntry = {
  id: number;
  created_at: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  school_name: string | null;
  actor_name: string;
  target_name: string | null;
  person_name: string | null;
  hidden_now: boolean | null;
};

export const REASON_LABEL: Record<string, string> = {
  harassment: 'Harassment', threat: 'Threat', hate: 'Hate speech', sexual: 'Sexual content', spam: 'Spam', scam: 'Scam',
  impersonation: 'Impersonation', staff_account: 'Staff account', other: 'Other', auto_filter: 'Flagged by the word filter',
};

export const TYPE_LABEL: Record<TargetType, string> = {
  post: 'Post', comment: 'Reply', suggestion: 'Suggestion', profile: 'Profile', group: 'Page', honor: 'Award',
  story: 'Story', message: 'Message', listing: 'Listing', event: 'Event',
};

export async function loadQueue(): Promise<QueueItem[]> {
  const { data, error } = await supabase.rpc('mod_queue');
  if (error) throw error;
  return (data ?? []) as QueueItem[];
}

// Takes down one item. Profile text is blanked and awards are removed; everything else is hidden and can be restored.
export function hideItem(it: { target_type: TargetType; target_id: string }) {
  if (it.target_type === 'honor') return supabase.rpc('mod_remove_honor', { p_honor: it.target_id });
  if (it.target_type === 'profile') return supabase.rpc('mod_clear_profile', { p_user: it.target_id });
  return supabase.rpc('mod_set_hidden', { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true });
}

// A log line in words, to read after the name of whoever did it.
export function describeEntry(e: LogEntry): string {
  const type = (TYPE_LABEL[e.target_type as TargetType] ?? e.target_type ?? 'item').toLowerCase();
  const what = e.target_name ? `“${e.target_name}”` : `a deleted ${type}`;
  const theItem = e.target_name ? `the ${type} ${what}` : what;
  const by = e.person_name ? ` by ${e.person_name}` : '';
  const who = e.person_name ?? 'someone';
  switch (e.action) {
    case 'hide': return `took down ${theItem}${by}`;
    case 'unhide': return `put back ${theItem}${by}`;
    case 'dismiss_reports': return `dismissed reports on ${theItem}`;
    case 'mute': return `changed the mute on ${e.target_name ?? 'a student'}`;
    case 'ban': return `banned ${e.target_name ?? 'a student'}`;
    case 'unban': return `lifted the ban on ${e.target_name ?? 'a student'}`;
    case 'verify_group': return `verified ${what}`;
    case 'unverify_group': return `removed the verified mark from ${what}`;
    case 'merge_group': return `merged ${what} into another page`;
    case 'approve_leader': return `approved ${who} to lead ${what}`;
    case 'decline_leader': return `declined ${who}'s request to lead ${what}`;
    case 'clear_profile': return `cleared the profile text of ${e.target_name ?? 'a student'}`;
    case 'remove_honor': return `removed an award from ${e.target_name ?? 'a student'}`;
    case 'verify_honor': return `verified ${theItem}`;
    case 'unverify_honor': return `removed the verified mark from ${theItem}`;
    case 'set_class_year': return `changed the class year of ${e.target_name ?? 'a student'}`;
    default: return `${e.action.replace(/_/g, ' ')} ${e.target_name ? what : ''}`.trim();
  }
}

// Everything waiting for a moderator, for the number on the shield.
export async function waitingForMods(): Promise<number> {
  const { data } = await supabase.rpc('mod_counts');
  const c = data as { reports: number; pages: number; leaders: number; awards: number } | null;
  return c ? c.reports + c.pages + c.leaders + c.awards : 0;
}
