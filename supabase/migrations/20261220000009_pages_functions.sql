-- Phase 2 functions and triggers for pages, games, honors and profile customization.

-- ---------- Helpers ----------
create or replace function public.my_class_year() returns int
language sql stable security definer set search_path = public as $$
  select class_year from public.profiles where id = auth.uid()
$$;

create or replace function public.is_group_leader(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members
                 where group_id = p_group and user_id = auth.uid() and role = 'leader')
$$;

create or replace function public.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid())
$$;

-- Leaders manage their own page; ambassadors manage any page at their school; the owner manages all.
create or replace function public.can_manage_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.merged_into is null
      and (public.can_moderate_school(g.school_id)
           or (g.school_id = public.my_school() and g.kind <> 'year' and public.is_group_leader(g.id))))
$$;

-- Who can see a page. Graduating-class pages are visible only to that class year (and moderators).
create or replace function public.can_see_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group
      and (public.is_owner()
           or (g.school_id = public.my_school()
               and (not g.hidden or public.is_moderator() or g.created_by = auth.uid())
               and (g.kind <> 'year' or g.class_year = public.my_class_year() or public.is_moderator()))))
$$;

create or replace function public.can_post_in_group(p_group uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group and g.merged_into is null and not g.hidden
      and g.school_id = public.my_school()
      and case
        when g.kind = 'year' then g.class_year = public.my_class_year() and p_kind <> 'announcement'
        when p_kind = 'announcement' then public.is_group_leader(g.id)
        when g.posting = 'leaders' then public.is_group_leader(g.id)
        else public.is_group_member(g.id)
      end)
$$;

-- ---------- Posts: page-aware version of the Phase 1 trigger ----------
create or replace function public.prepare_content() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_verdict text;
  v_kind text;
begin
  select * into v_profile from public.profiles where id = auth.uid();
  if v_profile.id is null then raise exception 'not_signed_in'; end if;
  if v_profile.banned_at is not null then raise exception 'banned'; end if;
  if v_profile.muted_until is not null and v_profile.muted_until > now() then
    raise exception 'muted_until:%', v_profile.muted_until;
  end if;
  if not v_profile.onboarded then raise exception 'finish_profile_first'; end if;

  new.author_id := v_profile.id;
  if tg_table_name = 'comments' then
    select school_id into new.school_id from public.posts where id = new.post_id;
    if new.school_id is distinct from v_profile.school_id then raise exception 'wrong_school'; end if;
    if not exists (select 1 from public.posts p where p.id = new.post_id
                   and (p.group_id is null or public.can_see_group(p.group_id))) then
      raise exception 'not_found';
    end if;
  else
    new.school_id := v_profile.school_id;
    v_kind := coalesce(new.kind, 'post');
    if new.group_id is null then
      if v_kind <> 'post' then raise exception 'bad_post_kind'; end if;
    else
      if v_kind in ('question','note') and not exists (
        select 1 from public.groups where id = new.group_id and kind in ('class','year')) then
        raise exception 'bad_post_kind';
      end if;
      if not public.can_post_in_group(new.group_id, v_kind) then raise exception 'cannot_post_here'; end if;
    end if;
    new.kind := v_kind;
  end if;

  v_verdict := public.check_text(new.body);
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.flagged := coalesce(v_verdict = 'flag', false);
  new.hidden := false;
  new.report_count := 0;
  if tg_table_name = 'posts' then new.like_count := 0; new.comment_count := 0; end if;
  new.created_at := now();
  return new;
end $$;

-- ---------- Groups ----------
create or replace function public.bump_member_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.groups set member_count = member_count + (case when tg_op = 'INSERT' then 1 else -1 end)
   where id = coalesce(new.group_id, old.group_id);
  return null;
end $$;
create trigger group_members_count after insert or delete on public.group_members
  for each row execute function public.bump_member_count();

create or replace function public.require_active_student() returns public.profiles
language plpgsql stable security definer set search_path = public as $$
declare v public.profiles;
begin
  select * into v from public.profiles where id = auth.uid();
  if v.id is null then raise exception 'not_signed_in'; end if;
  if v.banned_at is not null then raise exception 'banned'; end if;
  if v.muted_until is not null and v.muted_until > now() then raise exception 'muted_until:%', v.muted_until; end if;
  if not v.onboarded then raise exception 'finish_profile_first'; end if;
  return v;
end $$;

-- Students create class, club and team pages. Club and team creators become the first leader.
create or replace function public.create_group(p_kind text, p_name text, p_code text default null,
  p_sport text default null, p_description text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v public.profiles; v_id uuid;
begin
  v := public.require_active_student();
  if p_kind not in ('class','club','team') then raise exception 'bad_kind'; end if;
  if (select count(*) from public.groups where created_by = v.id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_pages_today';
  end if;
  if public.check_text(concat_ws(' ', p_name, p_code, p_sport, p_description)) = 'block' then raise exception 'content_blocked'; end if;
  if exists (select 1 from public.groups g where g.school_id = v.school_id and g.kind = p_kind and g.merged_into is null
             and lower(coalesce(g.code, '') || '|' || g.name) = lower(coalesce(nullif(trim(p_code), ''), '') || '|' || trim(p_name))) then
    raise exception 'page_exists';
  end if;
  insert into public.groups(school_id, kind, name, code, sport, description, source, created_by,
                            posting)
  values (v.school_id, p_kind, trim(p_name), nullif(trim(p_code), ''), nullif(trim(p_sport), ''),
          coalesce(trim(p_description), ''), 'student', v.id,
          case when p_kind = 'team' then 'leaders' else 'members' end)
  returning id into v_id;
  insert into public.group_members(group_id, user_id, school_id, role, title)
  values (v_id, v.id, v.school_id, case when p_kind = 'class' then 'member' else 'leader' end,
          case when p_kind = 'club' then 'Founder' when p_kind = 'team' then 'Captain' end);
  return v_id;
end $$;

-- The graduating-class page for my class year, created the first time someone opens it.
create or replace function public.my_year_group() returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.profiles; v_id uuid;
begin
  select * into v from public.profiles where id = auth.uid();
  if v.id is null then raise exception 'not_signed_in'; end if;
  if v.class_year is null then return null; end if;
  select id into v_id from public.groups where school_id = v.school_id and kind = 'year' and class_year = v.class_year;
  if v_id is null then
    insert into public.groups(school_id, kind, name, class_year, verified, source)
    values (v.school_id, 'year', 'Class of ' || v.class_year, v.class_year, true, 'catalog')
    on conflict do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.groups where school_id = v.school_id and kind = 'year' and class_year = v.class_year;
    end if;
  end if;
  return v_id;
end $$;

create or replace function public.update_group(p_group uuid, p_name text, p_description text, p_posting text,
  p_avatar_path text default null, p_banner_path text default null, p_sport text default null)
returns void language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where id = p_group;
  if g.id is null or g.kind = 'year' or not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  if p_posting not in ('members','leaders') then raise exception 'bad_posting'; end if;
  if public.check_text(concat_ws(' ', p_name, p_description, p_sport)) = 'block' then raise exception 'content_blocked'; end if;
  -- Image paths must be files the caller uploaded at this school.
  if p_avatar_path is not null and p_avatar_path not like g.school_id::text || '/' || auth.uid()::text || '/%'
     and p_avatar_path is distinct from g.avatar_path then raise exception 'bad_image'; end if;
  if p_banner_path is not null and p_banner_path not like g.school_id::text || '/' || auth.uid()::text || '/%'
     and p_banner_path is distinct from g.banner_path then raise exception 'bad_image'; end if;
  update public.groups set name = trim(p_name), description = coalesce(trim(p_description), ''), posting = p_posting,
         avatar_path = p_avatar_path, banner_path = p_banner_path,
         sport = case when kind = 'team' then nullif(trim(p_sport), '') else sport end
   where id = p_group;
  perform public.log_action('update_group', 'group', p_group, g.school_id);
end $$;

create or replace function public.join_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups;
begin
  v := public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.school_id <> v.school_id or g.kind = 'year' or g.merged_into is not null or g.hidden then
    raise exception 'not_found';
  end if;
  insert into public.group_members(group_id, user_id, school_id) values (p_group, v.id, v.school_id)
  on conflict do nothing;
end $$;

create or replace function public.leave_group(p_group uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.group_members where group_id = p_group and user_id = auth.uid()
$$;

-- Leaders (or moderators) promote, demote, retitle or remove members of their page.
create or replace function public.set_member(p_group uuid, p_user uuid, p_role text, p_title text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  select school_id into v_school from public.groups where id = p_group;
  if p_role = 'remove' then
    delete from public.group_members where group_id = p_group and user_id = p_user;
  elsif p_role in ('member','leader') then
    if public.check_text(p_title) = 'block' then raise exception 'content_blocked'; end if;
    update public.group_members set role = p_role, title = nullif(trim(p_title), '')
     where group_id = p_group and user_id = p_user;
    if not found then raise exception 'not_a_member'; end if;
  else
    raise exception 'bad_role';
  end if;
  perform public.log_action('set_member', 'group', p_group, v_school, jsonb_build_object('user', p_user, 'role', p_role));
end $$;

create or replace function public.request_leadership(p_group uuid, p_title text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups;
begin
  v := public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.school_id <> v.school_id or g.kind not in ('club','team') or g.merged_into is not null then
    raise exception 'not_found';
  end if;
  if public.is_group_leader(p_group) then raise exception 'already_leader'; end if;
  if public.check_text(concat_ws(' ', p_title, p_note)) = 'block' then raise exception 'content_blocked'; end if;
  insert into public.group_members(group_id, user_id, school_id) values (p_group, v.id, v.school_id) on conflict do nothing;
  insert into public.leader_requests(group_id, user_id, school_id, title, note)
  values (p_group, v.id, v.school_id, nullif(trim(p_title), ''), nullif(trim(p_note), ''))
  on conflict (group_id, user_id) do update set status = 'open', title = excluded.title, note = excluded.note,
    created_at = now(), resolved_by = null;
end $$;

create or replace function public.mod_resolve_leader_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.leader_requests;
begin
  select * into r from public.leader_requests where id = p_request;
  if r.id is null or not public.can_moderate_school(r.school_id) then raise exception 'not_allowed'; end if;
  update public.leader_requests set status = case when p_approve then 'approved' else 'declined' end,
         resolved_by = auth.uid() where id = p_request;
  if p_approve then
    insert into public.group_members(group_id, user_id, school_id, role, title)
    values (r.group_id, r.user_id, r.school_id, 'leader', r.title)
    on conflict (group_id, user_id) do update set role = 'leader', title = coalesce(excluded.title, group_members.title);
  end if;
  perform public.log_action(case when p_approve then 'approve_leader' else 'decline_leader' end,
                            'group', r.group_id, r.school_id, jsonb_build_object('user', r.user_id));
end $$;

create or replace function public.mod_verify_group(p_group uuid, p_verified boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.groups where id = p_group and kind <> 'year';
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  update public.groups set verified = p_verified where id = p_group;
  perform public.log_action(case when p_verified then 'verify_group' else 'unverify_group' end, 'group', p_group, v_school);
end $$;

-- Merge a duplicate page into another: members, posts, games and honors move; the duplicate is hidden.
create or replace function public.mod_merge_groups(p_source uuid, p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.groups; t public.groups;
begin
  select * into s from public.groups where id = p_source;
  select * into t from public.groups where id = p_target;
  if s.id is null or t.id is null or s.id = t.id or s.school_id <> t.school_id or s.kind <> t.kind
     or s.kind = 'year' or s.merged_into is not null or t.merged_into is not null then
    raise exception 'cannot_merge';
  end if;
  if not public.can_moderate_school(s.school_id) then raise exception 'not_allowed'; end if;
  insert into public.group_members(group_id, user_id, school_id, role, title, joined_at)
    select t.id, m.user_id, m.school_id, m.role, m.title, m.joined_at from public.group_members m where m.group_id = s.id
  on conflict (group_id, user_id) do update set
    role = case when group_members.role = 'leader' or excluded.role = 'leader' then 'leader' else 'member' end,
    title = coalesce(group_members.title, excluded.title);
  delete from public.group_members where group_id = s.id;
  update public.posts set group_id = t.id where group_id = s.id;
  update public.games set team_id = t.id where team_id = s.id;
  update public.profile_honors set group_id = t.id where group_id = s.id;
  update public.leader_requests set status = 'declined', resolved_by = auth.uid() where group_id = s.id and status = 'open';
  update public.groups set merged_into = t.id, hidden = true where id = s.id;
  update public.groups set verified = verified or s.verified,
         description = case when description = '' then s.description else description end
   where id = t.id;
  perform public.log_action('merge_group', 'group', s.id, s.school_id, jsonb_build_object('into', t.id));
end $$;

-- Owner bulk import from a school's public catalog, club directory or athletics site.
-- p_rows: [{"kind":"class","name":"Intro to Biology","code":"BIO 101"}, {"kind":"team","name":"Women's Soccer","sport":"Soccer"}]
create or replace function public.owner_import_groups(p_school uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if r->>'kind' not in ('class','club','team') or coalesce(trim(r->>'name'), '') = '' then continue; end if;
    begin
      insert into public.groups(school_id, kind, name, code, sport, description, source, verified, posting)
      values (p_school, r->>'kind', trim(r->>'name'), nullif(trim(r->>'code'), ''), nullif(trim(r->>'sport'), ''),
              coalesce(r->>'description', ''), 'catalog', true,
              case when r->>'kind' = 'team' then 'leaders' else 'members' end);
      n := n + 1;
    exception when unique_violation then null;
    end;
  end loop;
  perform public.log_action('import_groups', 'school', p_school, p_school, jsonb_build_object('count', n));
  return n;
end $$;

-- ---------- Games ----------
create or replace function public.prepare_game() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where id = new.team_id;
  if g.id is null or g.kind <> 'team' or g.merged_into is not null then raise exception 'not_a_team'; end if;
  if not public.can_manage_group(g.id) then raise exception 'not_allowed'; end if;
  if tg_op = 'UPDATE' and new.team_id <> old.team_id then raise exception 'not_allowed'; end if;
  if public.check_text(concat_ws(' ', new.opponent, new.location, new.notes)) = 'block' then raise exception 'content_blocked'; end if;
  if new.status = 'final' and (new.our_score is null or new.their_score is null) then raise exception 'final_needs_score'; end if;
  new.school_id := g.school_id;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;
create trigger games_prepare before insert or update on public.games
  for each row execute function public.prepare_game();

-- ---------- Profiles ----------
-- Class year decides who sees the graduating-class page, so students set it once;
-- after that only an ambassador or the owner can change it.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.class_year is not null and new.class_year is distinct from old.class_year
     and coalesce(current_setting('app.allow_year_change', true), '') <> 'on' then
    raise exception 'class_year_locked';
  end if;
  if new.pinned_post_id is not null and new.pinned_post_id is distinct from old.pinned_post_id
     and not exists (select 1 from public.posts where id = new.pinned_post_id and author_id = new.id and group_id is null) then
    raise exception 'bad_pinned_post';
  end if;
  if new.banner_path is distinct from old.banner_path and new.banner_path is not null
     and new.banner_path not like new.school_id::text || '/' || new.id::text || '/%' then
    raise exception 'bad_image';
  end if;
  if public.check_text(concat_ws(' ', new.display_name, new.bio, new.major, new.hometown, new.pronouns)) = 'block' then
    raise exception 'content_blocked';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

create or replace function public.mod_set_class_year(p_user uuid, p_year int) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.profiles where id = p_user;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  perform set_config('app.allow_year_change', 'on', true);
  update public.profiles set class_year = p_year where id = p_user;
  perform set_config('app.allow_year_change', 'off', true);
  perform public.log_action('set_class_year', 'profile', p_user, v_school, jsonb_build_object('year', p_year));
end $$;

-- ---------- Honors ----------
create or replace function public.prepare_honor() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.profiles;
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('app.verifying_honor', true), '') = 'on' then
    return new;
  end if;
  v := public.require_active_student();
  if tg_op = 'UPDATE' and new.user_id <> old.user_id then raise exception 'not_allowed'; end if;
  new.user_id := v.id;
  new.school_id := v.school_id;
  if new.group_id is not null and not exists (select 1 from public.groups g where g.id = new.group_id
       and g.school_id = v.school_id and g.kind in ('club','team') and g.merged_into is null) then
    raise exception 'bad_group';
  end if;
  if public.check_text(new.title) = 'block' then raise exception 'content_blocked'; end if;
  if (select count(*) from public.profile_honors where user_id = v.id) >= 30 and tg_op = 'INSERT' then
    raise exception 'too_many_honors';
  end if;
  -- Any edit by the student clears verification; it has to be confirmed again.
  new.verified_by := null;
  new.verified_at := null;
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;
create trigger honors_prepare before insert or update on public.profile_honors
  for each row execute function public.prepare_honor();

-- Team or club leaders verify honors earned with their page; ambassadors verify any honor at their school.
create or replace function public.verify_honor(p_honor uuid, p_verified boolean) returns void
language plpgsql security definer set search_path = public as $$
declare h public.profile_honors;
begin
  select * into h from public.profile_honors where id = p_honor;
  if h.id is null or h.user_id = auth.uid() then raise exception 'not_allowed'; end if;
  if not (public.can_moderate_school(h.school_id)
          or (h.group_id is not null and h.school_id = public.my_school() and public.is_group_leader(h.group_id))) then
    raise exception 'not_allowed';
  end if;
  perform set_config('app.verifying_honor', 'on', true);
  update public.profile_honors set verified_by = case when p_verified then auth.uid() end,
         verified_at = case when p_verified then now() end
   where id = p_honor;
  perform set_config('app.verifying_honor', 'off', true);
  perform public.log_action(case when p_verified then 'verify_honor' else 'unverify_honor' end, 'honor', p_honor, h.school_id);
end $$;

-- Honors waiting for me to verify (leaders: their pages; ambassadors: whole school).
create or replace function public.honors_to_verify()
returns table(id uuid, user_id uuid, display_name text, kind text, title text, year int, level text,
              group_id uuid, group_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, h.user_id, p.display_name, h.kind, h.title, h.year, h.level, h.group_id, g.name, h.created_at
  from public.profile_honors h
  join public.profiles p on p.id = h.user_id
  left join public.groups g on g.id = h.group_id
  where h.verified_at is null and h.user_id <> auth.uid() and h.school_id = public.my_school()
    and (public.is_moderator() or (h.group_id is not null and public.is_group_leader(h.group_id)))
  order by h.created_at
$$;

-- ---------- Reports and moderation now cover pages and honors ----------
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
  elsif p_target_type = 'group' then
    -- Pages need 5 reports to auto-hide, since a whole page is a bigger thing to take down.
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
  end;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  if p_target_type = 'post' then update public.posts set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'comment' then update public.comments set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'group' then update public.groups set hidden = p_hidden where id = p_target_id;
  else update public.suggestions set hidden = p_hidden where id = p_target_id; end if;
  update public.reports set status = case when p_hidden then 'actioned' else 'dismissed' end,
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.log_action(case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, v_school);
end $$;

-- Page leaders can hide posts and comments on their own page (they run it); moderators can everywhere.
create or replace function public.leader_hide_post(p_post uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post;
  if p.id is null or p.group_id is null or not public.can_manage_group(p.group_id) then raise exception 'not_allowed'; end if;
  update public.posts set hidden = p_hidden where id = p_post;
  perform public.log_action(case when p_hidden then 'leader_hide' else 'leader_unhide' end, 'post', p_post, p.school_id,
                            jsonb_build_object('group', p.group_id));
end $$;

create or replace function public.mod_report_queue()
returns table(target_type text, target_id uuid, school_id uuid, report_count bigint, reasons text[], details text[],
              last_reported timestamptz, preview text, author_id uuid, author_name text, hidden boolean, anonymous boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator() then raise exception 'not_allowed'; end if;
  return query
  with r as (
    select r.target_type, r.target_id, r.school_id, count(*) as n, array_agg(distinct r.reason) as reasons,
           array_remove(array_agg(r.details), null) as details, max(r.created_at) as last_at
    from public.reports r
    where r.status = 'open' and (public.is_owner() or r.school_id = public.my_school())
    group by r.target_type, r.target_id, r.school_id
  )
  select r.target_type, r.target_id, r.school_id, r.n, r.reasons, r.details, r.last_at,
    case r.target_type
      when 'post' then (select left(po.body, 280) from public.posts po where po.id = r.target_id)
      when 'comment' then (select left(c.body, 280) from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select left(s.title || ' - ' || s.body, 280) from public.suggestions s where s.id = r.target_id)
      when 'profile' then (select coalesce(pr.bio, '') from public.profiles pr where pr.id = r.target_id)
      when 'group' then (select left(g.name || ' - ' || g.description, 280) from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.title from public.profile_honors h where h.id = r.target_id)
    end,
    case r.target_type
      when 'post' then (select po.author_id from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.author_id from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.author_id from public.suggestions s where s.id = r.target_id)
      when 'profile' then r.target_id
      when 'group' then (select g.created_by from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.user_id from public.profile_honors h where h.id = r.target_id)
    end,
    null::text,
    case r.target_type
      when 'post' then (select po.hidden from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.hidden from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.hidden from public.suggestions s where s.id = r.target_id)
      when 'group' then (select g.hidden from public.groups g where g.id = r.target_id)
      else false
    end,
    coalesce((select s.anonymous from public.suggestions s where r.target_type = 'suggestion' and s.id = r.target_id), false)
  from r
  order by (case when 'threat' = any(r.reasons) then 0 else 1 end), r.n desc, r.last_at desc;
end $$;

-- Open leadership requests for my school (moderators).
create or replace function public.mod_leader_requests()
returns table(id uuid, group_id uuid, group_name text, group_kind text, user_id uuid, display_name text,
              title text, note text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.group_id, g.name, g.kind, r.user_id, p.display_name, r.title, r.note, r.created_at
  from public.leader_requests r
  join public.groups g on g.id = r.group_id
  join public.profiles p on p.id = r.user_id
  where r.status = 'open' and public.can_moderate_school(r.school_id)
  order by r.created_at
$$;
