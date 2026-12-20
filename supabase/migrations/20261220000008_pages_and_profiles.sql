-- Phase 2 schema: class, club, team and graduating-class pages; sports games; profile customization.
-- Security-ready rules: every row carries school_id, all writes go through RLS-checked inserts or
-- SECURITY DEFINER functions, and screens never decide who can see what.

-- ---------- Pages ----------
-- One table for every kind of page so feeds, reports, moderation and tests are shared.
-- kind 'year' is the graduating-class page: membership is implied by profiles.class_year.
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  kind text not null check (kind in ('class','club','team','year')),
  name text not null check (char_length(name) between 2 and 80),
  code text check (char_length(code) <= 20),              -- course code for classes, e.g. BIO 101
  sport text check (char_length(sport) <= 40),            -- for teams, e.g. Soccer
  description text not null default '' check (char_length(description) <= 1000),
  avatar_path text,
  banner_path text,
  class_year int check (class_year between 1950 and 2100), -- for kind 'year'
  verified boolean not null default false,
  source text not null default 'student' check (source in ('catalog','student')),
  posting text not null default 'members' check (posting in ('members','leaders')),
  member_count int not null default 0,
  report_count int not null default 0,
  hidden boolean not null default false,
  merged_into uuid references public.groups(id),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'year') = (class_year is not null))
);
create index on public.groups(school_id, kind, name);
create unique index groups_unique_name on public.groups(school_id, kind, lower(coalesce(code, '') || '|' || name))
  where merged_into is null and kind <> 'year';
create unique index groups_unique_year on public.groups(school_id, class_year) where kind = 'year';

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  role text not null default 'member' check (role in ('member','leader')),
  title text check (char_length(title) <= 40),            -- Captain, President, Manager...
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members(user_id);

-- A student asks to lead a pre-loaded page; an ambassador approves.
create table public.leader_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  title text check (char_length(title) <= 40),
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open','approved','declined')),
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);

-- Posts can belong to a page. group_id null = the school feed.
alter table public.posts add column group_id uuid references public.groups(id) on delete cascade;
alter table public.posts add column kind text not null default 'post' check (kind in ('post','question','note','announcement'));
create index on public.posts(group_id, created_at desc);

-- ---------- Sports ----------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  team_id uuid not null references public.groups(id) on delete cascade,
  opponent text not null check (char_length(opponent) between 1 and 80),
  starts_at timestamptz not null,
  location text check (char_length(location) <= 120),
  home_away text not null default 'home' check (home_away in ('home','away','neutral')),
  status text not null default 'scheduled' check (status in ('scheduled','live','final','postponed','canceled')),
  our_score int check (our_score between 0 and 999),
  their_score int check (their_score between 0 and 999),
  notes text check (char_length(notes) <= 300),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on public.games(school_id, starts_at);
create index on public.games(team_id, starts_at);

-- ---------- Profiles ----------
alter table public.profiles
  add column banner_path text,
  add column accent text not null default 'evergreen'
    check (accent in ('evergreen','apricot','sky','plum','rose','gold','teal','slate')),
  add column hometown text check (char_length(hometown) <= 60),
  add column pronouns text check (char_length(pronouns) <= 30),
  add column pinned_post_id uuid references public.posts(id) on delete set null,
  add column honors_visibility text not null default 'school' check (honors_visibility in ('school','year'));

-- Awards, championships and honors. Students add their own; a team leader or ambassador verifies.
create table public.profile_honors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  kind text not null check (kind in ('award','championship','honor')),
  title text not null check (char_length(title) between 2 and 100),
  year int check (year between 1950 and 2100),
  level text check (level in ('school','conference','regional','state','national')),
  group_id uuid references public.groups(id) on delete set null,  -- team or club it was earned with
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.profile_honors(user_id);
create index on public.profile_honors(group_id) where verified_at is null;

-- Reports can now target pages, games and honors.
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','suggestion','profile','group','honor'));
