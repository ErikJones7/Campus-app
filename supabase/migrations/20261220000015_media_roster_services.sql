-- Phase 2.4: roster posting, manager-only page stories, video and file posts,
-- story text overlays and templates, Suggestions retired, and the owner's
-- third-party services and costs tracker.

-- ---------- Roster posting ----------
-- Anyone on a page's roster can post to it. Announcements stay with page officers.
create or replace function public.can_post_in_group(p_group uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.merged_into is null and not g.hidden
      and g.school_id = public.my_school()
      and case
        when p_kind = 'announcement' then public.is_page_officer(g.id)
        when g.kind = 'year' then g.class_year = public.my_class_year()
        else public.is_group_member(g.id)
      end)
$$;

-- ---------- Social media managers post page stories ----------
-- A leader can also be the page's social media manager without giving up leadership.
alter table public.group_members add column if not exists story_manager boolean not null default false;

create or replace function public.is_story_manager(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members m join public.groups g on g.id = m.group_id
     where m.group_id = p_group and m.user_id = auth.uid()
       and (m.role = 'manager' or (m.role = 'leader' and m.story_manager))
       and (g.kind <> 'year' or g.class_year = public.my_class_year()))
$$;

-- Turn someone's social media manager status on or off. Leaders keep their role and get the flag;
-- everyone else becomes a manager or goes back to member.
create or replace function public.set_social_manager(p_group uuid, p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare g public.groups; m public.group_members; t public.profiles;
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  select * into g from public.groups where id = p_group;
  select * into t from public.profiles where id = p_user;
  if t.id is null or t.school_id <> g.school_id then raise exception 'not_found'; end if;
  select * into m from public.group_members where group_id = p_group and user_id = p_user;
  if m.role = 'leader' then
    update public.group_members set story_manager = p_on where group_id = p_group and user_id = p_user;
  elsif p_on then
    if g.kind = 'year' and t.class_year is distinct from g.class_year then raise exception 'not_in_class'; end if;
    insert into public.group_members(group_id, user_id, school_id, role)
    values (p_group, p_user, g.school_id, 'manager')
    on conflict (group_id, user_id) do update set role = 'manager';
  elsif m.role = 'manager' then
    if g.kind = 'year' then
      delete from public.group_members where group_id = p_group and user_id = p_user;
    else
      update public.group_members set role = 'member' where group_id = p_group and user_id = p_user;
    end if;
  end if;
  perform public.log_action('set_social_manager', 'group', p_group, g.school_id, jsonb_build_object('user', p_user, 'on', p_on));
end $$;
grant execute on function public.set_social_manager(uuid, uuid, boolean) to authenticated;

-- ---------- Story media, text and templates ----------
alter table public.stories alter column image_path drop not null;
alter table public.stories
  add column if not exists media_type text not null default 'image' check (media_type in ('image','video','template')),
  add column if not exists poster_path text check (char_length(poster_path) <= 300),
  add column if not exists template text check (template ~ '^[a-z]+-[0-9]{1,2}$'),
  add column if not exists overlays jsonb not null default '[]'::jsonb check (jsonb_typeof(overlays) = 'array' and pg_column_size(overlays) <= 8000);

create or replace function public.prepare_story() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups; n int; v_verdict text; o jsonb; v_text text := '';
  v_prefix text;
begin
  v := public.require_active_student();
  new.author_id := v.id;
  new.school_id := v.school_id;
  if new.group_id is not null then
    select * into g from public.groups where id = new.group_id;
    if g.id is null or g.school_id <> v.school_id or g.merged_into is not null or g.hidden
       or g.kind not in ('team','club','year') then
      raise exception 'not_found';
    end if;
    if not public.is_story_manager(g.id) then raise exception 'cannot_post_here'; end if;
    new.audience := 'campus';
  end if;
  -- Media must be files this student uploaded, in their own school folder.
  v_prefix := '^' || v.school_id::text || '/' || v.id::text || '/[A-Za-z0-9._-]+$';
  if new.media_type = 'template' then
    if new.template is null then raise exception 'bad_template'; end if;
    new.image_path := null; new.poster_path := null;
  else
    new.template := null;
    if new.image_path is null or new.image_path !~ v_prefix then raise exception 'bad_image_path'; end if;
    if new.media_type = 'video' and (new.poster_path is null or new.poster_path !~ v_prefix) then
      raise exception 'bad_image_path';
    end if;
    if new.media_type = 'image' then new.poster_path := null; end if;
  end if;
  -- Text overlays: at most 10, each checked by the keyword filter like any caption.
  if jsonb_array_length(new.overlays) > 10 then raise exception 'too_many_texts'; end if;
  for o in select * from jsonb_array_elements(new.overlays) loop
    if jsonb_typeof(o) <> 'object' or char_length(coalesce(o->>'text','')) > 200 then raise exception 'bad_overlay'; end if;
    v_text := v_text || ' ' || coalesce(o->>'text','');
  end loop;
  select count(*) into n from public.stories where author_id = v.id and created_at > now() - interval '1 day';
  if n >= 30 then raise exception 'rate_limited'; end if;
  v_verdict := public.check_text(trim(coalesce(new.caption,'') || ' ' || v_text));
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.caption := nullif(trim(new.caption), '');
  new.flagged := coalesce(v_verdict = 'flag', false);
  new.hidden := false;
  new.report_count := 0;
  new.created_at := now();
  new.expires_at := now() + interval '24 hours';
  return new;
end $$;

grant insert (media_type, poster_path, template, overlays) on public.stories to authenticated;

-- ---------- Video and file posts ----------
alter table public.posts
  add column if not exists video_path text check (char_length(video_path) <= 300),
  add column if not exists video_poster_path text check (char_length(video_poster_path) <= 300),
  add column if not exists file_path text check (char_length(file_path) <= 300),
  add column if not exists file_name text check (char_length(file_name) between 1 and 120),
  add column if not exists file_size int check (file_size between 1 and 10485760);

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.posts'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%char_length(body) > 0%';
  if c is not null then execute format('alter table public.posts drop constraint %I', c); end if;
end $$;
alter table public.posts add constraint posts_has_content check (
  char_length(body) > 0 or cardinality(image_paths) > 0 or video_path is not null or file_path is not null);
alter table public.posts add constraint posts_one_media_kind check (
  (case when cardinality(image_paths) > 0 then 1 else 0 end)
  + (case when video_path is not null then 1 else 0 end)
  + (case when file_path is not null then 1 else 0 end) <= 1);

-- Runs before posts_prepare: every media path must be the poster's own upload in their school folder.
create or replace function public.check_post_media() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_prefix text := '^' || public.my_school()::text || '/' || auth.uid()::text || '/[A-Za-z0-9._-]+$'; p text;
begin
  foreach p in array new.image_paths loop
    if p !~ v_prefix then raise exception 'bad_image_path'; end if;
  end loop;
  if new.video_path is not null and (new.video_path !~ v_prefix
     or new.video_poster_path is null or new.video_poster_path !~ v_prefix) then
    raise exception 'bad_image_path';
  end if;
  if new.video_path is null then new.video_poster_path := null; end if;
  if new.file_path is not null then
    if new.file_path !~ v_prefix or new.file_name is null then raise exception 'bad_image_path'; end if;
    if public.check_text(new.file_name) = 'block' then raise exception 'content_blocked'; end if;
  else
    new.file_name := null; new.file_size := null;
  end if;
  return new;
end $$;
revoke execute on function public.check_post_media() from authenticated;
drop trigger if exists posts_media_check on public.posts;
create trigger posts_media_check before insert on public.posts
  for each row execute function public.check_post_media();

grant insert (video_path, video_poster_path, file_path, file_name, file_size) on public.posts to authenticated;

-- Storage: videos (free plan caps any one file at 50 MB) and documents (10 MB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-videos', 'post-videos', false, 52428800, array['video/mp4','video/quicktime','video/webm']),
       ('post-files', 'post-files', false, 10485760, array[
         'application/pdf','text/plain','application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-powerpoint',
         'application/vnd.openxmlformats-officedocument.presentationml.presentation',
         'application/vnd.ms-excel',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

drop policy if exists storage_read_same_school on storage.objects;
drop policy if exists storage_write_own on storage.objects;
drop policy if exists storage_delete_own on storage.objects;
create policy storage_read_same_school on storage.objects for select to authenticated using (
  bucket_id in ('avatars','post-images','post-videos','post-files')
  and ((storage.foldername(name))[1] = public.my_school()::text or public.is_owner()));
create policy storage_write_own on storage.objects for insert to authenticated with check (
  bucket_id in ('avatars','post-images','post-videos','post-files')
  and (storage.foldername(name))[1] = public.my_school()::text
  and (storage.foldername(name))[2] = auth.uid()::text);
create policy storage_delete_own on storage.objects for delete to authenticated using (
  bucket_id in ('avatars','post-images','post-videos','post-files') and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- Suggestions retired ----------
-- Existing suggestions stay in the database; students can no longer create, vote on or delete them.
revoke execute on function public.create_suggestion(text, text, boolean) from authenticated;
revoke execute on function public.delete_my_suggestion(uuid) from authenticated;
revoke insert, delete on public.suggestion_votes from authenticated;
drop policy if exists suggestions_read on public.suggestions;
create policy suggestions_read on public.suggestions for select to authenticated using (public.is_owner());

-- ---------- Third-party services and costs (owner only) ----------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  purpose text not null default '' check (char_length(purpose) <= 300),
  plan text not null default '' check (char_length(plan) <= 80),
  status text not null default 'free' check (status in ('free','paid','not_yet','not_used')),
  monthly_cost numeric(10,2) not null default 0 check (monthly_cost >= 0),
  yearly_cost numeric(10,2) not null default 0 check (yearly_cost >= 0),
  one_time_cost numeric(10,2) not null default 0 check (one_time_cost >= 0),
  limits text not null default '' check (char_length(limits) <= 600),
  upgrade_option text not null default '' check (char_length(upgrade_option) <= 400),
  needed_for_launch boolean not null default false,
  url text check (url ~ '^https://'),
  notes text not null default '' check (char_length(notes) <= 1000),
  sort int not null default 0,
  checked_on date not null default current_date,
  updated_at timestamptz not null default now()
);
alter table public.services enable row level security;
create policy services_owner on public.services for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.services to authenticated;

insert into public.services (sort, name, purpose, plan, status, monthly_cost, yearly_cost, one_time_cost, limits, upgrade_option, needed_for_launch, url, notes)
values
 (1, 'Supabase', 'Database, sign-in codes, photo, video and file storage', 'Free', 'free', 0, 0, 0,
  '500 MB database, 1 GB file storage, 50 MB per file, 5 GB egress, 50,000 monthly users, 2 active projects. Free projects pause after 1 week with no activity.',
  'Pro: from $25/month (8 GB database, 100 GB storage, 250 GB egress, 100,000 monthly users). Extra storage $0.0213/GB, extra egress $0.09/GB.',
  true, 'https://supabase.com/pricing', 'Videos fill the 1 GB storage quickly. Pro is the likely first upgrade at launch.'),
 (2, 'Expo (EAS Build and Update)', 'Builds the iPhone and Android apps in the cloud (no Mac needed) and sends app updates', 'Free', 'free', 0, 0, 0,
  '15 iOS and 15 Android builds, updates for 1,000 monthly users.',
  'Starter: $19/month plus usage ($45 build credit, updates for 3,000 users). Production: $199/month.',
  true, 'https://expo.dev/pricing', ''),
 (3, 'Apple Developer Program', 'Needed to publish on the App Store', 'Not joined yet', 'not_yet', 0, 99, 0,
  'Required for TestFlight and App Store release.', '$99 per year.', true, 'https://developer.apple.com/programs/', 'Price as of 2026; confirm at signup.'),
 (4, 'Google Play Console', 'Needed to publish on Google Play', 'Not joined yet', 'not_yet', 0, 0, 25,
  'New personal accounts need 12 testers for 14 days before going public.', '$25 one time.', true, 'https://play.google.com/console/', 'Price as of 2026; confirm at signup.'),
 (5, 'Resend (email)', 'Sends sign-up codes from your own domain instead of Supabase''s test sender', 'Not set up yet', 'not_yet', 0, 0, 0,
  'Free: 3,000 emails a month, 100 a day, 3 domains.', 'Pro: $20/month for 50,000 emails.', true, 'https://resend.com/pricing',
  '100 a day can run out on a busy launch day at one school.'),
 (6, 'Domain name', 'Web address for the privacy, terms and contact pages and the email sender', 'Not bought yet', 'not_yet', 0, 15, 0,
  'Apple and Google need working privacy and support links.', 'About $10-20 a year depending on the name.', true, null, 'Waits on the app name.'),
 (7, 'Vercel (website hosting)', 'Hosts the admin site and the privacy, terms and contact pages', 'Not set up yet', 'not_yet', 0, 0, 0,
  'Hobby is free (100 GB transfer a month). Check Vercel''s terms on commercial use before launch.', 'Pro: $20 per user per month.', true, 'https://vercel.com/pricing',
  'Any static host works; the pages are plain files.'),
 (8, 'GitHub', 'Stores the code (ErikJones7/Campus-app)', 'Free', 'free', 0, 0, 0, 'Private repositories are free.', '', false, 'https://github.com/pricing', ''),
 (9, 'Strix', 'Security testing for Phase 4', 'Not used', 'not_used', 0, 0, 0,
  'Needs the Strix program plus an AI key, or paid cloud credits.', 'Credits are paid per scan.', false, 'https://app.strix.ai', 'Never buy credits without your OK.'),
 (10, 'Stripe', 'Later: marketplace payments and event tickets (Phase 6)', 'Not set up yet', 'not_yet', 0, 0, 0,
  'No monthly fee; a fee per payment.', 'Per-payment fees only.', false, 'https://stripe.com/pricing', 'Not needed until monetization.')
on conflict do nothing;
