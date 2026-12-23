-- Fixes from the December 2026 beta test: moderation, roles, notifications, file cleanup and speed.

-- ---------- Speed: decide who is asking once per query instead of once per row ----------
create or replace function public.my_hidden_people() returns setof uuid
language sql stable security definer set search_path = public as $$
  select case when blocker_id = auth.uid() then blocked_id else blocker_id end
    from public.blocks where blocker_id = auth.uid() or blocked_id = auth.uid()
$$;

create or replace function public.my_visible_groups() returns setof uuid
language sql stable security definer set search_path = public as $$
  select g.id from public.groups g, (select public.my_school() as school, public.is_moderator() as moderator, public.my_class_year() as year) me
   where g.school_id = me.school
     and (not g.hidden or me.moderator or g.created_by = auth.uid())
     and (g.kind <> 'year' or g.class_year = me.year or me.moderator)
$$;

-- Leaders and social media managers have the same tools, so both count as running a page.
create or replace function public.is_group_leader(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.group_id = p_group and gm.user_id = auth.uid() and gm.role in ('leader','manager')
       and (g.kind <> 'year' or g.class_year = public.my_class_year()))
$$;

create or replace function public.is_story_manager(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_group_leader(p_group)
$$;

create or replace function public.my_managed_groups() returns setof uuid
language sql stable security definer set search_path = public as $$
  select gm.group_id from public.group_members gm join public.groups g on g.id = gm.group_id
   where gm.user_id = auth.uid() and gm.role in ('leader','manager')
     and (g.kind <> 'year' or g.class_year = public.my_class_year())
$$;

-- A banned student has no school, so nothing at the school can be read or written.
create or replace function public.my_school() returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.profiles where id = auth.uid() and banned_at is null
$$;

-- Friends-only posts and stories are private to friends. Moderators see one only after someone
-- reports it or the keyword filter flags it.
alter policy posts_read on public.posts using (
  ((select public.is_owner()) or school_id = (select public.my_school()))
  and (author_id = (select auth.uid())
    or ((not hidden or (select public.is_moderator()) or group_id in (select public.my_managed_groups()))
      and author_id not in (select public.my_hidden_people())
      and (group_id is null or (select public.is_owner()) or group_id in (select public.my_visible_groups()))
      and (audience = 'campus' or author_id in (select public.my_friend_ids())
           or ((select public.is_moderator()) and (report_count > 0 or flagged))))));

alter policy comments_read on public.comments using (
  (select public.is_owner()) or (school_id = (select public.my_school())
    and (not hidden or author_id = (select auth.uid()) or (select public.is_moderator()))
    and author_id not in (select public.my_hidden_people())
    and exists (select 1 from public.posts p where p.id = comments.post_id)));

alter policy stories_read on public.stories using (
  ((select public.is_owner()) or school_id = (select public.my_school()))
  and (author_id = (select auth.uid())
    or ((expires_at > now() or (select public.is_moderator()))
      and (not hidden or (select public.is_moderator()))
      and author_id not in (select public.my_hidden_people())
      and case
        when group_id is not null then (select public.is_owner()) or group_id in (select public.my_visible_groups())
        when audience = 'campus' then true
        else author_id in (select public.my_friend_ids())
             or ((select public.is_moderator()) and (report_count > 0 or flagged))
      end)));

alter policy events_read on public.events using (
  (select public.is_owner()) or (school_id = (select public.my_school())
    and (group_id is null or group_id in (select public.my_visible_groups()))
    and (not hidden or (select public.is_moderator()))));

alter policy listings_read on public.listings using (
  (select public.is_owner()) or seller_id = (select auth.uid())
  or (school_id = (select public.my_school()) and ((select public.is_moderator())
      or (status = 'active' and expires_at > now() and not hidden and seller_id not in (select public.my_hidden_people())))));

alter policy games_read on public.games using ((select public.is_owner()) or school_id = (select public.my_school()));

alter policy profiles_read on public.profiles using (
  id = (select auth.uid()) or (select public.is_owner())
  or (school_id = (select public.my_school()) and id not in (select public.my_hidden_people())));

alter policy members_read on public.group_members using (
  (select public.is_owner()) or (school_id = (select public.my_school()) and user_id not in (select public.my_hidden_people())));

alter policy groups_read on public.groups using ((select public.is_owner()) or id in (select public.my_visible_groups()));

create index if not exists comments_author_id_idx on public.comments(author_id);
create index if not exists reports_target_idx on public.reports(target_type, target_id);
create index if not exists blocks_blocked_id_idx on public.blocks(blocked_id);
create index if not exists friendships_user_b_idx on public.friendships(user_b);
create index if not exists post_likes_user_id_idx on public.post_likes(user_id);
create index if not exists post_reposts_user_id_idx on public.post_reposts(user_id);
create index if not exists event_rsvps_user_id_idx on public.event_rsvps(user_id);
create index if not exists tickets_user_id_idx on public.tickets(user_id);
create index if not exists chat_members_user_id_idx on public.chat_members(user_id);
create index if not exists notifications_unread_idx on public.notifications(user_id) where read_at is null;
create index if not exists audit_log_created_at_idx on public.audit_log(created_at desc);
create index if not exists audit_log_target_id_idx on public.audit_log(target_id);

-- ---------- New columns ----------
alter table public.posts add column if not exists ban_hidden boolean not null default false,
  add column if not exists edited_at timestamptz;
alter table public.comments add column if not exists ban_hidden boolean not null default false;
alter table public.stories add column if not exists ban_hidden boolean not null default false;
alter table public.listings add column if not exists ban_hidden boolean not null default false;
alter table public.groups add column if not exists pinned_post_id uuid references public.posts(id) on delete set null;
alter table public.notifications add column if not exists detail text check (char_length(detail) <= 60);
alter publication supabase_realtime add table public.games;
-- A post can carry an event or a game, so students can share one with a tap.
alter table public.posts add column if not exists event_id uuid references public.events(id) on delete set null,
  add column if not exists game_id uuid references public.games(id) on delete set null;
create index if not exists posts_event_id_idx on public.posts(event_id) where event_id is not null;
create index if not exists posts_game_id_idx on public.posts(game_id) where game_id is not null;
grant insert (event_id, game_id) on public.posts to authenticated;

alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check check (reason in
  ('harassment','threat','hate','sexual','spam','scam','impersonation','staff_account','other','auto_filter'));
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('friend_request','friend_accept','reply','like','mention','message','event_reminder','page_post','score',
   'event_canceled','mod_report','mod_request','content_hidden','report_result','leader_request','join_request','game_check'));

-- ---------- Notifications with a detail ----------
-- Same rules as notify() for blocks, bans and switched-off kinds. One unread row per subject.
create or replace function public.notify_detail(p_user uuid, p_kind text, p_detail text default null, p_actor uuid default null,
  p_post uuid default null, p_event uuid default null, p_group uuid default null, p_game uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  if p_user is null or p_user = p_actor then return; end if;
  select school_id into v_school from public.profiles where id = p_user and banned_at is null;
  if v_school is null or public.has_block(p_user, p_actor) then return; end if;
  if exists (select 1 from public.notification_settings where user_id = p_user and p_kind = any(off_kinds)) then return; end if;
  update public.notifications set created_at = now(), count = count + 1, actor_id = p_actor
   where user_id = p_user and kind = p_kind and read_at is null and detail is not distinct from p_detail
     and post_id is not distinct from p_post and event_id is not distinct from p_event
     and group_id is not distinct from p_group and game_id is not distinct from p_game;
  if found then return; end if;
  insert into public.notifications(user_id, school_id, kind, detail, actor_id, post_id, event_id, group_id, game_id)
  values (p_user, v_school, p_kind, p_detail, p_actor, p_post, p_event, p_group, p_game);
end $$;

create or replace function public.has_block(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))
$$;

-- Tells a school's ambassadors and the owner that something needs them.
create or replace function public.notify_moderators(p_school uuid, p_kind text, p_detail text, p_except uuid, p_group uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select id from public.profiles where banned_at is null and id is distinct from p_except
             and (role = 'owner' or (role = 'ambassador' and school_id = p_school)) loop
    perform public.notify_detail(m.id, p_kind, p_detail, null, null, null, p_group);
  end loop;
end $$;

-- ---------- Reports ----------
create or replace function public.content_author(p_type text, p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select author_id from public.posts where id = p_id)
    when 'comment' then (select author_id from public.comments where id = p_id)
    when 'suggestion' then (select author_id from public.suggestion_authors where suggestion_id = p_id)
    when 'profile' then p_id
    when 'group' then (select created_by from public.groups where id = p_id)
    when 'honor' then (select user_id from public.profile_honors where id = p_id)
    when 'story' then (select author_id from public.stories where id = p_id)
    when 'message' then (select sender_id from public.messages where id = p_id)
    when 'listing' then (select seller_id from public.listings where id = p_id)
    when 'event' then (select created_by from public.events where id = p_id)
  end
$$;

-- Ambassadors can't decide on reports about themselves. Those wait for the owner.
create or replace function public.check_not_own_case(p_type text, p_id uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.content_author(p_type, p_id) = auth.uid() and not public.is_owner() then raise exception 'own_content'; end if;
end $$;

-- The raw rows say who reported what, so only the owner reads them. Ambassadors use the queue.
alter policy reports_mod_read on public.reports using ((select public.is_owner()));

-- Closes the open reports on one item and tells the people who sent them what happened.
create or replace function public.close_reports(p_type text, p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in update public.reports set status = p_status, resolved_by = auth.uid(), resolved_at = now()
            where target_type = p_type and target_id = p_id and status = 'open' returning reporter_id loop
    perform public.notify_detail(r.reporter_id, 'report_result', p_status);
  end loop;
end $$;

create or replace function public.report_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_moderators(new.school_id, 'mod_report', null, public.content_author(new.target_type, new.target_id));
  return null;
end $$;
drop trigger if exists reports_notify on public.reports;
create trigger reports_notify after insert on public.reports for each row execute function public.report_added();

-- Text the keyword filter flags goes to the report queue by itself. Private messages are left out:
-- nobody outside a chat reads those unless someone in it reports one.
create or replace function public.queue_flagged() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text := tg_argv[0]; j jsonb := to_jsonb(new); o jsonb; v_text text := ''; k text;
begin
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  foreach k in array string_to_array(tg_argv[1], ',') loop
    if o is null or (j -> k) is distinct from (o -> k) then v_text := v_text || ' ' || coalesce(j ->> k, ''); end if;
  end loop;
  if trim(v_text) = '' or public.check_text(v_text) is distinct from 'flag' then return null; end if;
  if exists (select 1 from public.reports where target_type = v_type and target_id = new.id and reason = 'auto_filter' and status = 'open') then return null; end if;
  insert into public.reports(school_id, reporter_id, target_type, target_id, reason) values (new.school_id, null, v_type, new.id, 'auto_filter');
  return null;
end $$;

drop trigger if exists posts_flagged on public.posts;
create trigger posts_flagged after insert or update of body, file_name on public.posts for each row execute function public.queue_flagged('post', 'body,file_name');
drop trigger if exists comments_flagged on public.comments;
create trigger comments_flagged after insert on public.comments for each row execute function public.queue_flagged('comment', 'body');
drop trigger if exists stories_flagged on public.stories;
create trigger stories_flagged after insert on public.stories for each row execute function public.queue_flagged('story', 'caption,overlays');
drop trigger if exists listings_flagged on public.listings;
create trigger listings_flagged after insert or update of title, description, pickup on public.listings for each row execute function public.queue_flagged('listing', 'title,description,pickup');
drop trigger if exists events_flagged on public.events;
create trigger events_flagged after insert or update of title, location, notes, description on public.events for each row execute function public.queue_flagged('event', 'title,location,notes,description');
drop trigger if exists groups_flagged on public.groups;
create trigger groups_flagged after insert or update of name, code, sport, description on public.groups for each row execute function public.queue_flagged('group', 'name,code,sport,description');
drop trigger if exists profiles_flagged on public.profiles;
create trigger profiles_flagged after insert or update of display_name, handle, bio, major, hometown, pronouns on public.profiles for each row execute function public.queue_flagged('profile', 'display_name,handle,bio,major,hometown,pronouns');
drop trigger if exists profile_honors_flagged on public.profile_honors;
create trigger profile_honors_flagged after insert or update of title on public.profile_honors for each row execute function public.queue_flagged('honor', 'title');

-- Anything already flagged joins the queue too.
insert into public.reports(school_id, target_type, target_id, reason)
  select school_id, 'post', id, 'auto_filter' from public.posts where flagged and not hidden
  union all select school_id, 'comment', id, 'auto_filter' from public.comments where flagged and not hidden
  union all select school_id, 'story', id, 'auto_filter' from public.stories where flagged and not hidden and expires_at > now()
  union all select school_id, 'listing', id, 'auto_filter' from public.listings where flagged and not hidden and status = 'active';

create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_count int;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_reason = 'auto_filter' then raise exception 'bad_reason'; end if;
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'profile' then (select school_id from public.profiles where id = p_target_id)
    when 'group' then (select school_id from public.groups where id = p_target_id)
    when 'honor' then (select school_id from public.profile_honors where id = p_target_id)
    when 'story' then (select school_id from public.stories where id = p_target_id)
    when 'listing' then (select school_id from public.listings where id = p_target_id)
    when 'event' then (select school_id from public.events where id = p_target_id)
    -- A message can only be reported by someone in that chat.
    when 'message' then (select m.school_id from public.messages m where m.id = p_target_id and public.is_chat_member(m.chat_id))
  end;
  if v_school is null or v_school <> public.my_school() then raise exception 'not_found'; end if;

  insert into public.reports(school_id, reporter_id, target_type, target_id, reason, details)
  values (v_school, auth.uid(), p_target_type, p_target_id, p_reason, p_details)
  on conflict (reporter_id, target_type, target_id) do nothing;

  select count(*) into v_count from public.reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open' and reason <> 'auto_filter';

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
  elsif p_target_type = 'listing' then
    update public.listings set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'event' then
    update public.events set report_count = v_count, hidden = hidden or v_count >= 5 where id = p_target_id;
  elsif p_target_type = 'message' then
    update public.messages set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  end if;
  if p_target_type = 'honor' and v_count >= 3 then
    delete from public.profile_honors where id = p_target_id and verified_at is null;
  end if;
  if p_reason = 'threat' then
    perform public.log_action('threat_reported', p_target_type, p_target_id, v_school, jsonb_build_object('details', p_details));
  end if;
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
    where r.status = 'open' and (public.is_owner()
        or (r.school_id = public.my_school() and public.content_author(r.target_type, r.target_id) is distinct from auth.uid()))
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
      when 'story' then (select 'Photo story' || coalesce(': ' || st.caption, '') from public.stories st where st.id = r.target_id)
      when 'message' then (select left(coalesce(m.body, case when m.video_path is not null then '[video]'
                             when cardinality(m.image_paths) > 0 then '[photo]' when m.file_path is not null then '[file]' else '' end), 280)
                           from public.messages m where m.id = r.target_id)
      when 'listing' then (select left(l.title || ' - ' || l.description, 280) from public.listings l where l.id = r.target_id)
      when 'event' then (select left(e.title || coalesce(' - ' || e.description, ''), 280) from public.events e where e.id = r.target_id)
    end,
    case r.target_type
      when 'post' then (select po.author_id from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.author_id from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.author_id from public.suggestions s where s.id = r.target_id)
      when 'profile' then r.target_id
      when 'group' then (select g.created_by from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.user_id from public.profile_honors h where h.id = r.target_id)
      when 'story' then (select st.author_id from public.stories st where st.id = r.target_id)
      when 'message' then (select m.sender_id from public.messages m where m.id = r.target_id)
      when 'listing' then (select l.seller_id from public.listings l where l.id = r.target_id)
      when 'event' then (select e.created_by from public.events e where e.id = r.target_id)
    end,
    null::text,
    case r.target_type
      when 'post' then (select po.hidden from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.hidden from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.hidden from public.suggestions s where s.id = r.target_id)
      when 'group' then (select g.hidden from public.groups g where g.id = r.target_id)
      when 'story' then (select st.hidden from public.stories st where st.id = r.target_id)
      when 'message' then (select m.hidden from public.messages m where m.id = r.target_id)
      when 'listing' then (select l.hidden from public.listings l where l.id = r.target_id)
      when 'event' then (select e.hidden from public.events e where e.id = r.target_id)
      else false
    end,
    coalesce((select s.anonymous from public.suggestions s where r.target_type = 'suggestion' and s.id = r.target_id), false)
  from r
  order by (case when 'threat' = any(r.reasons) then 0 else 1 end), r.n desc, r.last_at desc;
end $$;

create or replace function public.mod_dismiss_target(p_target_type text, p_target_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.reports where target_type = p_target_type and target_id = p_target_id limit 1;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  perform public.check_not_own_case(p_target_type, p_target_id);
  perform public.close_reports(p_target_type, p_target_id, 'dismissed');
  perform public.log_action('dismiss_reports', p_target_type, p_target_id, v_school);
end $$;

create or replace function public.mod_dismiss_report(p_report_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid; r public.reports;
begin
  select school_id into v_school from public.reports where id = p_report_id;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  select * into r from public.reports where id = p_report_id;
  perform public.check_not_own_case(r.target_type, r.target_id);
  update public.reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;
  perform public.log_action('dismiss_report', 'report', p_report_id, v_school);
end $$;

create or replace function public.mod_set_hidden(p_target_type text, p_target_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid; v_author uuid := public.content_author(p_target_type, p_target_id);
begin
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'group' then (select school_id from public.groups where id = p_target_id and kind <> 'year')
    when 'story' then (select school_id from public.stories where id = p_target_id)
    -- A message can only be hidden once someone in the chat reported it.
    when 'message' then (select c.school_id from public.messages m join public.chats c on c.id = m.chat_id
                         where m.id = p_target_id and exists (select 1 from public.reports x where x.target_type = 'message' and x.target_id = m.id))
    when 'listing' then (select school_id from public.listings where id = p_target_id)
    when 'event' then (select school_id from public.events where id = p_target_id)
  end;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  perform public.check_not_own_case(p_target_type, p_target_id);
  case p_target_type
    when 'post' then update public.posts set hidden = p_hidden where id = p_target_id;
    when 'comment' then update public.comments set hidden = p_hidden where id = p_target_id;
    when 'group' then update public.groups set hidden = p_hidden where id = p_target_id;
    when 'story' then update public.stories set hidden = p_hidden where id = p_target_id;
    when 'message' then update public.messages set hidden = p_hidden where id = p_target_id;
    when 'listing' then update public.listings set hidden = p_hidden where id = p_target_id;
    when 'event' then update public.events set hidden = p_hidden where id = p_target_id;
    when 'suggestion' then update public.suggestions set hidden = p_hidden where id = p_target_id;
  end case;
  perform public.close_reports(p_target_type, p_target_id, case when p_hidden then 'actioned' else 'dismissed' end);
  if p_hidden and v_author is distinct from auth.uid() then
    perform public.notify_detail(v_author, 'content_hidden', p_target_type, null, case when p_target_type = 'post' then p_target_id end);
  end if;
  perform public.log_action(case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, v_school, jsonb_build_object('author', v_author));
end $$;


-- Blank the free text on a profile, or take down an award, when it breaks the rules.
create or replace function public.mod_clear_profile(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = p_user;
  if p.id is null or p.role = 'owner' or not public.can_moderate_school(p.school_id) then raise exception 'not_allowed'; end if;
  perform public.check_not_own_case('profile', p_user);
  update public.profiles set bio = null, pronouns = null, hometown = null, major = null where id = p_user;
  perform public.close_reports('profile', p_user, 'actioned');
  perform public.notify_detail(p_user, 'content_hidden', 'profile');
  perform public.log_action('clear_profile', 'profile', p_user, p.school_id,
    jsonb_strip_nulls(jsonb_build_object('bio', p.bio, 'pronouns', p.pronouns, 'hometown', p.hometown, 'major', p.major)));
end $$;

create or replace function public.mod_remove_honor(p_honor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare h public.profile_honors;
begin
  select * into h from public.profile_honors where id = p_honor;
  if h.id is null or not public.can_moderate_school(h.school_id) then raise exception 'not_allowed'; end if;
  perform public.check_not_own_case('honor', p_honor);
  perform public.close_reports('honor', p_honor, 'actioned');
  delete from public.profile_honors where id = p_honor;
  perform public.notify_detail(h.user_id, 'content_hidden', 'honor');
  perform public.log_action('remove_honor', 'profile', h.user_id, h.school_id, jsonb_build_object('title', h.title));
end $$;

-- What a log line or report is about, in words.
create or replace function public.target_label(p_type text, p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'profile' then (select display_name from public.profiles where id = p_id)
    when 'group' then (select name from public.groups where id = p_id)
    when 'school' then (select name from public.schools where id = p_id)
    when 'event' then (select title from public.events where id = p_id)
    when 'listing' then (select title from public.listings where id = p_id)
    when 'honor' then (select title from public.profile_honors where id = p_id)
    when 'suggestion' then (select title from public.suggestions where id = p_id)
    when 'post' then (select left(coalesce(nullif(body, ''), 'Photo, video or file'), 80) from public.posts where id = p_id)
    when 'comment' then (select left(body, 80) from public.comments where id = p_id)
    when 'story' then (select left(coalesce(caption, 'Story'), 80) from public.stories where id = p_id)
  end
$$;

create or replace function public.is_hidden_now(p_type text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select hidden from public.posts where id = p_id)
    when 'comment' then (select hidden from public.comments where id = p_id)
    when 'group' then (select hidden from public.groups where id = p_id)
    when 'story' then (select hidden from public.stories where id = p_id)
    when 'message' then (select hidden from public.messages where id = p_id)
    when 'listing' then (select hidden from public.listings where id = p_id)
    when 'event' then (select hidden from public.events where id = p_id)
  end
$$;

-- The report queue with everything needed to decide: pictures, when it was posted, and the author's record.
create or replace function public.mod_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(
    jsonb_build_object('target_type', q.target_type, 'target_id', q.target_id, 'school_id', q.school_id,
      'school_name', (select name from public.schools where id = q.school_id),
      'report_count', q.report_count, 'reasons', q.reasons, 'details', q.details, 'last_reported', q.last_reported,
      'preview', q.preview, 'hidden', q.hidden, 'anonymous', q.anonymous,
      'author_id', q.author_id, 'author_name', a.display_name, 'author_handle', a.handle, 'author_role', a.role,
      'author_banned', a.banned_at is not null, 'author_muted_until', case when a.muted_until > now() then a.muted_until end,
      'author_hidden', case when q.author_id is null then 0 else
          (select count(*) from public.posts where author_id = q.author_id and hidden and id <> q.target_id)
        + (select count(*) from public.comments where author_id = q.author_id and hidden and id <> q.target_id) end,
      'author_mutes', (select count(*) from public.audit_log l where l.target_id = q.author_id and l.action = 'mute' and l.details ->> 'days' <> '0'),
      'posted_at', x.at, 'post_id', x.post_id, 'bucket', x.bucket, 'images', coalesce(x.images, '{}'))
    order by ('threat' = any(q.reasons)) desc, q.report_count desc, q.last_reported desc)
    from public.mod_report_queue() q
    left join public.profiles a on a.id = q.author_id and not q.anonymous
    left join lateral (
      select p.created_at as at, p.id as post_id, 'post-images' as bucket, p.image_paths || array_remove(array[p.video_poster_path], null) as images from public.posts p where q.target_type = 'post' and p.id = q.target_id
      union all select c.created_at, c.post_id, null, null from public.comments c where q.target_type = 'comment' and c.id = q.target_id
      union all select s.created_at, null, 'post-images', array_remove(array[case when s.media_type = 'image' then s.image_path else s.poster_path end], null) from public.stories s where q.target_type = 'story' and s.id = q.target_id
      union all select l.created_at, null, 'post-images', l.image_paths from public.listings l where q.target_type = 'listing' and l.id = q.target_id
      union all select e.created_at, null, 'post-images', array_remove(array[e.cover_path], null) from public.events e where q.target_type = 'event' and e.id = q.target_id
      union all select g.created_at, null, 'avatars', array_remove(array[g.avatar_path, g.banner_path], null) from public.groups g where q.target_type = 'group' and g.id = q.target_id
      union all select u.created_at, null, 'avatars', array_remove(array[u.avatar_path, u.banner_path], null) from public.profiles u where q.target_type = 'profile' and u.id = q.target_id
      union all select m.created_at, null, null, null from public.messages m where q.target_type = 'message' and m.id = q.target_id
    ) x on true), '[]'::jsonb);
end $$;

-- How much is waiting, for the badge on the shield.
create or replace function public.mod_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator() then return jsonb_build_object('reports', 0, 'pages', 0, 'leaders', 0, 'awards', 0); end if;
  return jsonb_build_object(
    'reports', (select count(*) from public.mod_report_queue()),
    'pages', (select count(*) from public.groups g where not g.verified and not g.hidden and g.merged_into is null and g.source = 'student' and public.can_moderate_school(g.school_id)),
    'leaders', (select count(*) from public.mod_leader_requests()),
    'awards', (select count(*) from public.honors_to_verify()));
end $$;

-- The audit log in words. The owner sees everything; ambassadors see moderation at their school.
create or replace function public.audit_entries(p_search text default null, p_before bigint default null, p_limit int default 50, p_school uuid default null)
returns table(id bigint, created_at timestamptz, action text, target_type text, target_id uuid, details jsonb, school_id uuid,
              school_name text, actor_id uuid, actor_name text, target_name text, person_name text, hidden_now boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator() then raise exception 'not_allowed'; end if;
  return query
  select * from (
    select l.id, l.created_at, l.action, l.target_type, l.target_id,
      case when public.is_owner() then l.details else '{}'::jsonb end, l.school_id, s.name, l.actor_id,
      coalesce(a.display_name, case when l.actor_id is null then 'Automatic' else 'Deleted account' end),
      public.target_label(l.target_type, l.target_id),
      (select p.display_name from public.profiles p where p.id::text = coalesce(l.details ->> 'user', l.details ->> 'author')),
      public.is_hidden_now(l.target_type, l.target_id)
    from public.audit_log l
    left join public.profiles a on a.id = l.actor_id
    left join public.schools s on s.id = l.school_id
    where (p_before is null or l.id < p_before) and (p_school is null or l.school_id = p_school)
      and (public.is_owner() or (l.school_id = public.my_school() and l.action in
        ('hide','unhide','dismiss_reports','mute','ban','unban','verify_group','unverify_group','merge_group','approve_leader','decline_leader',
         'clear_profile','remove_honor','verify_honor','unverify_honor','set_class_year')))
  ) e(id, created_at, action, target_type, target_id, details, school_id, school_name, actor_id, actor_name, target_name, person_name, hidden_now)
  where nullif(trim(p_search), '') is null
     or concat_ws(' ', e.actor_name, e.target_name, e.person_name, replace(e.action, '_', ' '), e.target_type, e.school_name, e.details::text) ilike '%' || trim(p_search) || '%'
  order by e.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- Changes the owner makes to the word filter, services and schools are logged too.
create or replace function public.log_owner_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb := case when tg_op = 'DELETE' then '{}' else to_jsonb(new) end; o jsonb := case when tg_op = 'INSERT' then '{}' else to_jsonb(old) end; r jsonb; c jsonb;
begin
  if auth.uid() is null then return null; end if;
  r := case when tg_op = 'DELETE' then o else n end;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}') into c from jsonb_each(n) e
   where tg_op = 'UPDATE' and e.value is distinct from o -> e.key and e.key not in ('updated_at', 'checked_on');
  if tg_op = 'UPDATE' and c = '{}' then return null; end if;
  perform public.log_action(lower(tg_op) || '_' || tg_argv[0], tg_argv[0],
    case tg_argv[0] when 'school' then (r ->> 'id')::uuid when 'domain' then (r ->> 'school_id')::uuid end,
    case tg_argv[0] when 'school' then (r ->> 'id')::uuid when 'domain' then (r ->> 'school_id')::uuid end,
    jsonb_build_object('name', coalesce(r ->> 'term', r ->> 'domain', r ->> 'name')) || case when tg_op = 'UPDATE' then jsonb_build_object('changed', c) else '{}' end
      || case when tg_argv[0] = 'filter_term' then jsonb_build_object('does', r ->> 'action') else '{}' end);
  return null;
end $$;

drop trigger if exists filter_terms_log on public.filter_terms;
create trigger filter_terms_log after insert or update or delete on public.filter_terms for each row execute function public.log_owner_change('filter_term');
drop trigger if exists services_log on public.services;
create trigger services_log after insert or update or delete on public.services for each row execute function public.log_owner_change('service');
drop trigger if exists schools_log on public.schools;
create trigger schools_log after insert or update or delete on public.schools for each row execute function public.log_owner_change('school');
drop trigger if exists school_domains_log on public.school_domains;
create trigger school_domains_log after insert or update or delete on public.school_domains for each row execute function public.log_owner_change('domain');

create or replace function public.owner_ban(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  if p_user = auth.uid() then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_needed'; end if;
  select email into v_email from auth.users where id = p_user;
  select school_id into v_school from public.profiles where id = p_user;
  insert into public.banned_emails(email_hash, reason, banned_by) values (public.email_hash(v_email), p_reason, auth.uid())
  on conflict (email_hash) do update set reason = excluded.reason;
  update public.profiles set banned_at = now() where id = p_user;
  update auth.users set banned_until = 'infinity' where id = p_user;
  -- Marked, so lifting the ban brings back only what the ban itself hid.
  update public.posts set hidden = true, ban_hidden = true where author_id = p_user and not hidden;
  update public.comments set hidden = true, ban_hidden = true where author_id = p_user and not hidden;
  update public.stories set hidden = true, ban_hidden = true where author_id = p_user and not hidden;
  update public.listings set hidden = true, ban_hidden = true where seller_id = p_user and not hidden;
  perform public.log_action('ban', 'profile', p_user, v_school, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.owner_unban(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  select email into v_email from auth.users where id = p_user;
  select school_id into v_school from public.profiles where id = p_user;
  delete from public.banned_emails where email_hash = public.email_hash(v_email);
  update public.profiles set banned_at = null where id = p_user;
  update auth.users set banned_until = null where id = p_user;
  update public.posts set hidden = false, ban_hidden = false where author_id = p_user and ban_hidden;
  update public.comments set hidden = false, ban_hidden = false where author_id = p_user and ban_hidden;
  update public.stories set hidden = false, ban_hidden = false where author_id = p_user and ban_hidden;
  update public.listings set hidden = false, ban_hidden = false where seller_id = p_user and ban_hidden;
  perform public.log_action('unban', 'profile', p_user, v_school);
end $$;


-- A moderator who decides on a ban-hidden item takes it over, so unbanning leaves that decision alone.
create or replace function public.keep_mod_decision() returns trigger
language plpgsql as $$
begin
  if old.ban_hidden and new.ban_hidden and new.hidden is distinct from old.hidden then new.ban_hidden := false; end if;
  return new;
end $$;

drop trigger if exists posts_keep_decision on public.posts;
create trigger posts_keep_decision before update of hidden on public.posts for each row execute function public.keep_mod_decision();
drop trigger if exists comments_keep_decision on public.comments;
create trigger comments_keep_decision before update of hidden on public.comments for each row execute function public.keep_mod_decision();
drop trigger if exists stories_keep_decision on public.stories;
create trigger stories_keep_decision before update of hidden on public.stories for each row execute function public.keep_mod_decision();
drop trigger if exists listings_keep_decision on public.listings;
create trigger listings_keep_decision before update of hidden on public.listings for each row execute function public.keep_mod_decision();

-- Lets a banned student see why.
create or replace function public.my_ban() returns table(banned_at timestamptz, reason text)
language sql stable security definer set search_path = public, auth as $$
  select p.banned_at, (select b.reason from public.banned_emails b join auth.users u on public.email_hash(u.email) = b.email_hash where u.id = p.id)
    from public.profiles p where p.id = auth.uid() and p.banned_at is not null
$$;

-- ---------- Pages: leaders, managers, handover, rosters ----------
create or replace function public.other_leaders(p_group uuid, p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.group_members where group_id = p_group and user_id <> p_user and role in ('leader','manager')
$$;

create or replace function public.set_member(p_group uuid, p_user uuid, p_role text, p_title text default null)
returns void language plpgsql security definer set search_path = public as $$
declare g public.groups; t public.profiles;
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  select * into g from public.groups where id = p_group;
  -- Nobody leaves a page with no one running it by accident. "Hand over" does both steps at once.
  if p_role in ('member','remove') and p_user = auth.uid() and public.is_group_leader(p_group) and public.other_leaders(p_group, p_user) = 0 then
    raise exception 'last_leader';
  end if;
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


create or replace function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_group_leader(p_group) and public.other_leaders(p_group, auth.uid()) = 0
     and exists (select 1 from public.group_members where group_id = p_group and user_id <> auth.uid()) then
    raise exception 'last_leader';
  end if;
  delete from public.group_members where group_id = p_group and user_id = auth.uid();
end $$;

-- Hands a page to its next leader: they take over the role and title, and the old leader becomes a member.
create or replace function public.hand_over_page(p_group uuid, p_to uuid, p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
declare g public.groups; me public.group_members; t public.profiles; v_title text;
begin
  perform public.require_active_student();
  select * into g from public.groups where id = p_group and merged_into is null;
  if g.id is null or not public.is_group_leader(p_group) or p_to = auth.uid() then raise exception 'not_allowed'; end if;
  select * into me from public.group_members where group_id = p_group and user_id = auth.uid();
  select * into t from public.profiles where id = p_to and banned_at is null;
  if t.id is null or t.school_id <> g.school_id then raise exception 'not_found'; end if;
  if g.kind = 'year' then
    if t.class_year is distinct from g.class_year then raise exception 'not_in_class'; end if;
  elsif not exists (select 1 from public.group_members where group_id = p_group and user_id = p_to) then
    raise exception 'not_a_member';
  end if;
  v_title := coalesce(nullif(trim(p_title), ''), me.title);
  if public.check_text(v_title) = 'block' then raise exception 'content_blocked'; end if;
  insert into public.group_members(group_id, user_id, school_id, role, title) values (p_group, p_to, g.school_id, 'leader', v_title)
  on conflict (group_id, user_id) do update set role = 'leader', title = excluded.title;
  if g.kind = 'year' then
    delete from public.group_members where group_id = p_group and user_id = auth.uid();
  else
    update public.group_members set role = 'member', title = null, story_manager = false where group_id = p_group and user_id = auth.uid();
  end if;
  perform public.notify_detail(p_to, 'leader_request', 'handed_over', auth.uid(), null, null, p_group);
  perform public.log_action('hand_over_page', 'group', p_group, g.school_id, jsonb_build_object('user', p_to));
end $$;

-- Class pages can change their description and pictures. Their name and posting rule stay fixed.
create or replace function public.update_group(p_group uuid, p_name text, p_description text, p_posting text,
  p_avatar_path text default null, p_banner_path text default null, p_sport text default null)
returns void language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where id = p_group;
  if g.id is null or not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  if p_posting not in ('members','leaders') then raise exception 'bad_posting'; end if;
  if public.check_text(concat_ws(' ', p_name, p_description, p_sport)) = 'block' then raise exception 'content_blocked'; end if;
  -- Image paths must be files the caller uploaded at this school.
  if p_avatar_path is not null and p_avatar_path not like g.school_id::text || '/' || auth.uid()::text || '/%'
     and p_avatar_path is distinct from g.avatar_path then raise exception 'bad_image'; end if;
  if p_banner_path is not null and p_banner_path not like g.school_id::text || '/' || auth.uid()::text || '/%'
     and p_banner_path is distinct from g.banner_path then raise exception 'bad_image'; end if;
  update public.groups set name = case when kind = 'year' then name else trim(p_name) end, description = coalesce(trim(p_description), ''), posting = case when kind = 'year' then posting else p_posting end,
         avatar_path = p_avatar_path, banner_path = p_banner_path,
         sport = case when kind = 'team' then nullif(trim(p_sport), '') else sport end
   where id = p_group;
  perform public.log_action('update_group', 'group', p_group, g.school_id);
end $$;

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
    role = case when 'leader' in (group_members.role, excluded.role) then 'leader' when 'manager' in (group_members.role, excluded.role) then 'manager' else 'member' end,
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


-- Joining a team asks its captain first, so nobody can put themselves on a roster.
create table if not exists public.join_requests (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists join_requests_user_id_idx on public.join_requests(user_id);
alter table public.join_requests enable row level security;
revoke all on public.join_requests from anon, authenticated;
grant select, delete on public.join_requests to authenticated;
drop policy if exists join_requests_read on public.join_requests;
create policy join_requests_read on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.can_manage_group(group_id));
drop policy if exists join_requests_cancel on public.join_requests;
create policy join_requests_cancel on public.join_requests for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.join_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles; g public.groups; l record; n int := 0;
begin
  v := public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.school_id <> v.school_id or g.kind = 'year' or g.merged_into is not null or g.hidden then
    raise exception 'not_found';
  end if;
  if g.kind = 'team' then
    if public.is_group_member(g.id) then return; end if;
    insert into public.join_requests(group_id, user_id, school_id) values (g.id, v.id, v.school_id) on conflict do nothing;
    if not found then return; end if;
    for l in select user_id from public.group_members where group_id = g.id and role in ('leader','manager') loop
      perform public.notify_detail(l.user_id, 'join_request', 'asked', v.id, null, null, g.id);
      n := n + 1;
    end loop;
    if n = 0 then perform public.notify_moderators(g.school_id, 'join_request', 'asked', v.id, g.id); end if;
    return;
  end if;
  insert into public.group_members(group_id, user_id, school_id) values (p_group, v.id, v.school_id)
  on conflict do nothing;
end $$;


create or replace function public.respond_join_request(p_group uuid, p_user uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  delete from public.join_requests where group_id = p_group and user_id = p_user returning school_id into v_school;
  if v_school is null then raise exception 'not_found'; end if;
  if p_approve then
    insert into public.group_members(group_id, user_id, school_id) values (p_group, p_user, v_school) on conflict do nothing;
  end if;
  perform public.notify_detail(p_user, 'join_request', case when p_approve then 'approved' else 'declined' end, null, null, null, p_group);
end $$;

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
  if g.kind not in ('year','team') then
    insert into public.group_members(group_id, user_id, school_id) values (p_group, v.id, v.school_id) on conflict do nothing;
  end if;
  insert into public.leader_requests(group_id, user_id, school_id, title, note)
  values (p_group, v.id, v.school_id,
          coalesce(nullif(trim(p_title), ''), case when g.kind = 'year' then 'Class President' end),
          nullif(trim(p_note), ''))
  on conflict (group_id, user_id) do update set status = 'open', title = excluded.title, note = excluded.note,
    created_at = now(), resolved_by = null;
  perform public.notify_moderators(v.school_id, 'mod_request', 'leader', v.id, p_group);
end $$;

create or replace function public.mod_resolve_leader_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.leader_requests;
begin
  select * into r from public.leader_requests where id = p_request;
  if r.id is null or r.status <> 'open' or not public.can_moderate_school(r.school_id) then raise exception 'not_allowed'; end if;
  update public.leader_requests set status = case when p_approve then 'approved' else 'declined' end,
         resolved_by = auth.uid() where id = p_request;
  if p_approve then
    insert into public.group_members(group_id, user_id, school_id, role, title)
    values (r.group_id, r.user_id, r.school_id, 'leader', r.title)
    on conflict (group_id, user_id) do update set role = 'leader', title = coalesce(excluded.title, group_members.title);
  end if;
  perform public.notify_detail(r.user_id, 'leader_request', case when p_approve then 'approved' else 'declined' end, null, null, null, r.group_id);
  perform public.log_action(case when p_approve then 'approve_leader' else 'decline_leader' end,
                            'group', r.group_id, r.school_id, jsonb_build_object('user', r.user_id));
end $$;


create or replace function public.notify_new_page() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'student' and new.kind <> 'year' then
    perform public.notify_moderators(new.school_id, 'mod_request', 'page', new.created_by, new.id);
  end if;
  return null;
end $$;
drop trigger if exists groups_notify_new on public.groups;
create trigger groups_notify_new after insert on public.groups for each row execute function public.notify_new_page();

-- One announcement can stay at the top of a page.
create or replace function public.pin_group_post(p_group uuid, p_post uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_group(p_group) then raise exception 'not_allowed'; end if;
  if p_post is not null and not exists (select 1 from public.posts where id = p_post and group_id = p_group) then raise exception 'not_found'; end if;
  update public.groups set pinned_post_id = p_post where id = p_group;
end $$;

create or replace function public.edit_post(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.posts; v_verdict text;
begin
  perform public.require_active_student();
  select * into p from public.posts where id = p_post and author_id = auth.uid();
  if p.id is null then raise exception 'not_found'; end if;
  if p.hidden or p.report_count > 0 then raise exception 'under_review'; end if;
  v_verdict := public.check_text(p_body);
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  update public.posts set body = trim(coalesce(p_body, '')), edited_at = now(), flagged = coalesce(v_verdict = 'flag', false)
   where id = p_post and body is distinct from trim(coalesce(p_body, ''));
end $$;

-- ---------- Announcements, events and games ----------
create or replace function public.notify_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  perform public.notify_mentions(new.body, new.id, new.author_id, new.school_id, new.audience = 'friends');
  if new.group_id is not null and new.kind = 'announcement' then
    for f in select user_id from public.group_follows where group_id = new.group_id
             union select user_id from public.group_members where group_id = new.group_id
             union select p.id from public.profiles p join public.groups g on g.id = new.group_id
              where g.kind = 'year' and p.school_id = g.school_id and p.class_year = g.class_year
             limit 5000 loop
      perform public.notify(f.user_id, 'page_post', new.author_id, new.id, null, null, new.group_id);
    end loop;
  end if;
  return null;
end $$;


create or replace function public.notify_event_canceled() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.canceled and not old.canceled and coalesce(new.ends_at, new.starts_at) > now() then
    for r in select user_id from public.event_rsvps where event_id = new.id loop
      perform public.notify_detail(r.user_id, 'event_canceled', null, new.updated_by, null, new.id, new.group_id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists events_notify_canceled on public.events;
create trigger events_notify_canceled after update of canceled on public.events for each row execute function public.notify_event_canceled();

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
  if new.status = 'live' and new.starts_at > now() + interval '30 minutes' or new.status = 'final' and new.starts_at > now() then
    raise exception 'game_not_started';
  end if;
  new.school_id := g.school_id;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;


-- A live game nobody has touched for two hours: ask the team's leaders whether it's over.
create or replace function public.check_stale_games() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select g.id, g.team_id, m.user_id from public.games g
             join public.group_members m on m.group_id = g.team_id and m.role in ('leader','manager')
            where g.status = 'live' and g.updated_at < now() - interval '2 hours'
              and not exists (select 1 from public.notifications n where n.user_id = m.user_id and n.game_id = g.id and n.kind = 'game_check') loop
    perform public.notify_detail(r.user_id, 'game_check', null, null, null, null, r.team_id, r.id);
  end loop;
end $$;
select cron.schedule('stale-games', '*/15 * * * *', $$select public.check_stale_games()$$);

-- ---------- Feeds and people ----------
create or replace function public.timeline(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns table(post_id uuid, reposted_by uuid, sort_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with friends as (select public.my_friend_ids() as id),
  pages as (
    select group_id from public.group_follows where user_id = auth.uid()
    union
    select gm.group_id from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.user_id = auth.uid() and g.kind in ('team','club','class')
  ),
  items as (
    select p.id as post_id, null::uuid as reposted_by, p.created_at as sort_at
      from public.posts p left join public.groups g on g.id = p.group_id
     where p_scope = 'campus' and p.audience = 'campus' and (p.group_id is null or g.kind in ('team','club'))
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


-- People a student probably knows: classmates in the same year, on the same pages, or friends of friends.
create or replace function public.suggest_people(p_limit int default 30)
returns table(id uuid, display_name text, handle text, avatar_path text, class_year int, major text, reason text)
language sql stable security definer set search_path = public as $$
  with me as (select * from public.profiles where id = auth.uid() and banned_at is null),
  friends as (select f as id from public.my_friend_ids() f),
  scored as (
    select p.id, p.display_name, p.handle, p.avatar_path, p.class_year, p.major,
      (select count(*) from public.friendships f where (f.user_a = p.id and f.user_b in (select friends.id from friends))
                                                   or (f.user_b = p.id and f.user_a in (select friends.id from friends))) as mutual,
      (select min(g.name) from public.group_members a join public.group_members b on b.group_id = a.group_id and b.user_id = p.id
         join public.groups g on g.id = a.group_id where a.user_id = me.id and not g.hidden) as shared,
      p.class_year is not distinct from me.class_year and me.class_year is not null as same_year
    from public.profiles p, me
    where p.school_id = me.school_id and p.id <> me.id and p.onboarded and p.banned_at is null
      and p.id not in (select friends.id from friends)
      and p.id not in (select public.my_hidden_people())
      and not exists (select 1 from public.friend_requests r where (r.from_id = me.id and r.to_id = p.id) or (r.from_id = p.id and r.to_id = me.id))
  )
  select s.id, s.display_name, s.handle, s.avatar_path, s.class_year, s.major,
    case when s.mutual > 0 then s.mutual || case when s.mutual = 1 then ' mutual friend' else ' mutual friends' end
         when s.shared is not null then 'Also in ' || s.shared
         when s.same_year then 'Class of ' || s.class_year
         else 'At your school' end
  from scored s
  order by s.mutual desc, (s.shared is not null) desc, s.same_year desc, s.display_name
  limit least(greatest(coalesce(p_limit, 30), 1), 50)
$$;

-- ---------- Story views and likes ----------
create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  liked boolean not null default false,
  primary key (story_id, user_id)
);
create index if not exists story_views_user_id_idx on public.story_views(user_id);
alter table public.story_views enable row level security;
revoke all on public.story_views from anon, authenticated;
grant select on public.story_views to authenticated;
drop policy if exists story_views_own on public.story_views;
create policy story_views_own on public.story_views for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.can_open_story(p_story uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stories s where s.id = p_story and s.expires_at > now() and not s.hidden
    and s.school_id = public.my_school() and not public.is_blocked_with(s.author_id)
    and case when s.group_id is not null then public.can_see_group(s.group_id) else public.can_see_audience(s.author_id, s.audience) end)
$$;

-- Records that a student opened a story, and their like when p_liked is given.
create or replace function public.view_story(p_story uuid, p_liked boolean default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_open_story(p_story) or exists (select 1 from public.stories where id = p_story and author_id = auth.uid()) then return; end if;
  insert into public.story_views(story_id, user_id, liked) values (p_story, auth.uid(), coalesce(p_liked, false))
  on conflict (story_id, user_id) do update set liked = coalesce(p_liked, story_views.liked);
end $$;

-- Only the person who posted a story, or the people running its page, can see who watched.
create or replace function public.story_viewers(p_story uuid)
returns table(user_id uuid, display_name text, handle text, avatar_path text, liked boolean, viewed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.stories s where s.id = p_story and (s.author_id = auth.uid() or (s.group_id is not null and public.is_group_leader(s.group_id)))) then
    raise exception 'not_allowed';
  end if;
  return query select v.user_id, p.display_name, p.handle, p.avatar_path, v.liked, v.viewed_at
    from public.story_views v join public.profiles p on p.id = v.user_id
   where v.story_id = p_story and not public.is_blocked_with(v.user_id)
   order by v.liked desc, v.viewed_at desc limit 500;
end $$;

-- ---------- Deleted photos, videos and files ----------
-- When a post, message, story, listing, event or picture goes away, its files are listed here and the
-- purge-files function erases them from storage within a few minutes.
create table if not exists public.storage_trash (
  path text primary key check (char_length(path) <= 400),
  chat boolean not null default false,
  added_at timestamptz not null default now()
);
alter table public.storage_trash enable row level security;
revoke all on public.storage_trash from anon, authenticated;

create or replace function public.trash_files() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb := to_jsonb(old); n jsonb := case when tg_op = 'DELETE' then '{}' else to_jsonb(new) end;
  keep text[]; gone text[]; k text; p text;
  owner_id text := coalesce(o ->> 'author_id', o ->> 'sender_id', o ->> 'seller_id', case when tg_table_name = 'profiles' then o ->> 'id' end);
begin
  gone := array(select jsonb_array_elements_text(case when jsonb_typeof(o -> 'image_paths') = 'array' then o -> 'image_paths' else '[]' end));
  keep := array(select jsonb_array_elements_text(case when jsonb_typeof(n -> 'image_paths') = 'array' then n -> 'image_paths' else '[]' end));
  foreach k in array array['video_path','video_poster_path','file_path','image_path','poster_path','cover_path','avatar_path','banner_path'] loop
    gone := gone || (o ->> k); keep := keep || (n ->> k);
  end loop;
  foreach p in array gone loop
    if p is null or p = any(array_remove(keep, null)) then continue; end if;
    -- Only ever a file the item's own author uploaded.
    if owner_id is not null and split_part(p, '/', 2) <> owner_id then continue; end if;
    insert into public.storage_trash(path, chat) values (p, tg_table_name = 'messages') on conflict do nothing;
  end loop;
  return null;
end $$;

drop trigger if exists posts_trash on public.posts;
create trigger posts_trash after delete on public.posts for each row execute function public.trash_files();
drop trigger if exists messages_trash on public.messages;
create trigger messages_trash after delete or update of image_paths, video_path, video_poster_path, file_path on public.messages for each row execute function public.trash_files();
drop trigger if exists stories_trash on public.stories;
create trigger stories_trash after delete on public.stories for each row execute function public.trash_files();
drop trigger if exists listings_trash on public.listings;
create trigger listings_trash after delete or update of image_paths on public.listings for each row execute function public.trash_files();
drop trigger if exists events_trash on public.events;
create trigger events_trash after delete or update of cover_path on public.events for each row execute function public.trash_files();
drop trigger if exists groups_trash on public.groups;
create trigger groups_trash after delete or update of avatar_path, banner_path on public.groups for each row execute function public.trash_files();
drop trigger if exists profiles_trash on public.profiles;
create trigger profiles_trash after delete or update of avatar_path, banner_path on public.profiles for each row execute function public.trash_files();

create or replace function public.dispatch_purge() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.storage_trash) then return; end if;
  select replace(value, 'send-push', 'purge-files') into v_url from public.app_config where key = 'push_function_url';
  select value into v_secret from public.app_config where key = 'push_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret), timeout_milliseconds := 20000);
end $$;
select cron.schedule('purge-files', '*/5 * * * *', $$select public.dispatch_purge()$$);

-- ---------- Owner tools ----------
create or replace function public.owner_search_users(p_school uuid default null, p_query text default null, p_filter text default 'all', p_offset int default 0, p_limit int default 25)
returns table(id uuid, display_name text, handle text, email text, role text, class_year int, school_id uuid, school_name text,
              banned_at timestamptz, muted_until timestamptz, created_at timestamptz, last_active timestamptz, total bigint)
language plpgsql stable security definer set search_path = public, auth as $$
declare q text := '%' || replace(replace(trim(coalesce(p_query, '')), '%', ''), '_', '\_') || '%';
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  return query
  select p.id, p.display_name, p.handle, u.email::text, p.role, p.class_year, p.school_id, s.name, p.banned_at, p.muted_until, p.created_at,
         u.last_sign_in_at, count(*) over ()
    from public.profiles p join auth.users u on u.id = p.id left join public.schools s on s.id = p.school_id
   where (p_school is null or p.school_id = p_school)
     and (p.display_name ilike q or p.handle ilike q or u.email ilike q)
     and case p_filter when 'ambassador' then p.role = 'ambassador' when 'banned' then p.banned_at is not null
              when 'muted' then p.muted_until > now() when 'not_set_up' then not p.onboarded else true end
   order by p.created_at desc, p.id
   offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 25), 1), 100);
end $$;

create or replace function public.owner_overview() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status,
      'users', (select count(*) from public.profiles p where p.school_id = s.id),
      'new_users', (select count(*) from public.profiles p where p.school_id = s.id and p.created_at > now() - interval '7 days'),
      'active_users', (select count(*) from public.profiles p join auth.users u on u.id = p.id where p.school_id = s.id and u.last_sign_in_at > now() - interval '7 days'),
      'ambassadors', (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'ambassador' and p.banned_at is null),
      'posts', (select count(*) from public.posts p where p.school_id = s.id and p.created_at > now() - interval '7 days'),
      'open_reports', (select count(distinct (r.target_type, r.target_id)) from public.reports r where r.school_id = s.id and r.status = 'open'),
      'oldest_report', (select min(r.created_at) from public.reports r where r.school_id = s.id and r.status = 'open'),
      'pages_waiting', (select count(*) from public.groups g where g.school_id = s.id and not g.verified and not g.hidden and g.merged_into is null and g.source = 'student'),
      'leaders_waiting', (select count(*) from public.leader_requests l where l.school_id = s.id and l.status = 'open')) order by s.created_at), '[]')
    from public.schools s);
end $$;

-- ---------- Who can call what ----------

revoke execute on function
  public.notify_detail(uuid,text,text,uuid,uuid,uuid,uuid,uuid),
  public.has_block(uuid,uuid),
  public.notify_moderators(uuid,text,text,uuid,uuid),
  public.content_author(text,uuid),
  public.check_not_own_case(text,uuid),
  public.close_reports(text,uuid,text),
  public.report_added(),
  public.queue_flagged(),
  public.target_label(text,uuid),
  public.is_hidden_now(text,uuid),
  public.log_owner_change(),
  public.keep_mod_decision(),
  public.other_leaders(uuid,uuid),
  public.notify_new_page(),
  public.notify_event_canceled(),
  public.check_stale_games(),
  public.can_open_story(uuid),
  public.trash_files(),
  public.dispatch_purge()
  from public, anon, authenticated;
revoke execute on function
  public.my_hidden_people(),
  public.my_visible_groups(),
  public.my_managed_groups(),
  public.mod_clear_profile(uuid),
  public.mod_remove_honor(uuid),
  public.mod_queue(),
  public.mod_counts(),
  public.audit_entries(text,bigint,int,uuid),
  public.my_ban(),
  public.hand_over_page(uuid,uuid,text),
  public.respond_join_request(uuid,uuid,boolean),
  public.pin_group_post(uuid,uuid),
  public.edit_post(uuid,text),
  public.suggest_people(int),
  public.view_story(uuid,boolean),
  public.story_viewers(uuid),
  public.owner_search_users(uuid,text,text,int,int),
  public.owner_overview()
  from public, anon;
grant execute on function
  public.my_hidden_people(),
  public.my_visible_groups(),
  public.my_managed_groups(),
  public.mod_clear_profile(uuid),
  public.mod_remove_honor(uuid),
  public.mod_queue(),
  public.mod_counts(),
  public.audit_entries(text,bigint,int,uuid),
  public.my_ban(),
  public.hand_over_page(uuid,uuid,text),
  public.respond_join_request(uuid,uuid,boolean),
  public.pin_group_post(uuid,uuid),
  public.edit_post(uuid,text),
  public.suggest_people(int),
  public.view_story(uuid,boolean),
  public.story_viewers(uuid),
  public.owner_search_users(uuid,text,text,int,int),
  public.owner_overview()
  to authenticated;
