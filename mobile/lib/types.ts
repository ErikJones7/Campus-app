export type Role = 'student' | 'ambassador' | 'owner';

export type Profile = {
  id: string;
  school_id: string;
  display_name: string;
  read_receipts?: boolean;
  class_year: number | null;
  major: string | null;
  bio: string | null;
  avatar_path: string | null;
  role: Role;
  onboarded: boolean;
  muted_until?: string | null;
  banned_at?: string | null;
  terms_accepted_at?: string | null;
  created_at: string;
  banner_path: string | null;
  accent: string;
  hometown: string | null;
  pronouns: string | null;
  pinned_post_id: string | null;
  honors_visibility: 'school' | 'year';
  handle: string | null;
};

/** Profile columns any student can read. Ban, mute and terms fields come from my_account_status / mod_user_status. */
export const PROFILE_COLUMNS =
  'id,school_id,display_name,class_year,major,bio,avatar_path,role,onboarded,created_at,banner_path,accent,hometown,pronouns,pinned_post_id,honors_visibility,handle';

export type School = {
  id: string;
  name: string;
  short_name: string | null;
  is_review_school: boolean;
  anonymous_suggestions: boolean;
};

export type Post = {
  id: string;
  school_id: string;
  author_id: string;
  body: string;
  image_paths: string[];
  video_path?: string | null;
  audience?: 'campus' | 'friends';
  video_poster_path?: string | null;
  file_path?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  like_count: number;
  comment_count: number;
  report_count: number;
  flagged: boolean;
  hidden: boolean;
  created_at: string;
  group_id: string | null;
  kind: PostKind;
  repost_count: number;
  edited_at?: string | null;
  event_id?: string | null;
  game_id?: string | null;
  event?: Pick<CampusEvent, 'id' | 'title' | 'starts_at' | 'location' | 'canceled'> | null;
  game?: (Pick<Game, 'id' | 'team_id' | 'opponent' | 'starts_at' | 'location' | 'home_away' | 'status' | 'our_score' | 'their_score' | 'updated_at'> & { team?: Pick<Group, 'id' | 'name'> | null }) | null;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'role' | 'class_year' | 'handle'> | null;
  group?: Pick<Group, 'id' | 'name' | 'kind' | 'avatar_path' | 'verified'> | null;
  // Set when the post shows up in a timeline because someone reposted it.
  reposted_by?: Pick<Profile, 'id' | 'display_name'> | null;
};

export type FriendStatus = 'self' | 'friends' | 'requested' | 'incoming' | 'none';
export type ProfileSocial = { status: FriendStatus; friends: number; mutual: number };

export type PostKind = 'post' | 'question' | 'note' | 'announcement';

export type Comment = {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  hidden: boolean;
  created_at: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'role' | 'handle'> | null;
};

export type SuggestionStatus = 'open' | 'taken' | 'responded' | 'done' | 'declined';

export type Suggestion = {
  id: string;
  school_id: string;
  author_id: string | null;
  anonymous: boolean;
  title: string;
  body: string;
  status: SuggestionStatus;
  admin_response: string | null;
  vote_count: number;
  hidden: boolean;
  flagged: boolean;
  created_at: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path'> | null;
};

export type ReportTarget = 'post' | 'comment' | 'suggestion' | 'profile' | 'group' | 'honor' | 'story' | 'message' | 'listing' | 'event';

export type GroupKind = 'class' | 'club' | 'team' | 'year';
export type GroupRole = 'member' | 'manager' | 'leader';

export type Group = {
  id: string;
  school_id: string;
  kind: GroupKind;
  name: string;
  code: string | null;
  sport: string | null;
  description: string;
  avatar_path: string | null;
  banner_path: string | null;
  class_year: number | null;
  verified: boolean;
  source: 'catalog' | 'student';
  posting: 'members' | 'leaders';
  member_count: number;
  follower_count: number;
  pinned_post_id?: string | null;
  hidden: boolean;
  merged_into: string | null;
  created_by: string | null;
  created_at: string;
};

export type Membership = {
  group_id: string;
  user_id: string;
  role: GroupRole;
  title: string | null;
  joined_at: string;
  story_manager?: boolean; // a leader who also runs the page's stories
  profile?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'class_year'> | null;
  group?: Pick<Group, 'id' | 'name' | 'kind' | 'sport' | 'code' | 'verified' | 'avatar_path'> | null;
};

export type GameStatus = 'scheduled' | 'live' | 'final' | 'postponed' | 'canceled';

export type Game = {
  id: string;
  school_id: string;
  team_id: string;
  opponent: string;
  starts_at: string;
  location: string | null;
  home_away: 'home' | 'away' | 'neutral';
  status: GameStatus;
  our_score: number | null;
  their_score: number | null;
  notes: string | null;
  updated_at: string;
  team?: Pick<Group, 'id' | 'name' | 'sport'> | null;
};

export type HonorKind = 'award' | 'championship' | 'honor';
export type HonorLevel = 'school' | 'conference' | 'regional' | 'state' | 'national';

export type Honor = {
  id: string;
  user_id: string;
  kind: HonorKind;
  title: string;
  year: number | null;
  level: HonorLevel | null;
  group_id: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  group?: Pick<Group, 'id' | 'name'> | null;
};

export type StoryAudience = 'friends' | 'campus';

export type Story = {
  id: string;
  school_id: string;
  author_id: string;
  group_id: string | null;
  audience: StoryAudience;
  media_type: 'image' | 'video' | 'template';
  image_path: string | null; // photo (post-images) or video (post-videos)
  poster_path: string | null; // first frame of a video (post-images)
  template: string | null;
  overlays: import('@/components/StoryCanvas').Overlay[];
  caption: string | null;
  created_at: string;
  expires_at: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle'> | null;
  group?: Pick<Group, 'id' | 'name' | 'kind' | 'code' | 'avatar_path' | 'verified'> | null;
};

// One bubble in a story rail: everything one person (or one page) posted in the last day.
export type StoryOwner = {
  key: string; // 'u:<id>' or 'g:<id>'
  name: string;
  avatar_path: string | null;
  group: Story['group'] | null;
  author: Story['author'] | null;
  stories: Story[];
  latest: string;
};

export type ClubEventKind = 'event' | 'meeting' | 'match' | 'dance' | 'game' | 'social';

export type ClubEvent = CampusEvent;

// ---------- Phase 3 ----------
export type ChatKind = 'direct' | 'group' | 'page';
export type ChatSummary = {
  chat_id: string;
  kind: ChatKind;
  title: string | null;
  group_id: string | null;
  group_name: string | null;
  group_avatar: string | null;
  other_id: string | null;
  other_name: string | null;
  other_handle: string | null;
  other_avatar: string | null;
  member_count: number;
  last_message_at: string;
  last_body: string | null;
  last_sender: string | null;
  last_kind: 'text' | 'photo' | 'video' | 'file' | 'unsent' | null;
  unread: number;
  muted: boolean;
};
export type Message = {
  id: string;
  chat_id: string;
  sender_id: string | null;
  body: string | null;
  image_paths: string[];
  video_path: string | null;
  video_poster_path: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  listing_id: string | null;
  created_at: string;
  // Local only: still sending, or failed.
  pending?: 'sending' | 'failed';
};
export type ChatMember = {
  chat_id: string;
  user_id: string;
  role: 'admin' | 'member';
  status: 'active' | 'request' | 'left';
  last_read_at: string;
  seen_at: string | null;
  muted: boolean;
  profile?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle'> | null;
};

export type ListingCategory = 'textbooks' | 'furniture' | 'tickets' | 'electronics' | 'clothing' | 'housing' | 'other';
export type ListingCondition = 'new' | 'like_new' | 'good' | 'fair';
export type Listing = {
  id: string;
  school_id: string;
  seller_id: string;
  title: string;
  description: string;
  category: ListingCategory;
  price_cents: number | null;
  condition: ListingCondition | null;
  pickup: string | null;
  class_group_id: string | null;
  image_paths: string[];
  status: 'active' | 'sold' | 'removed';
  expires_at: string;
  created_at: string;
  seller?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle' | 'class_year'> | null;
  class_group?: Pick<Group, 'id' | 'name' | 'code'> | null;
};

export type EventKind = 'event' | 'meeting' | 'match' | 'dance' | 'game' | 'social';
export type CampusEvent = {
  id: string;
  school_id: string;
  group_id: string | null;
  kind: EventKind;
  title: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  notes: string | null;
  description: string | null;
  cover_path: string | null;
  capacity: number | null;
  ticketed: boolean;
  going_count: number;
  interested_count: number;
  canceled: boolean;
  created_by: string | null;
  updated_at: string;
  group?: Pick<Group, 'id' | 'name' | 'avatar_path' | 'kind' | 'code'> | null;
};
export type Rsvp = 'going' | 'interested' | null;
export type Ticket = { id: string; event_id: string; code: string; status: 'valid' | 'used' | 'canceled'; checked_in_at: string | null };

export type NotificationKind = 'friend_request' | 'friend_accept' | 'reply' | 'like' | 'mention' | 'message' | 'event_reminder' | 'page_post' | 'score'
  | 'event_canceled' | 'mod_report' | 'mod_request' | 'content_hidden' | 'report_result' | 'leader_request' | 'join_request' | 'game_check';
export type AppNotification = {
  id: string;
  kind: NotificationKind;
  actor_id: string | null;
  post_id: string | null;
  chat_id: string | null;
  event_id: string | null;
  group_id: string | null;
  game_id: string | null;
  count: number;
  detail?: string | null;
  created_at: string;
  read_at: string | null;
  actor?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle'> | null;
  group?: Pick<Group, 'id' | 'name' | 'avatar_path' | 'kind'> | null;
  event?: Pick<CampusEvent, 'id' | 'title' | 'starts_at' | 'location'> | null;
  game?: Pick<Game, 'id' | 'opponent' | 'status' | 'our_score' | 'their_score'> | null;
};
