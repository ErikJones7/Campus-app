export type Role = 'student' | 'ambassador' | 'owner';

export type Profile = {
  id: string;
  school_id: string;
  display_name: string;
  class_year: number | null;
  major: string | null;
  bio: string | null;
  avatar_path: string | null;
  role: Role;
  onboarded: boolean;
  muted_until: string | null;
  banned_at: string | null;
  created_at: string;
};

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
  like_count: number;
  comment_count: number;
  report_count: number;
  flagged: boolean;
  hidden: boolean;
  created_at: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'role' | 'class_year'> | null;
};

export type Comment = {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  hidden: boolean;
  created_at: string;
  author?: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'role'> | null;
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

export type ReportTarget = 'post' | 'comment' | 'suggestion' | 'profile';
