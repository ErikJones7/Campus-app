-- Phase 3: marketplace listings, campus events with RSVPs, and free QR tickets.
-- Payment hooks (boosts, transaction fees, ticket prices) exist as columns students cannot write;
-- they stay unused until Phase 6.

-- ---------- Marketplace ----------
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  category text not null check (category in ('textbooks','furniture','tickets','electronics','clothing','housing','other')),
  price_cents int check (price_cents is null or price_cents between 0 and 10000000),
  condition text check (condition in ('new','like_new','good','fair')),
  pickup text check (char_length(pickup) <= 80),
  class_group_id uuid references public.groups(id) on delete set null,
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 8),
  status text not null default 'active' check (status in ('active','sold','removed')),
  expires_at timestamptz not null default now() + interval '30 days',
  boosted_until timestamptz,
  flagged boolean not null default false,
  hidden boolean not null default false,
  report_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.listings(school_id, status, created_at desc);
create index on public.listings(seller_id);
alter table public.listings enable row level security;

create policy listings_read on public.listings for select to authenticated using (
  public.is_owner()
  or seller_id = auth.uid()
  or (school_id = public.my_school() and public.is_moderator())
  or (school_id = public.my_school() and status = 'active' and expires_at > now() and not hidden
      and not public.is_blocked_with(seller_id)));
create policy listings_insert on public.listings for insert to authenticated with check (seller_id = auth.uid());
create policy listings_update on public.listings for update to authenticated
  using (seller_id = auth.uid()) with check (seller_id = auth.uid());
create policy listings_delete on public.listings for delete to authenticated using (seller_id = auth.uid());

grant select, delete on public.listings to authenticated;
grant insert (seller_id, title, description, category, price_cents, condition, pickup, class_group_id, image_paths) on public.listings to authenticated;
grant update (title, description, category, price_cents, condition, pickup, class_group_id, image_paths, status) on public.listings to authenticated;

create or replace function public.prepare_listing() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.profiles; v_prefix text; p text; v_verdict text;
begin
  v := public.require_active_student();
  if tg_op = 'INSERT' then
    if (select count(*) from public.listings where seller_id = v.id and created_at > now() - interval '1 day') >= 15 then
      raise exception 'too_many_listings_today';
    end if;
    new.seller_id := v.id;
    new.school_id := v.school_id;
    new.created_at := now();
    new.expires_at := now() + interval '30 days';
    new.status := 'active';
    new.hidden := false; new.report_count := 0; new.boosted_until := null;
  else
    if new.seller_id <> old.seller_id or new.school_id <> old.school_id then raise exception 'not_allowed'; end if;
    if old.status = 'removed' then raise exception 'not_found'; end if;
  end if;
  new.updated_at := now();
  new.title := trim(new.title);
  if new.category <> 'textbooks' then new.class_group_id := null; end if;
  if new.class_group_id is not null and not exists (
      select 1 from public.groups g where g.id = new.class_group_id and g.kind = 'class' and g.school_id = v.school_id) then
    new.class_group_id := null;
  end if;
  v_prefix := '^' || v.school_id::text || '/' || v.id::text || '/[A-Za-z0-9._-]+$';
  foreach p in array coalesce(new.image_paths, '{}') loop
    if p !~ v_prefix then raise exception 'bad_media_path'; end if;
  end loop;
  v_verdict := public.check_text(concat_ws(' ', new.title, new.description, new.pickup));
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.flagged := coalesce(v_verdict = 'flag', false);
  return new;
end $$;
create trigger listings_prepare before insert or update on public.listings for each row execute function public.prepare_listing();

create or replace function public.renew_listing(p_listing uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_active_student();
  update public.listings set expires_at = now() + interval '30 days', status = 'active'
  where id = p_listing and seller_id = auth.uid() and status <> 'removed';
  if not found then raise exception 'not_found'; end if;
end $$;

-- ---------- Events: any club, team or class page, plus campus-wide events from ambassadors ----------
alter table public.events alter column group_id drop not null;
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('event','meeting','match','dance','game','social'));
alter table public.events
  add column if not exists description text check (char_length(description) <= 1000),
  add column if not exists cover_path text,
  add column if not exists capacity int check (capacity is null or capacity between 1 and 20000),
  add column if not exists ticketed boolean not null default false,
  add column if not exists price_cents int check (price_cents is null),
  add column if not exists going_count int not null default 0,
  add column if not exists interested_count int not null default 0,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists hidden boolean not null default false,
  add column if not exists report_count int not null default 0;

-- Class presidents (leaders of a year page) can run their class's events too.
create or replace function public.can_manage_group_event(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_manage_group(p_group)
      or exists (select 1 from public.groups g where g.id = p_group and g.kind = 'year' and public.is_group_leader(g.id))
$$;
create or replace function public.can_manage_event(p_group uuid, p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_group is null then public.can_moderate_school(p_school) else public.can_manage_group_event(p_group) end
$$;

drop policy if exists events_read on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;
create policy events_read on public.events for select to authenticated using (
  public.is_owner()
  or (school_id = public.my_school() and (group_id is null or public.can_see_group(group_id))
      and (not hidden or public.is_moderator())));
create policy events_insert on public.events for insert to authenticated with check (public.can_manage_event(group_id, public.my_school()));
create policy events_update on public.events for update to authenticated
  using (public.can_manage_event(group_id, school_id)) with check (public.can_manage_event(group_id, school_id));
create policy events_delete on public.events for delete to authenticated using (public.can_manage_event(group_id, school_id));

revoke insert, update on public.events from authenticated;
grant insert (group_id, kind, title, starts_at, ends_at, location, notes, description, cover_path, capacity, ticketed) on public.events to authenticated;
grant update (kind, title, starts_at, ends_at, location, notes, description, cover_path, capacity, ticketed, canceled) on public.events to authenticated;

create or replace function public.prepare_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.groups; v_school uuid;
begin
  if tg_op = 'UPDATE' and new.group_id is distinct from old.group_id then raise exception 'not_allowed'; end if;
  if new.group_id is null then
    v_school := case when tg_op = 'INSERT' then public.my_school() else old.school_id end;
    if not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  else
    select * into g from public.groups where id = new.group_id;
    if g.id is null or g.kind not in ('club','team','year') or g.merged_into is not null then raise exception 'not_allowed'; end if;
    if not public.can_manage_group_event(g.id) then raise exception 'not_allowed'; end if;
    v_school := g.school_id;
  end if;
  if public.check_text(concat_ws(' ', new.title, new.location, new.notes, new.description)) = 'block' then raise exception 'content_blocked'; end if;
  if new.cover_path is not null and new.cover_path !~ ('^' || v_school::text || '/' || auth.uid()::text || '/[A-Za-z0-9._-]+$')
     and (tg_op = 'INSERT' or new.cover_path is distinct from old.cover_path) then
    raise exception 'bad_media_path';
  end if;
  new.school_id := v_school;
  new.updated_by := auth.uid();
  new.updated_at := now();
  new.price_cents := null;
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid();
    new.going_count := 0; new.interested_count := 0; new.hidden := false; new.report_count := 0;
  end if;
  return new;
end $$;

-- ---------- RSVPs and tickets ----------
create table public.event_rsvps (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  status text not null check (status in ('going','interested')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index on public.event_rsvps(user_id);
alter table public.event_rsvps enable row level security;
create policy rsvps_read on public.event_rsvps for select to authenticated using (
  user_id = auth.uid()
  or (school_id = public.my_school() and not public.is_blocked_with(user_id)
      and exists (select 1 from public.events e where e.id = event_id)));
grant select on public.event_rsvps to authenticated;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  code text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  status text not null default 'valid' check (status in ('valid','used','canceled')),
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
alter table public.tickets enable row level security;
create policy tickets_read_own on public.tickets for select to authenticated using (user_id = auth.uid());
grant select on public.tickets to authenticated;

create or replace function public.rsvp_event(p_event uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.profiles; e public.events; v_old text; v_ticket public.tickets;
begin
  v := public.require_active_student();
  select * into e from public.events where id = p_event for update;
  if e.id is null or e.school_id <> v.school_id or e.hidden or (e.group_id is not null and not public.can_see_group(e.group_id)) then
    raise exception 'not_found';
  end if;
  if p_status is not null and p_status not in ('going','interested') then raise exception 'bad_status'; end if;
  if p_status is not null and (e.canceled or coalesce(e.ends_at, e.starts_at + interval '3 hours') < now()) then raise exception 'event_over'; end if;
  select status into v_old from public.event_rsvps where event_id = e.id and user_id = v.id;
  if p_status = 'going' and v_old is distinct from 'going' and e.capacity is not null and e.going_count >= e.capacity then
    raise exception 'event_full';
  end if;

  if p_status is null then
    delete from public.event_rsvps where event_id = e.id and user_id = v.id;
  else
    insert into public.event_rsvps(event_id, user_id, school_id, status) values (e.id, v.id, e.school_id, p_status)
    on conflict (event_id, user_id) do update set status = p_status;
  end if;
  update public.events set
    going_count = (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'going'),
    interested_count = (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'interested')
  where id = e.id;

  if p_status = 'going' and e.ticketed then
    insert into public.tickets(event_id, user_id, school_id) values (e.id, v.id, e.school_id)
    on conflict (event_id, user_id) do update set status = case when tickets.status = 'canceled' then 'valid' else tickets.status end
    returning * into v_ticket;
  elsif v_old = 'going' then
    update public.tickets set status = 'canceled' where event_id = e.id and user_id = v.id and status = 'valid';
  end if;
  return jsonb_build_object('status', p_status, 'ticket_code', v_ticket.code);
end $$;

-- Door check-in: an organizer scans a ticket's QR code.
create or replace function public.check_in_ticket(p_event uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.events; t public.tickets; p public.profiles;
begin
  perform public.require_active_student();
  select * into e from public.events where id = p_event;
  if e.id is null or not public.can_manage_event(e.group_id, e.school_id) then raise exception 'not_allowed'; end if;
  select * into t from public.tickets where code = lower(trim(p_code)) for update;
  if t.id is null or t.event_id <> e.id then return jsonb_build_object('result', 'not_found'); end if;
  select * into p from public.profiles where id = t.user_id;
  if t.status = 'canceled' then return jsonb_build_object('result', 'canceled', 'name', p.display_name); end if;
  if t.status = 'used' then
    return jsonb_build_object('result', 'already_used', 'name', p.display_name, 'at', t.checked_in_at);
  end if;
  update public.tickets set status = 'used', checked_in_at = now(), checked_in_by = auth.uid() where id = t.id;
  return jsonb_build_object('result', 'ok', 'name', p.display_name, 'class_year', p.class_year, 'avatar_path', p.avatar_path);
end $$;

create or replace function public.event_checkin_stats(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or not public.can_manage_event(e.group_id, e.school_id) then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'tickets', (select count(*) from public.tickets where event_id = e.id and status <> 'canceled'),
    'checked_in', (select count(*) from public.tickets where event_id = e.id and status = 'used'));
end $$;

-- ---------- Reporting covers listings, messages and events ----------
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

revoke execute on function public.prepare_listing() from public, anon, authenticated;
revoke execute on function public.renew_listing(uuid), public.rsvp_event(uuid, text), public.check_in_ticket(uuid, text),
  public.event_checkin_stats(uuid), public.can_manage_event(uuid, uuid), public.can_manage_group_event(uuid) from public, anon;
grant execute on function public.renew_listing(uuid), public.rsvp_event(uuid, text), public.check_in_ticket(uuid, text),
  public.event_checkin_stats(uuid), public.can_manage_event(uuid, uuid), public.can_manage_group_event(uuid) to authenticated;

-- The edit checks run only when an organizer edits the event, not when RSVPs or reports update its counts.
drop trigger if exists events_prepare on public.events;
create trigger events_prepare before insert or update of group_id, kind, title, starts_at, ends_at, location, notes,
  description, cover_path, capacity, ticketed, canceled on public.events
  for each row execute function public.prepare_event();
