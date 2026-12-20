-- Social redesign: @handles, friends (mutual, by request), reposts, and the Campus / Friends timelines.
-- Everything stays inside one school, and blocking removes friendships and requests.

-- ---------- Handles ----------
alter table public.profiles add column handle text check (handle ~ '^[a-z0-9_]{3,20}$');
create unique index profiles_handle_per_school on public.profiles(school_id, handle);

create or replace function public.make_handle(p_school uuid, p_name text, p_self uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare base text; candidate text; i int := 0;
begin
  base := left(lower(regexp_replace(coalesce(p_name, ''), '[^a-zA-Z0-9]', '', 'g')), 15);
  if char_length(base) < 3 then base := rpad(base || 'student', 7, 'x'); end if;
  candidate := base;
  while exists (select 1 from public.profiles where school_id = p_school and handle = candidate and id <> p_self) loop
    i := i + 1;
    candidate := base || (floor(random() * 9000) + 100)::int::text;
    if i > 50 then raise exception 'handle_unavailable'; end if;
  end loop;
  return candidate;
end $$;
revoke execute on function public.make_handle(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.set_profile_handle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.handle is not null then
    new.handle := lower(trim(leading '@' from new.handle));
  elsif coalesce(new.display_name, '') <> '' then
    new.handle := public.make_handle(new.school_id, new.display_name, new.id);
  end if;
  return new;
end $$;
create trigger profiles_handle before insert or update of display_name, handle on public.profiles
  for each row execute function public.set_profile_handle();

update public.profiles set handle = public.make_handle(school_id, display_name, id)
 where handle is null and display_name <> '';

-- ---------- Friends ----------
create table public.friend_requests (
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index on public.friend_requests(to_id, created_at desc);

-- One row per friendship, stored with the smaller id first.
create table public.friendships (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index on public.friendships(user_b);

alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;

-- Requests: only the two people involved see them. All changes go through the functions below.
create policy friend_requests_read on public.friend_requests for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());

-- Friendships are visible inside the school (for friend counts and mutual friends), minus anyone blocked.
create policy friendships_read on public.friendships for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and not public.is_blocked_with(user_a) and not public.is_blocked_with(user_b)));

create or replace function public.my_friend_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select case when user_a = auth.uid() then user_b else user_a end
    from public.friendships where user_a = auth.uid() or user_b = auth.uid()
$$;

create or replace function public.send_friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me public.profiles; other public.profiles;
begin
  me := public.require_active_student();
  select * into other from public.profiles where id = p_to;
  if other.id is null or other.school_id <> me.school_id or other.banned_at is not null
     or public.is_blocked_with(p_to) or p_to = me.id then
    raise exception 'not_found';
  end if;
  if exists (select 1 from public.friendships where user_a = least(me.id, p_to) and user_b = greatest(me.id, p_to)) then
    return 'friends';
  end if;
  -- They already asked you: accept instead.
  if exists (select 1 from public.friend_requests where from_id = p_to and to_id = me.id) then
    delete from public.friend_requests where from_id = p_to and to_id = me.id;
    insert into public.friendships(user_a, user_b, school_id) values (least(me.id, p_to), greatest(me.id, p_to), me.school_id);
    return 'friends';
  end if;
  if (select count(*) from public.friend_requests where from_id = me.id and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate_limited';
  end if;
  insert into public.friend_requests(from_id, to_id, school_id) values (me.id, p_to, me.school_id)
    on conflict do nothing;
  return 'requested';
end $$;

create or replace function public.respond_friend_request(p_from uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'not_signed_in'; end if;
  delete from public.friend_requests where from_id = p_from and to_id = me.id;
  if not found then raise exception 'not_found'; end if;
  if p_accept then
    if me.banned_at is not null then raise exception 'banned'; end if;
    if public.is_blocked_with(p_from) then raise exception 'not_found'; end if;
    insert into public.friendships(user_a, user_b, school_id)
      values (least(me.id, p_from), greatest(me.id, p_from), me.school_id) on conflict do nothing;
    return 'friends';
  end if;
  return 'declined';
end $$;

create or replace function public.cancel_friend_request(p_to uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.friend_requests where from_id = auth.uid() and to_id = p_to
$$;

create or replace function public.unfriend(p_other uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.friendships where user_a = least(auth.uid(), p_other) and user_b = greatest(auth.uid(), p_other)
$$;

-- What a profile screen needs: friend count, mutual friends, and where the two of you stand.
create or replace function public.profile_social(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); target public.profiles; status text;
begin
  select * into target from public.profiles where id = p_user;
  if target.id is null or (target.school_id <> public.my_school() and not public.is_owner())
     or public.is_blocked_with(p_user) then
    raise exception 'not_found';
  end if;
  status := case
    when p_user = me then 'self'
    when exists (select 1 from public.friendships where user_a = least(me, p_user) and user_b = greatest(me, p_user)) then 'friends'
    when exists (select 1 from public.friend_requests where from_id = me and to_id = p_user) then 'requested'
    when exists (select 1 from public.friend_requests where from_id = p_user and to_id = me) then 'incoming'
    else 'none' end;
  return jsonb_build_object(
    'status', status,
    'friends', (select count(*) from public.friendships f
                 where (f.user_a = p_user or f.user_b = p_user)
                   and not public.is_blocked_with(case when f.user_a = p_user then f.user_b else f.user_a end)),
    'mutual', case when p_user = me then 0 else (
                 select count(*) from (
                   select case when user_a = p_user then user_b else user_a end as id
                     from public.friendships where user_a = p_user or user_b = p_user
                   intersect
                   select * from public.my_friend_ids()) m) end);
end $$;

-- Blocking someone ends the friendship and any pending request, both ways.
create or replace function public.blocks_end_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships where user_a = least(new.blocker_id, new.blocked_id) and user_b = greatest(new.blocker_id, new.blocked_id);
  delete from public.friend_requests where (from_id = new.blocker_id and to_id = new.blocked_id)
                                       or (from_id = new.blocked_id and to_id = new.blocker_id);
  return null;
end $$;
create trigger blocks_end_friendship after insert on public.blocks
  for each row execute function public.blocks_end_friendship();

-- ---------- Reposts ----------
alter table public.posts add column repost_count int not null default 0;

create table public.post_reposts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index on public.post_reposts(user_id, created_at desc);
alter table public.post_reposts enable row level security;

create policy reposts_read on public.post_reposts for select to authenticated using (
  public.is_owner() or (school_id = public.my_school() and not public.is_blocked_with(user_id)
    and exists (select 1 from public.posts p where p.id = post_reposts.post_id)));
create policy reposts_insert on public.post_reposts for insert to authenticated with check (user_id = auth.uid());
create policy reposts_delete on public.post_reposts for delete to authenticated using (user_id = auth.uid());

-- Only school-wide posts the student can see can be reposted (not private class-year or page posts).
create or replace function public.prepare_repost() returns trigger
language plpgsql security definer set search_path = public as $$
declare me public.profiles; p public.posts;
begin
  me := public.require_active_student();
  select * into p from public.posts where id = new.post_id;
  if p.id is null or p.school_id <> me.school_id or p.hidden or p.group_id is not null
     or public.is_blocked_with(p.author_id) then
    raise exception 'not_found';
  end if;
  new.user_id := me.id;
  new.school_id := me.school_id;
  new.created_at := now();
  return new;
end $$;
create trigger reposts_prepare before insert on public.post_reposts
  for each row execute function public.prepare_repost();

create or replace function public.bump_repost_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.posts set repost_count = greatest(0, repost_count + (case when tg_op = 'INSERT' then 1 else -1 end))
   where id = coalesce(new.post_id, old.post_id);
  return null;
end $$;
create trigger reposts_count after insert or delete on public.post_reposts
  for each row execute function public.bump_repost_count();

-- ---------- Timelines ----------
-- Runs as the caller, so the normal post and repost rules decide what shows up.
-- campus: every school-wide post. friends: your posts and your friends' posts and reposts,
-- plus posts in the clubs, teams and classes you're in.
create or replace function public.timeline(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns table(post_id uuid, reposted_by uuid, sort_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with friends as (select public.my_friend_ids() as id),
  items as (
    select p.id as post_id, null::uuid as reposted_by, p.created_at as sort_at
      from public.posts p
     where p_scope = 'campus' and p.group_id is null
    union all
    select p.id, null::uuid, p.created_at
      from public.posts p
     where p_scope = 'friends'
       and ((p.group_id is null and (p.author_id = auth.uid() or p.author_id in (select id from friends)))
            or p.group_id in (select gm.group_id from public.group_members gm where gm.user_id = auth.uid()))
    union all
    select r.post_id, r.user_id, r.created_at
      from public.post_reposts r
     where p_scope = 'friends' and (r.user_id = auth.uid() or r.user_id in (select id from friends))
       and exists (select 1 from public.posts p where p.id = r.post_id)
  ),
  latest as (
    select distinct on (post_id) post_id, reposted_by, sort_at from items order by post_id, sort_at desc
  )
  select post_id, reposted_by, sort_at from latest
   where p_before is null or sort_at < p_before
   order by sort_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

revoke execute on function public.my_friend_ids(), public.send_friend_request(uuid), public.respond_friend_request(uuid, boolean),
  public.cancel_friend_request(uuid), public.unfriend(uuid), public.profile_social(uuid),
  public.timeline(text, timestamptz, int) from public, anon;
grant execute on function public.my_friend_ids(), public.send_friend_request(uuid), public.respond_friend_request(uuid, boolean),
  public.cancel_friend_request(uuid), public.unfriend(uuid), public.profile_social(uuid),
  public.timeline(text, timestamptz, int) to authenticated;
revoke execute on function public.set_profile_handle(), public.blocks_end_friendship(), public.prepare_repost(),
  public.bump_repost_count() from public, anon, authenticated;
