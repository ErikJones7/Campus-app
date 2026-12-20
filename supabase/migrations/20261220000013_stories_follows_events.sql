-- Stories, page follows, social media managers, club events, and the Campus / Friends / Following feeds.
-- Every table here is keyed on school_id and protected by RLS, so the Phase 4 security overhaul can
-- tighten rules in place without changing the app.

-- ---------- Page roles: leader (president/captain), manager (social media), member ----------
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check
  check (role in ('member','manager','leader'));

-- Leaders and managers of a page. On a graduating-class page they must still be in that class year.
create or replace function public.is_page_officer(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.group_id = p_group and gm.user_id = auth.uid() and gm.role in ('leader','manager')
       and (g.kind <> 'year' or g.class_year = public.my_class_year()))
$$;

-- Leaders now also run graduating-class pages (the class president).
create or replace function public.is_group_leader(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.group_id = p_group and gm.user_id = auth.uid() and gm.role = 'leader'
       and (g.kind <> 'year' or g.class_year = public.my_class_year()))
$$;

create or replace function public.can_manage_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.merged_into is null
      and (public.can_moderate_school(g.school_id)
           or (g.school_id = public.my_school() and public.is_group_leader(g.id))))
$$;

-- Announcements (posts shown as the page) come from leaders and managers.
create or replace function public.can_post_in_group(p_group uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.merged_into is null and not g.hidden
      and g.school_id = public.my_school()
      and case
        when p_kind = 'announcement' then public.is_page_officer(g.id)
        when g.kind = 'year' then g.class_year = public.my_class_year()
        when g.posting = 'leaders' then public.is_page_officer(g.id)
        else public.is_group_member(g.id)
      end)
$$;

-- Leaders name managers; on class pages the president can name anyone in that class year.
create or replace function public.set_member(p_group uuid, p_user uuid, p_role text, p_title text default null)
returns void language plpgsql security definer set search_path = public as $$
declare g public.groups; t public.profiles;
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  select * into g from public.groups where id = p_group;
  if p_role = 'remove' then
    delete from public.group_members where group_id = p_group and user_id = p_user;
  elsif p_role in ('member','manager','leader') then
    if public.check_text(p_title) = 'block' then raise exception 'content_blocked'; end if;
    if g.kind = 'year' then
      select * into t from public.profiles where id = p_user;
      if t.id is null or t.school_id <> g.school_id or t.class_year is distinct from g.class_year then
        raise exception 'not_in_class';
      end if;
      if p_role = 'member' then
        delete from public.group_members where group_id = p_group and user_id = p_user;
      else
        insert into public.group_members(group_id, user_id, school_id, role, title)
        values (p_group, p_user, g.school_id, p_role, nullif(trim(p_title), ''))
        on conflict (group_id, user_id) do update set role = excluded.role, title = excluded.title;
      end if;
    else
      update public.group_members set role = p_role, title = nullif(trim(p_title), '')
       where group_id = p_group and user_id = p_user;
      if not found then raise exception 'not_a_member'; end if;
    end if;
  else
    raise exception 'bad_role';
  end if;
  perform public.log_action('set_member', 'group', p_group, g.school_id, jsonb_build_object('user', p_user, 'role', p_role));
end $$;

-- Class presidents ask to run their graduating-class page; an ambassador approves, as with clubs and teams.
create or replace function public.request_leadership(p_group uuid, p_title text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups;
begin
  v := public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.school_id <> v.school_id or g.merged_into is not null
     or g.kind not in ('club','team','year')
     or (g.kind = 'year' and g.class_year is distinct from v.class_year) then
    raise exception 'not_found';
  end if;
  if public.is_group_leader(p_group) then raise exception 'already_leader'; end if;
  if public.check_text(concat_ws(' ', p_title, p_note)) = 'block' then raise exception 'content_blocked'; end if;
  if g.kind <> 'year' then
    insert into public.group_members(group_id, user_id, school_id) values (p_group, v.id, v.school_id) on conflict do nothing;
  end if;
  insert into public.leader_requests(group_id, user_id, school_id, title, note)
  values (p_group, v.id, v.school_id,
          coalesce(nullif(trim(p_title), ''), case when g.kind = 'year' then 'Class President' end),
          nullif(trim(p_note), ''))
  on conflict (group_id, user_id) do update set status = 'open', title = excluded.title, note = excluded.note,
    created_at = now(), resolved_by = null;
end $$;

-- ---------- Follows: anyone at the school can follow a team or club without joining ----------
alter table public.groups add column if not exists follower_count int not null default 0;

create table public.group_follows (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_follows(user_id);
alter table public.group_follows enable row level security;
create policy follows_read on public.group_follows for select to authenticated using (
  user_id = auth.uid() or public.can_moderate_school(school_id));
-- Writes go through follow_group / unfollow_group only.

create or replace function public.follow_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups; n int;
begin
  v := public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.school_id <> v.school_id or g.kind not in ('team','club')
     or g.merged_into is not null or g.hidden then
    raise exception 'not_found';
  end if;
  select count(*) into n from public.group_follows where user_id = v.id;
  if n >= 300 then raise exception 'rate_limited'; end if;
  insert into public.group_follows(group_id, user_id, school_id) values (p_group, v.id, v.school_id)
  on conflict do nothing;
end $$;

create or replace function public.unfollow_group(p_group uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.group_follows where group_id = p_group and user_id = auth.uid()
$$;

create or replace function public.bump_follower_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.groups set follower_count = greatest(follower_count + (case when tg_op = 'INSERT' then 1 else -1 end), 0)
   where id = coalesce(new.group_id, old.group_id);
  return null;
end $$;
create trigger group_follows_count after insert or delete on public.group_follows
  for each row execute function public.bump_follower_count();

-- ---------- Stories: a photo plus optional caption, gone after 24 hours ----------
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  author_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,     -- set = official page story
  audience text not null default 'friends' check (audience in ('friends','campus')),
  image_path text not null check (char_length(image_path) <= 300),
  caption text check (char_length(caption) <= 200),
  flagged boolean not null default false,
  hidden boolean not null default false,
  report_count int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index on public.stories(school_id, expires_at);
create index on public.stories(author_id, created_at);
create index on public.stories(group_id, created_at);
alter table public.stories enable row level security;

create policy stories_read on public.stories for select to authenticated using (
  public.is_owner() or (
    school_id = public.my_school()
    and (expires_at > now() or public.is_moderator())
    and (not hidden or author_id = auth.uid() or public.is_moderator())
    and not public.is_blocked_with(author_id)
    and case
      when group_id is not null then public.can_see_group(group_id)
      when audience = 'campus' then true
      else author_id = auth.uid() or author_id in (select public.my_friend_ids())
          or public.is_moderator()
    end));
create policy stories_insert on public.stories for insert to authenticated with check (author_id = auth.uid());
create policy stories_delete on public.stories for delete to authenticated using (
  author_id = auth.uid() or public.can_moderate_school(school_id)
  or (group_id is not null and public.can_manage_group(group_id)));
-- No update policy: stories can't be edited; moderation goes through functions.

create or replace function public.prepare_story() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups; n int; v_verdict text;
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
    if not public.is_page_officer(g.id) then raise exception 'cannot_post_here'; end if;
    new.audience := 'campus';
  end if;
  -- The photo must be one this student uploaded, in their own school folder.
  if new.image_path !~ ('^' || v.school_id::text || '/' || v.id::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'bad_image_path';
  end if;
  select count(*) into n from public.stories where author_id = v.id and created_at > now() - interval '1 day';
  if n >= 30 then raise exception 'rate_limited'; end if;
  v_verdict := public.check_text(new.caption);
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.caption := nullif(trim(new.caption), '');
  new.flagged := coalesce(v_verdict = 'flag', false);
  new.hidden := false;
  new.report_count := 0;
  new.created_at := now();
  new.expires_at := now() + interval '24 hours';
  return new;
end $$;
create trigger stories_prepare before insert on public.stories
  for each row execute function public.prepare_story();

-- Story rows for the two Home rails. Runs as the caller, so the read policy above still applies.
--   campus:  page stories + anyone's "Whole campus" stories
--   friends: your own and your friends' stories (either audience)
create or replace function public.story_feed(p_scope text)
returns setof public.stories
language sql stable security invoker set search_path = public as $$
  select s.* from public.stories s
   where s.expires_at > now() and not s.hidden
     and case p_scope
       when 'campus' then s.group_id is not null or s.audience = 'campus'
       when 'friends' then s.group_id is null
            and (s.author_id = auth.uid() or s.author_id in (select public.my_friend_ids()))
       else false
     end
   order by s.created_at
   limit 300
$$;

-- ---------- Club events (meetings, matches, socials) ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null default 'event' check (kind in ('event','meeting','match')),
  title text not null check (char_length(title) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text check (char_length(location) <= 120),
  notes text check (char_length(notes) <= 300),
  canceled boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index on public.events(school_id, starts_at);
create index on public.events(group_id, starts_at);
alter table public.events enable row level security;
create policy events_read on public.events for select to authenticated using (
  public.is_owner() or (school_id = public.my_school() and public.can_see_group(group_id)));
create policy events_insert on public.events for insert to authenticated with check (public.can_manage_group(group_id));
create policy events_update on public.events for update to authenticated
  using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));
create policy events_delete on public.events for delete to authenticated using (public.can_manage_group(group_id));

create or replace function public.prepare_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where id = new.group_id;
  if g.id is null or g.kind <> 'club' or g.merged_into is not null then raise exception 'not_a_club'; end if;
  if not public.can_manage_group(g.id) then raise exception 'not_allowed'; end if;
  if tg_op = 'UPDATE' and new.group_id <> old.group_id then raise exception 'not_allowed'; end if;
  if public.check_text(concat_ws(' ', new.title, new.location, new.notes)) = 'block' then raise exception 'content_blocked'; end if;
  new.school_id := g.school_id;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;
create trigger events_prepare before insert or update on public.events
  for each row execute function public.prepare_event();

-- ---------- Reporting and moderation cover stories ----------
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','suggestion','profile','group','honor','story'));

create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_count int;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'profile' then (select school_id from public.profiles where id = p_target_id)
    when 'group' then (select school_id from public.groups where id = p_target_id)
    when 'honor' then (select school_id from public.profile_honors where id = p_target_id)
    when 'story' then (select school_id from public.stories where id = p_target_id)
  end;
  if v_school is null or v_school <> public.my_school() then raise exception 'not_found'; end if;

  insert into public.reports(school_id, reporter_id, target_type, target_id, reason, details)
  values (v_school, auth.uid(), p_target_type, p_target_id, p_reason, p_details)
  on conflict (reporter_id, target_type, target_id) do nothing;

  select count(*) into v_count from public.reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open';

  if p_target_type = 'post' then
    update public.posts set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'comment' then
    update public.comments set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'suggestion' then
    update public.suggestions set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'story' then
    update public.stories set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'group' then
    update public.groups set report_count = v_count, hidden = hidden or v_count >= 5 where id = p_target_id and kind <> 'year';
  end if;
  if p_target_type = 'honor' and v_count >= 3 then
    delete from public.profile_honors where id = p_target_id and verified_at is null;
  end if;
  if p_reason = 'threat' then
    perform public.log_action('threat_reported', p_target_type, p_target_id, v_school, jsonb_build_object('details', p_details));
  end if;
end $$;

create or replace function public.mod_set_hidden(p_target_type text, p_target_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'group' then (select school_id from public.groups where id = p_target_id and kind <> 'year')
    when 'story' then (select school_id from public.stories where id = p_target_id)
  end;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  if p_target_type = 'post' then update public.posts set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'comment' then update public.comments set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'group' then update public.groups set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'story' then update public.stories set hidden = p_hidden where id = p_target_id;
  else update public.suggestions set hidden = p_hidden where id = p_target_id; end if;
  update public.reports set status = case when p_hidden then 'actioned' else 'dismissed' end,
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.log_action(case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, v_school);
end $$;

-- ---------- Feeds ----------
--   campus:    school-wide posts plus team and club page posts
--   friends:   your own and your friends' school-wide posts and reposts
--   following: posts on teams and clubs you follow or belong to
create or replace function public.timeline(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns table(post_id uuid, reposted_by uuid, sort_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with friends as (select public.my_friend_ids() as id),
  pages as (
    select group_id from public.group_follows where user_id = auth.uid()
    union
    select gm.group_id from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.user_id = auth.uid() and g.kind in ('team','club')
  ),
  items as (
    select p.id as post_id, null::uuid as reposted_by, p.created_at as sort_at
      from public.posts p left join public.groups g on g.id = p.group_id
     where p_scope = 'campus' and (p.group_id is null or g.kind in ('team','club'))
    union all
    select p.id, null::uuid, p.created_at
      from public.posts p
     where p_scope = 'friends' and p.group_id is null
       and (p.author_id = auth.uid() or p.author_id in (select id from friends))
    union all
    select r.post_id, r.user_id, r.created_at
      from public.post_reposts r
     where p_scope = 'friends' and (r.user_id = auth.uid() or r.user_id in (select id from friends))
       and exists (select 1 from public.posts p where p.id = r.post_id)
    union all
    select p.id, null::uuid, p.created_at
      from public.posts p
     where p_scope = 'following' and p.group_id in (select group_id from pages)
  ),
  latest as (
    select distinct on (post_id) post_id, reposted_by, sort_at from items order by post_id, sort_at desc
  )
  select post_id, reposted_by, sort_at from latest
   where p_before is null or sort_at < p_before
   order by sort_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- ---------- Grants ----------
revoke execute on function public.is_page_officer(uuid), public.follow_group(uuid), public.unfollow_group(uuid),
  public.story_feed(text) from public, anon;
grant execute on function public.is_page_officer(uuid), public.follow_group(uuid), public.unfollow_group(uuid),
  public.story_feed(text) to authenticated;
revoke execute on function public.bump_follower_count(), public.prepare_story(), public.prepare_event()
  from public, anon, authenticated;
grant select, insert, delete on public.stories to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select on public.group_follows to authenticated;
