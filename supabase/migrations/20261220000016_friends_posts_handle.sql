-- Phase 2.4 fixes: students can change their @handle, and posts can go to friends only.

-- The profile form saves the @handle; the column was never opened for updates.
grant update (handle) on public.profiles to authenticated;

-- ---------- Friends-only posts ----------
alter table public.posts add column if not exists audience text not null default 'campus'
  check (audience in ('campus', 'friends'));

-- Who can see a post's audience: everyone at school for campus posts; the author and their friends otherwise.
create or replace function public.can_see_audience(p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_audience = 'campus' or p_author = auth.uid()
      or p_author in (select public.my_friend_ids())
$$;
revoke execute on function public.can_see_audience(uuid, text) from public, anon;
grant execute on function public.can_see_audience(uuid, text) to authenticated;

drop policy posts_read on public.posts;
create policy posts_read on public.posts for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or author_id = auth.uid() or public.is_moderator()
         or (group_id is not null and public.can_manage_group(group_id)))
    and not public.is_blocked_with(author_id)
    and (group_id is null or public.can_see_group(group_id))
    and (public.is_moderator() or public.can_see_audience(author_id, audience))));

-- Page and class-year posts always use the page's own audience.
create or replace function public.check_post_audience() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.group_id is not null then new.audience := 'campus'; end if;
  new.audience := coalesce(new.audience, 'campus');
  return new;
end $$;
revoke execute on function public.check_post_audience() from public, anon, authenticated;
drop trigger if exists posts_audience_check on public.posts;
create trigger posts_audience_check before insert on public.posts
  for each row execute function public.check_post_audience();
grant insert (audience) on public.posts to authenticated;

-- Comments and likes only on posts the student is allowed to see.
create or replace function public.check_reaction_audience() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.posts;
begin
  select * into p from public.posts where id = new.post_id;
  if p.id is not null and not public.can_see_audience(p.author_id, p.audience) then
    raise exception 'not_found';
  end if;
  return new;
end $$;
revoke execute on function public.check_reaction_audience() from public, anon, authenticated;
drop trigger if exists comments_audience_check on public.comments;
create trigger comments_audience_check before insert on public.comments
  for each row execute function public.check_reaction_audience();
drop trigger if exists likes_audience_check on public.post_likes;
create trigger likes_audience_check before insert on public.post_likes
  for each row execute function public.check_reaction_audience();

-- Friends-only posts can't be reposted.
create or replace function public.prepare_repost() returns trigger
language plpgsql security definer set search_path = public as $$
declare me public.profiles; p public.posts;
begin
  me := public.require_active_student();
  select * into p from public.posts where id = new.post_id;
  if p.id is null or p.school_id <> me.school_id or p.hidden or p.group_id is not null
     or p.audience <> 'campus' or public.is_blocked_with(p.author_id) then
    raise exception 'not_found';
  end if;
  new.user_id := me.id;
  new.school_id := me.school_id;
  new.created_at := now();
  return new;
end $$;

-- Campus tab: everyone's campus posts. Friends tab: your friends' posts, including friends-only ones.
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
