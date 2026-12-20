-- Phase 1 core schema: schools, profiles, feed, suggestions, moderation.
-- Every school-owned row carries school_id; RLS limits reads to the signed-in student's school.

create extension if not exists pgcrypto;

-- ---------- Schools ----------
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text,
  status text not null default 'waitlist' check (status in ('waitlist','live')),
  is_review_school boolean not null default false,
  -- When set, only addresses at this exact subdomain may join (keeps staff out where schools separate them).
  student_email_domain text,
  anonymous_suggestions boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.school_domains (
  domain text primary key check (domain = lower(domain)),
  school_id uuid not null references public.schools(id) on delete cascade
);

-- ---------- Profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  display_name text not null default '' check (char_length(display_name) <= 60),
  class_year int check (class_year between 1950 and 2100),
  major text check (char_length(major) <= 80),
  bio text check (char_length(bio) <= 300),
  avatar_path text,
  role text not null default 'student' check (role in ('student','ambassador','owner')),
  onboarded boolean not null default false,
  muted_until timestamptz,
  banned_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.profiles(school_id);

-- ---------- Content ----------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 5000),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 4),
  like_count int not null default 0,
  comment_count int not null default 0,
  report_count int not null default 0,
  flagged boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (char_length(body) > 0 or cardinality(image_paths) > 0)
);
create index on public.posts(school_id, created_at desc);
create index on public.posts(author_id, created_at desc);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  report_count int not null default 0,
  flagged boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.comments(post_id, created_at);

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- Suggestions: author_id is set only for named suggestions.
-- The real author of every suggestion lives in suggestion_authors, readable only by the author and the owner.
create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  author_id uuid references public.profiles(id) on delete set null,
  anonymous boolean not null default false,
  title text not null check (char_length(title) between 3 and 140),
  body text not null default '' check (char_length(body) <= 3000),
  status text not null default 'open' check (status in ('open','taken','responded','done','declined')),
  admin_response text check (char_length(admin_response) <= 3000),
  vote_count int not null default 0,
  report_count int not null default 0,
  flagged boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.suggestions(school_id, vote_count desc);

create table public.suggestion_authors (
  suggestion_id uuid primary key references public.suggestions(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.suggestion_votes (
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);

-- ---------- Safety ----------
create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_type text not null check (target_type in ('post','comment','suggestion','profile')),
  target_id uuid not null,
  reason text not null check (reason in ('harassment','threat','hate','sexual','spam','scam','impersonation','staff_account','other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index on public.reports(school_id, status, created_at desc);

create table public.banned_emails (
  email_hash text primary key,
  reason text,
  banned_by uuid,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  school_id uuid,
  action text not null,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.filter_terms (
  term text primary key check (term = lower(term)),
  action text not null check (action in ('block','flag'))
);

create table public.waitlist (
  email_hash text primary key,
  domain text not null,
  created_at timestamptz not null default now()
);

